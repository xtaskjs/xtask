#!/usr/bin/env node

const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");
const { selectUnpublished } = require("./npm-release-selection");

const workspaceRoot = path.resolve(__dirname, "..");
const packagesRoot = path.join(workspaceRoot, "packages");
const xtaskScope = "@xtaskjs/";
const supportedCommands = new Set(["list", "pack", "plan-release", "pack-release", "publish", "version"]);
const supportedVersionBumps = new Set(["patch", "minor", "major"]);

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

function writeJson(filePath, value) {
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`);
}

function getPackageDirectories() {
  return fs
    .readdirSync(packagesRoot, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => path.join(packagesRoot, entry.name))
    .filter((dirPath) => fs.existsSync(path.join(dirPath, "package.json")));
}

function collectWorkspacePackages() {
  const packageDirectories = getPackageDirectories();
  const packages = packageDirectories
    .map((dirPath) => {
      const manifestPath = path.join(dirPath, "package.json");
      const manifest = readJson(manifestPath);
      return {
        dirPath,
        manifestPath,
        manifest,
        name: manifest.name,
      };
    })
    .filter((pkg) => typeof pkg.name === "string" && pkg.name.startsWith(xtaskScope) && !pkg.manifest.private);

  const packageNames = new Set(packages.map((pkg) => pkg.name));

  for (const pkg of packages) {
    const dependencies = {
      ...(pkg.manifest.dependencies || {}),
      ...(pkg.manifest.optionalDependencies || {}),
      ...(pkg.manifest.peerDependencies || {}),
    };

    pkg.internalDependencies = Object.keys(dependencies)
      .filter((dependencyName) => packageNames.has(dependencyName))
      .sort();
  }

  return packages.sort((left, right) => left.name.localeCompare(right.name));
}

function sortPackages(packages) {
  const packageByName = new Map(packages.map((pkg) => [pkg.name, pkg]));
  const visited = new Set();
  const active = new Set();
  const sorted = [];

  function visit(packageName, trail = []) {
    if (visited.has(packageName)) {
      return;
    }

    if (active.has(packageName)) {
      throw new Error(`Circular internal dependency detected: ${[...trail, packageName].join(" -> ")}`);
    }

    const pkg = packageByName.get(packageName);
    if (!pkg) {
      throw new Error(`Unknown workspace package: ${packageName}`);
    }

    active.add(packageName);

    for (const dependencyName of pkg.internalDependencies) {
      visit(dependencyName, [...trail, packageName]);
    }

    active.delete(packageName);
    visited.add(packageName);
    sorted.push(pkg);
  }

  for (const pkg of packages) {
    visit(pkg.name);
  }

  return sorted;
}

function parseArguments(argv) {
  const [command = "list", ...restArgs] = argv;

  if (!supportedCommands.has(command)) {
    throw new Error(
      `Unsupported command '${command}'. Use one of: ${Array.from(supportedCommands).join(", ")}`
    );
  }

  let bump;
  const extraArgs = [];

  for (let index = 0; index < restArgs.length; index += 1) {
    const arg = restArgs[index];
    if (arg === "--bump") {
      bump = restArgs[index + 1];
      index += 1;

      if (!bump) {
        throw new Error("Missing value for --bump. Use one of: patch, minor, major, or an explicit semver version.");
      }

      continue;
    }

    extraArgs.push(arg);
  }

  if (command === "version") {
    const versionTarget = bump || extraArgs.shift();
    if (!versionTarget) {
      throw new Error("Version command requires a bump target. Example: node ./scripts/release-packages.js version patch");
    }

    return { command, extraArgs: [], bump: versionTarget };
  }

  return { command, extraArgs, bump };
}

function printOrder(packages) {
  console.log("xtaskjs workspace package order:");
  packages.forEach((pkg, index) => {
    const dependencies = pkg.internalDependencies.length
      ? ` <- ${pkg.internalDependencies.join(", ")}`
      : "";
    console.log(`${index + 1}. ${pkg.name}${dependencies}`);
  });
}

function runPackageCommand(command, pkg, extraArgs) {
  const args = [command, ...extraArgs];
  const result = spawnSync("pnpm", args, {
    cwd: pkg.dirPath,
    stdio: "inherit",
    env: process.env,
  });

  if (result.error) {
    throw result.error;
  }

  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

function runPackageCapture(args, cwd = workspaceRoot) {
  const result = spawnSync("pnpm", args, {
    cwd,
    encoding: "utf8",
    env: process.env,
  });

  if (result.error) {
    throw result.error;
  }

  return result;
}

function getConfiguredPublishToken() {
  const candidateNames = ["NPM_TOKEN", "NODE_AUTH_TOKEN"];

  for (const name of candidateNames) {
    const value = String(process.env[name] || "").trim();
    if (value) {
      return { name, value };
    }
  }

  return null;
}

function assertProductionAuditReady() {
  const result = spawnSync(process.execPath, [path.join(__dirname, "security-audit.js")], {
    cwd: workspaceRoot,
    stdio: "inherit",
  });
  if (result.error) {
    throw new Error(`Could not start the production audit: ${result.error.message}`);
  }
  if (result.status !== 0) {
    throw new Error("Publishing blocked: the production dependency audit did not pass.");
  }
}

function assertPublishAuthReady() {
  const token = getConfiguredPublishToken();
  const whoamiResult = runPackageCapture(["whoami"]);

  if (whoamiResult.status !== 0) {
    const details = String(whoamiResult.stderr || whoamiResult.stdout || "").trim();
    throw new Error(
      [
        "publish preflight failed: no authenticated registry session is available.",
        details,
        "Configure registry auth first, preferably with NPM_TOKEN or NODE_AUTH_TOKEN.",
      ]
        .filter(Boolean)
        .join("\n")
    );
  }

  if (!token) {
    throw new Error(
      [
        "publish preflight failed: no publish token was found in NPM_TOKEN or NODE_AUTH_TOKEN.",
        "Batch publishing for @xtaskjs should use a granular access token with publish permissions and bypass-2FA enabled.",
      ].join("\n")
    );
  }

  const username = String(whoamiResult.stdout || "").trim();
  console.log(`\nPublish auth preflight passed for registry user '${username}' using ${token.name}.`);
}

function parseSemver(version) {
  const match = String(version || "").trim().match(/^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+([0-9A-Za-z.-]+))?$/);
  if (!match) {
    throw new Error(`Unsupported semver version '${version}'`);
  }

  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
  };
}

function resolveNextVersion(currentVersion, bump) {
  const normalizedBump = String(bump || "").trim();
  if (!normalizedBump) {
    throw new Error("Version bump target cannot be empty");
  }

  if (!supportedVersionBumps.has(normalizedBump)) {
    parseSemver(normalizedBump);
    return normalizedBump;
  }

  const parsedVersion = parseSemver(currentVersion);
  if (normalizedBump === "major") {
    return `${parsedVersion.major + 1}.0.0`;
  }

  if (normalizedBump === "minor") {
    return `${parsedVersion.major}.${parsedVersion.minor + 1}.0`;
  }

  return `${parsedVersion.major}.${parsedVersion.minor}.${parsedVersion.patch + 1}`;
}

function updateDependencySpec(currentValue, nextVersion) {
  const rawValue = String(currentValue || "").trim();
  const prefixedSemver = rawValue.match(/^([~^])(\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?)$/);
  if (prefixedSemver) {
    return `${prefixedSemver[1]}${nextVersion}`;
  }

  const plainSemver = rawValue.match(/^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/);
  if (plainSemver) {
    return nextVersion;
  }

  return rawValue;
}

function updateInternalDependencyVersions(manifest, nextVersionByPackage) {
  const dependencySections = [
    "dependencies",
    "devDependencies",
    "peerDependencies",
    "optionalDependencies",
  ];

  for (const sectionName of dependencySections) {
    const section = manifest[sectionName];
    if (!section || typeof section !== "object") {
      continue;
    }

    for (const dependencyName of Object.keys(section)) {
      if (!nextVersionByPackage.has(dependencyName)) {
        continue;
      }

      section[dependencyName] = updateDependencySpec(
        section[dependencyName],
        nextVersionByPackage.get(dependencyName)
      );
    }
  }
}

function bumpPackageVersions(packages, bump) {
  const nextVersionByPackage = new Map();
  for (const pkg of packages) {
    nextVersionByPackage.set(pkg.name, resolveNextVersion(pkg.manifest.version, bump));
  }

  console.log(`\nApplying version bump: ${bump}`);

  for (const pkg of packages) {
    const nextVersion = nextVersionByPackage.get(pkg.name);
    const previousVersion = pkg.manifest.version;
    pkg.manifest.version = nextVersion;
    updateInternalDependencyVersions(pkg.manifest, nextVersionByPackage);
    writeJson(pkg.manifestPath, pkg.manifest);
    console.log(`- ${pkg.name}: ${previousVersion} -> ${nextVersion}`);
  }
}

function packRelease(packages, extraArgs, bump) {
  if (bump || extraArgs.length !== 1 || !extraArgs[0] || !packages.length) {
    throw new Error("Usage: node scripts/release-packages.js pack-release <new-directory>");
  }
  const destination = path.resolve(extraArgs[0]);
  fs.mkdirSync(destination);
  for (const [index, pkg] of packages.entries()) {
    const directory = path.join(destination, String(index).padStart(4, "0"));
    fs.mkdirSync(directory);
    console.log(`\n==> Packing ${pkg.name} as release artifact ${index + 1}`);
    runPackageCommand("pack", pkg, ["--pack-destination", directory]);
    const files = fs.readdirSync(directory, { withFileTypes: true });
    if (files.length !== 1 || !files[0].isFile() || !files[0].name.endsWith(".tgz")) {
      throw new Error(`Expected exactly one tarball for ${pkg.name}.`);
    }
  }
}

async function main() {
  const { command, extraArgs, bump } = parseArguments(process.argv.slice(2));
  const packages = sortPackages(collectWorkspacePackages());

  if (command === "plan-release" || command === "pack-release") {
    if (bump || extraArgs.length !== (command === "pack-release" ? 1 : 0)) {
      throw new Error("Usage: plan-release or pack-release <new-directory>.");
    }
    const { pending, published } = await selectUnpublished(packages);
    for (const pkg of published) console.log("Skip: " + pkg.name + "@" + pkg.manifest.version + " already on npm");
    for (const pkg of pending) console.log("Pending: " + pkg.name + "@" + pkg.manifest.version);
    console.log("npm release plan: " + pending.length + " pending, " + published.length + " already published.");
    if (command === "pack-release" && pending.length) packRelease(pending, extraArgs, bump);
    return;
  }

  printOrder(packages);

  if (command === "list") {
    return;
  }

  if (command === "version") {
    bumpPackageVersions(packages, bump);
    return;
  }

  if (command === "publish") {
    assertProductionAuditReady();
  }

  if (command === "publish" && bump) {
    bumpPackageVersions(packages, bump);
  }

  if (command === "publish") {
    assertPublishAuthReady();
    if (!extraArgs.includes("--no-git-checks")) {
      extraArgs.push("--no-git-checks");
    }
  }

  for (const pkg of packages) {
    console.log(`\n==> pnpm ${command} ${pkg.name}`);
    runPackageCommand(command, pkg, extraArgs);
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});