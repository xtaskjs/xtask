#!/usr/bin/env node

const { spawnSync } = require("node:child_process");

const result = spawnSync("pnpm", ["audit", "--prod", "--audit-level", "high", "--json"], {
  encoding: "utf8",
  maxBuffer: 32 * 1024 * 1024,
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

const blocked = counts.high > 0 || counts.critical > 0 ||
  Object.values(audit.advisories).some(
    (advisory) => advisory.severity === "high" || advisory.severity === "critical"
  );
const lowerFindings = counts.info + counts.low + counts.moderate > 0 &&
  Object.values(audit.advisories).some(
    (advisory) => advisory.severity === "info" || advisory.severity === "low" || advisory.severity === "moderate"
  );
// pnpm 10.0.0 may exit 1 for findings below the requested audit level.
const auditFailed = result.status !== 0 && !(result.status === 1 && lowerFindings && !blocked);

console.log(`Production audit: ${counts.high} high, ${counts.critical} critical vulnerabilities.`);

if (blocked) {
  console.error("High or critical vulnerabilities block publishing.");
  for (const advisory of Object.values(audit.advisories)) {
    if (advisory.severity === "high" || advisory.severity === "critical") {
      console.error(`${advisory.severity}: ${advisory.module_name || "dependency"} ${advisory.url || ""}`);
    }
  }
}
if (auditFailed) {
  console.error(`pnpm audit failed with ${result.signal ? `signal ${result.signal}` : `exit code ${result.status}`}.`);
}

process.exit(blocked || auditFailed ? 1 : 0);
