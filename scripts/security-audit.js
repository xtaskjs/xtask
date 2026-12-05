#!/usr/bin/env node

const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const { classifySevereAdvisories, readExceptionPolicy } = require("./security-audit-exceptions");

let exceptions;
try {
  const file = path.join(__dirname, "..", ".github", "security-audit-exceptions.json");
  exceptions = readExceptionPolicy(JSON.parse(fs.readFileSync(file, "utf8")));
} catch (error) {
  console.error("Could not read the security audit exception policy:", error.message);
  process.exit(1);
}

const auditArgs = ["audit", "--prod", "--audit-level", "high", "--json"];
const pnpmPath = process.env.npm_execpath;
const usePnpmScript = pnpmPath && /^(?:pnpm|pnpm-cli)\.(?:cjs|js)$/.test(path.basename(pnpmPath));

const command = usePnpmScript ? process.execPath : "pnpm";
const args = usePnpmScript ? [pnpmPath, ...auditArgs] : auditArgs;
const result = spawnSync(command, args, {
  encoding: "utf8",
  maxBuffer: 32 * 1024 * 1024,
  timeout: 120_000,
});

if (result.error) {
  console.error("Could not run pnpm audit:", result.error.message);
  process.exit(1);
}

if (result.stderr) {
  process.stderr.write(result.stderr);
}

let audit;
try {
  audit = JSON.parse(result.stdout);
} catch (error) {
  console.error("pnpm audit returned missing or invalid JSON:", error.message);
  process.exit(1);
}

const isRecord = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const severities = ["info", "low", "moderate", "high", "critical"];
const counts = audit?.metadata?.vulnerabilities;

if (
  !isRecord(audit) ||
  Object.hasOwn(audit, "error") ||
  !isRecord(audit.advisories) ||
  !isRecord(counts) ||
  severities.some((severity) => !Number.isSafeInteger(counts[severity]) || counts[severity] < 0) ||
  Object.values(audit.advisories).some(
    (advisory) => !isRecord(advisory) || !severities.includes(advisory.severity)
  )
) {
  console.error("pnpm audit returned an invalid report.");
  process.exit(1);
}

const advisories = Object.values(audit.advisories);
const decision = classifySevereAdvisories(advisories, counts, exceptions);
const blocked = decision.inconsistent || decision.blocked.length > 0;
const hasCountedFindings = severities.some((severity) => counts[severity] > 0);
const hasAdvisories = Object.keys(audit.advisories).length > 0;
if (!blocked && hasCountedFindings !== hasAdvisories) {
  console.error("pnpm audit returned inconsistent advisory details.");
  process.exit(1);
}

// pnpm 10.0.0 in JSON mode exits 1 if it reports findings, even below
// the requested level. Metadata counts need not equal the number of advisories.
const auditFailed = result.signal != null || result.status !== (hasCountedFindings ? 1 : 0);

console.log(`Production audit: ${counts.high} high, ${counts.critical} critical vulnerabilities.`);

if (decision.inconsistent) {
  console.error("High/critical totals do not match advisory details; publishing is blocked.");
}
for (const exception of decision.accepted) {
  console.log(`Approved exception: ${exception.advisory} ${exception.package}@${exception.version} (owner: ${exception.owner}, expires: ${exception.expires} UTC, approval: ${exception.approval}).`);
}
if (decision.blocked.length) {
  console.error("Unapproved or expired high/critical findings block publishing.");
  for (const advisory of decision.blocked) {
    console.error(`${advisory.severity}: ${advisory.module_name || "dependency"} ${advisory.url || ""}`);
  }
}
if (auditFailed) {
  console.error(`pnpm audit failed with ${result.signal ? `signal ${result.signal}` : `exit code ${result.status}`}.`);
}

process.exit(blocked || auditFailed ? 1 : 0);
