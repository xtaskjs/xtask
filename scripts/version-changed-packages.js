#!/usr/bin/env node
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync, spawnSync } = require("node:child_process");
const { isDeepStrictEqual, parseArgs } = require("node:util");

const levels = ["major", "minor", "patch"];
const scope = "@xtaskjs/";
const packagePattern = /^@xtaskjs\/[a-z0-9][a-z0-9-]*$/;
const outputSource = /^(src\/|tsconfig(?:\.[^/]+)?\.json$)/;
const stable = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

function git(cwd, ...args) {
  return execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
}

function versionParts(version) {
  const match = stable.exec(version);
  if (!match) throw new Error("Expected a stable SemVer, got " + version + ".");
  return match.slice(1).map(BigInt);
}

function compareVersions(left, right) {
  const a = versionParts(left);
  const b = versionParts(right);
  const index = a.findIndex((part, i) => part !== b[i]);
  return index < 0 ? 0 : a[index] > b[index] ? 1 : -1;
}

function nextVersion(current, type) {
  const bump = levels.indexOf(type);
  if (bump < 0) throw new Error("Unknown version increment: " + type + ".");
  return versionParts(current)
    .map((part, i) => i < bump ? part : i === bump ? part + 1n : 0n)
    .join(".");
}

function publishingManifest(manifest) {
  const { version, devDependencies, scripts = {}, ...consumed } = manifest;
  const buildScripts = Object.fromEntries(
    ["build", "prebuild", "postbuild", "prepare", "prepack", "postpack"]
      .filter((name) => Object.hasOwn(scripts, name))
      .map((name) => [name, scripts[name]])
  );
  return { ...consumed, buildScripts };
}

function discover(cwd, from, apply) {
  const base = git(cwd, "rev-parse", "--verify", "--end-of-options", from + "^{commit}").trim();
  const head = git(cwd, "rev-parse", "--verify", "HEAD").trim();
  if (spawnSync("git", ["merge-base", "--is-ancestor", base, head], { cwd }).status !== 0) {
    throw new Error("FROM must be an ancestor of HEAD.");
  }
  const split = (value) => value.split("\0").filter(Boolean);
  const paths = split(git(cwd, "diff", "--no-renames", "--name-only", "-z", base, head, "--", "packages/"));
  const headPaths = new Set(split(git(cwd, "ls-tree", "-r", "--name-only", "-z", head, "packages/")));
  const basePaths = new Set(split(git(cwd, "ls-tree", "-r", "--name-only", "-z", base, "packages/")));

  if (apply) {
    const local = new Set([
      ...split(git(cwd, "diff", "--no-renames", "--name-only", "-z", "HEAD", "--", "packages/")),
      ...split(git(cwd, "ls-files", "--others", "--exclude-standard", "-z", "--", "packages/")),
    ]);
    for (const file of local) {
      const match = /^packages\/[^/]+\/(.+)$/.exec(file);
      if (!match) continue;
      if (outputSource.test(match[1])) {
        throw new Error("Commit package source changes before applying version bumps: " + file);
      }
      if (match[1] !== "package.json") continue;
      if (!headPaths.has(file) || !fs.existsSync(path.join(cwd, file))) {
        throw new Error("Commit package manifest changes first: " + file);
      }
      const committed = JSON.parse(git(cwd, "show", head + ":" + file));
      const working = JSON.parse(fs.readFileSync(path.join(cwd, file), "utf8"));
      const { version: oldVersion, ...oldFields } = committed;
      const { version: newVersion, ...newFields } = working;
      if (!isDeepStrictEqual(oldFields, newFields)) {
        throw new Error("Commit package manifest changes first: " + file);
      }
    }
  }

  const candidates = [];
  for (const dir of new Set(paths.map((file) => file.split("/")[1]))) {
    const prefix = "packages/" + dir + "/";
    const file = prefix + "package.json";
    if (!headPaths.has(file)) continue;
    const committed = JSON.parse(git(cwd, "show", head + ":" + file));
    if (!packagePattern.test(committed.name) || committed.private) continue;
    const reasons = [];
    if (!basePaths.has(file)) {
      reasons.push("new package");
    } else {
      if (paths.some((name) => name.startsWith(prefix) && outputSource.test(name.slice(prefix.length)))) {
        reasons.push("source/build configuration");
      }
      if (paths.includes(file)) {
        const previous = JSON.parse(git(cwd, "show", base + ":" + file));
        if (!isDeepStrictEqual(publishingManifest(previous), publishingManifest(committed))) {
          reasons.push("publish manifest");
        }
      }
    }
    if (!reasons.length) continue;
    const filename = path.join(cwd, file);
    const original = fs.readFileSync(filename, "utf8");
    const { name, version } = JSON.parse(original);
    if (name !== committed.name) throw new Error("Uncommitted package name change: " + file);
    candidates.push({ name, version, reasons, filename, original });
  }
  return { base, head, candidates: candidates.sort((a, b) => a.name.localeCompare(b.name)) };
}

