#!/usr/bin/env node
"use strict";

const { execFileSync, spawnSync } = require("node:child_process");
const { parseArgs } = require("node:util");

const semver = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?$/;

function parts(version) {
  const match = semver.exec(version);
  if (!match || match[4]?.split(".").some((id) => /^0\d+$/.test(id))) {
    throw new Error("Invalid SemVer: " + version);
  }
  return { numbers: match.slice(1, 4).map(BigInt), prerelease: match[4] };
}

function git(cwd, ...args) {
  return execFileSync("git", args, { cwd, encoding: "utf8", maxBuffer: 8 * 1024 * 1024 }).trimEnd();
}

function resolve(cwd, ref) {
  return git(cwd, "rev-parse", "--verify", "--end-of-options", ref + "^{commit}");
}

function readPackages(cwd, ref) {
  const result = new Map();
  const files = git(cwd, "ls-tree", "-r", "--name-only", ref, "--", "packages").split(/\r?\n/);
  for (const file of files.filter((entry) => /^packages\/[^/]+\/package\.json$/.test(entry))) {
    const pkg = JSON.parse(git(cwd, "show", ref + ":" + file));
    if (pkg.private || !pkg.name?.startsWith("@xtaskjs/")) continue;
    parts(pkg.version);
    if (result.has(pkg.name)) throw new Error("Duplicate package: " + pkg.name);
    result.set(pkg.name, { version: pkg.version, directory: file.slice(0, -"/package.json".length) });
  }
  return result;
}

function readChangelog(cwd, ref, directory) {
  const file = directory + "/CHANGELOG.md";
  if (!git(cwd, "ls-tree", "--name-only", ref, "--", file)) return "";
  return git(cwd, "show", ref + ":" + file);
}

function section(text, version) {
  const headings = [...text.matchAll(/^##\s+([^\r\n]+)\r?$/gm)];
  const index = headings.findIndex((heading) => {
    const title = heading[1].trim().split(/\s+/)[0].replace(/^\[|\]$/g, "");
    return title.toLowerCase() === version.toLowerCase() || title === "v" + version;
  });
  if (index < 0) return "";
  return text.slice(headings[index].index + headings[index][0].length, headings[index + 1]?.index).trim();
}

function readCommits(cwd, from, to, ...paths) {
  const result = git(cwd, "log", "--no-merges", "--format=%h%x09%s", from + ".." + to, "--", ...paths);
  return result ? result.split(/\r?\n/).map((line) => {
    const [sha, ...title] = line.split("\t");
    return { sha, title: title.join(" ") };
  }) : [];
}

function inferReleaseVersion(previous, releases) {
  const before = parts(previous);
  if (before.prerelease) throw new Error("Use --release-version when the previous release is a prerelease.");
  let level = 2;
  for (const release of releases) {
    if (!release.previous) {
      level = Math.min(level, 1);
      continue;
    }
    const a = parts(release.previous);
    const b = parts(release.version);
    if (a.prerelease || b.prerelease) throw new Error("Use --release-version for prerelease package changes.");
    const difference = a.numbers.findIndex((number, i) => number !== b.numbers[i]);
    if (difference < 0 || b.numbers[difference] < a.numbers[difference]) {
      throw new Error("Version did not increase for " + release.name);
    }
    level = Math.min(level, difference);
  }
  return before.numbers.map((number, i) => i < level ? number : i === level ? number + 1n : 0n).join(".");
}

function createNotes(cwd, options) {
  const to = resolve(cwd, options.to || "HEAD");
  let previousTag = "";
  if (!options.from) {
    const lookup = spawnSync("git", ["describe", "--tags", "--abbrev=0", "--match", "release/v[0-9]*", to + "^"], {
      cwd, encoding: "utf8",
    });
    if (lookup.status !== 0) throw new Error("No earlier release/v* tag found. Specify --from for the first release.");
    previousTag = lookup.stdout.trim();
  }
  const from = resolve(cwd, options.from || previousTag);
  if (spawnSync("git", ["merge-base", "--is-ancestor", from, to], { cwd }).status !== 0) {
    throw new Error("--from must be an ancestor of --to.");
  }
  if (from === to) throw new Error("No publishable package versions changed in the selected range.");
  const oldPackages = readPackages(cwd, from);
  const newPackages = readPackages(cwd, to);
  const releases = [];
  const unchanged = [];
  for (const [name, pkg] of [...newPackages].sort(([a], [b]) => a.localeCompare(b))) {
    const old = oldPackages.get(name);
    const paths = [...new Set([pkg.directory, old?.directory].filter(Boolean))];
    if (old?.version === pkg.version) {
      if (git(cwd, "diff", "--name-only", from, to, "--", ...paths)) unchanged.push(name);
      continue;
    }
    const currentNotes = readChangelog(cwd, to, pkg.directory);
    const previousNotes = old ? readChangelog(cwd, from, old.directory) : "";
    const notes = [pkg.version, "Unreleased"].map((version) => {
      const current = section(currentNotes, version);
      return current !== section(previousNotes, version) ? current : "";
    }).find(Boolean);
    releases.push({
      name, previous: old?.version, version: pkg.version, notes,
      commits: readCommits(cwd, from, to, ...paths),
    });
  }
  if (!releases.length) throw new Error("No publishable package versions changed in the selected range.");
  const baseline = options.from || previousTag;
  const previous = options["previous-version"] || (baseline.startsWith("release/v")
    ? baseline.slice("release/v".length) : "");
  if (!options["release-version"] && !previous) {
    throw new Error("Specify --release-version or --previous-version when --from is not a release/v* tag.");
  }
  const version = options["release-version"] || inferReleaseVersion(previous, releases);
  parts(version);
  const removed = [...oldPackages.keys()].filter((name) => !newPackages.has(name)).sort();
  const shared = readCommits(cwd, from, to, ".", ":(exclude)packages/**");
  const lines = [
    "# xTaskJS " + version, "", "Compare: " + from.slice(0, 12) + "..." + to.slice(0, 12),
    "", "| Package | Previous version | New version |", "| --- | --- | --- |",
  ];
  for (const item of releases) lines.push("| " + item.name + " | " + (item.previous || "New") + " | " + item.version + " |");
  for (const item of releases) {
    lines.push("", "## " + item.name + " " + item.version);
    if (item.notes) lines.push("", "### Changelog", "", item.notes.replace(/^(#{1,2}) /gm, "#### "));
    lines.push("", "### Commits", "");
    if (item.commits.length) for (const commit of item.commits) lines.push("- " + commit.title + " (" + commit.sha + ")");
    else lines.push("- Version changed; no package-scoped commits found.");
  }
  if (shared.length) {
    lines.push("", "## Shared repository changes", "");
    for (const item of shared) lines.push("- " + item.title + " (" + item.sha + ")");
  }
  if (unchanged.length || removed.length) {
    lines.push("", "## Release review", "");
    if (unchanged.length) lines.push("- Changed without a version bump (not included): " + unchanged.join(", ") + ".");
    if (removed.length) lines.push("- Removed from the publishable workspace: " + removed.join(", ") + ".");
  }
  return lines.join("\n") + "\n";
}

if (require.main === module) {
  try {
    const { values } = parseArgs({ options: {
      from: { type: "string" }, to: { type: "string" },
      "release-version": { type: "string" }, "previous-version": { type: "string" },
    } });
    process.stdout.write(createNotes(process.cwd(), values));
  } catch (error) {
    process.stderr.write((error.stderr?.toString().trim() || error.message) + "\n");
    process.exitCode = 1;
  }
}

module.exports = { createNotes, inferReleaseVersion, section };