async function registryVersions(name) {
  const response = await fetch("https://registry.npmjs.org/" + encodeURIComponent(name), {
    headers: { accept: "application/vnd.npm.install-v1+json" },
    redirect: "error",
    signal: AbortSignal.timeout(10_000),
  });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(name + ": npm returned HTTP " + response.status + ".");
  const data = await response.json();
  if (data.name !== name || !data.versions || !Object.keys(data.versions).some((version) => stable.test(version))) {
    throw new Error(name + ": npm did not return valid stable version data.");
  }
  return Object.keys(data.versions);
}

async function planVersions(candidates, options, getVersions = registryVersions) {
  const overrides = new Map();
  const known = new Set(candidates.map(({ name }) => name));
  for (const level of levels) {
    for (const value of (options[level] || "").split(/[\s,]+/).filter(Boolean)) {
      const name = value.startsWith("@") ? value : scope + value;
      if (!known.has(name)) throw new Error(name + " is not a changed publishable package in this range.");
      if (overrides.has(name)) throw new Error("More than one version increment assigned to " + name + ".");
      overrides.set(name, level);
    }
  }
  if (options.bump && !levels.includes(options.bump)) {
    throw new Error("BUMP must be patch, minor, or major.");
  }
  return Promise.all(candidates.map(async (pkg) => {
    versionParts(pkg.version);
    const releases = await getVersions(pkg.name);
    if (!releases) return { ...pkg, detail: "new on npm; keeping its initial version" };
    const latest = releases.filter((version) => stable.test(version)).sort(compareVersions).at(-1);
    if (compareVersions(pkg.version, latest) < 0) {
      throw new Error(pkg.name + ": local version " + pkg.version + " is behind npm (" + latest + ").");
    }
    if (!releases.includes(pkg.version)) {
      return { ...pkg, detail: "unpublished version already prepared; no new bump" };
    }
    const bump = overrides.get(pkg.name) || options.bump;
    if (!bump) return { ...pkg, missingBump: true, detail: "choose PATCH, MINOR, MAJOR or BUMP" };
    return { ...pkg, target: nextVersion(pkg.version, bump), detail: bump };
  }));
}

function applyPlan(plan) {
  if (plan.some((pkg) => pkg.missingBump)) {
    throw new Error("No files changed: choose a version increment for every package requiring one.");
  }
  const edits = plan.filter((pkg) => pkg.target).map((pkg) => {
    if (fs.readFileSync(pkg.filename, "utf8") !== pkg.original) {
      throw new Error("Package changed while planning: " + pkg.filename);
    }
    const next = pkg.original.replace(/("version"\s*:\s*")([^"]+)(")/, (match, start, value, end) =>
      value === pkg.version ? start + pkg.target + end : match);
    const expected = { ...JSON.parse(pkg.original), version: pkg.target };
    if (!isDeepStrictEqual(expected, JSON.parse(next))) {
      throw new Error("Could not edit only the version of " + pkg.name + ".");
    }
    return { filename: pkg.filename, next };
  });
  for (const edit of edits) fs.writeFileSync(edit.filename, edit.next);
  return edits.length;
}

async function main() {
  const { values } = parseArgs({ options: { apply: { type: "boolean" } } });
  if (!process.env.FROM?.trim()) throw new Error("Pass FROM=<previous-release-commit-or-tag>.");
  const cwd = process.cwd();
  const { base, head, candidates } = discover(cwd, process.env.FROM.trim(), values.apply);
  console.log("Package versions: " + base.slice(0, 12) + ".." + head.slice(0, 12));
  if (!candidates.length) console.log("No changed publishable packages.");
  const plan = await planVersions(candidates, {
    bump: process.env.BUMP, patch: process.env.PATCH, minor: process.env.MINOR, major: process.env.MAJOR,
  });
  for (const entry of plan) {
    console.log(entry.name + " " + entry.version + (entry.target ? " -> " + entry.target : "")
      + " (" + entry.detail + "; " + entry.reasons.join(", ") + ")");
  }
  if (!values.apply) return console.log("Preview only. No files changed.");
  if (git(cwd, "rev-parse", "--verify", "HEAD").trim() !== head) throw new Error("HEAD changed while planning.");
  console.log("Updated " + applyPlan(plan) + " package manifest(s). No commits, tags, or publishing.");
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error.stderr?.toString().trim() || error.message);
    process.exitCode = 1;
  });
}

module.exports = { applyPlan, discover, nextVersion, planVersions, publishingManifest };
