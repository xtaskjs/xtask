const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const http = require("node:http");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { once } = require("node:events");
const { test } = require("node:test");

const report = (severity) => ({
  advisories: severity ? {
    123: {
      id: 123,
      module_name: "example",
      title: "Example advisory",
      severity,
      findings: [{ version: "1.0.0", paths: ["example"] }],
    },
  } : {},
  metadata: {
    vulnerabilities: Object.fromEntries(
      ["info", "low", "moderate", "high", "critical"].map((level) => [level, level === severity ? 1 : 0])
    ),
    dependencies: 1,
    devDependencies: 0,
    optionalDependencies: 0,
    totalDependencies: 1,
  },
});

async function runAudit(body, status = 200, script = "security:audit", testScriptPath) {
  const requests = [];
  const server = http.createServer((request, response) => {
    requests.push(request.url);
    request.resume();
    request.on("end", () => {
      if (!request.url.startsWith("/-/npm/v1/security/")) {
        response.writeHead(401).end();
        return;
      }
      response.writeHead(status, { "content-type": "application/json" });
      response.end(body);
    });
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");

  try {
    const child = spawn(testScriptPath ? process.execPath : "pnpm",
      testScriptPath ? [testScriptPath] : ["run", script], {
      cwd: path.resolve(__dirname, ".."),
      env: {
        ...process.env,
        NPM_TOKEN: "",
        NODE_AUTH_TOKEN: "",
        npm_config_registry: `http://127.0.0.1:${server.address().port}/`,
      },
    });
    let output = "";
    child.stdout.on("data", (chunk) => { output += chunk; });
    child.stderr.on("data", (chunk) => { output += chunk; });
    const [code] = await once(child, "close");
    return { code, output, requests };
  } finally {
    server.close();
  }
}

for (const severity of [null, "moderate", "high", "critical"]) {
  test(`shared audit command ${severity || "clean"} report`, async () => {
    const result = await runAudit(JSON.stringify(report(severity)));
    assert.equal(result.code, severity === "high" || severity === "critical" ? 1 : 0, result.output);
  });
}

test("shared audit command rejects a high advisory even if the counts are wrong", async () => {
  const data = report("high");
  data.metadata.vulnerabilities.high = 0;
  const result = await runAudit(JSON.stringify(data));
  assert.notEqual(result.code, 0, result.output);
});

test("shared audit command rejects high counts even without advisory details", async () => {
  const data = report(null);
  data.metadata.vulnerabilities.high = 1;
  const result = await runAudit(JSON.stringify(data));
  assert.notEqual(result.code, 0, result.output);
});

for (const [name, body, status] of [
  ["missing data", "", 200],
  ["malformed data", "{", 200],
  ["invalid report", "{}", 200],
  ["registry error", JSON.stringify({ error: "audit unavailable" }), 400],
  ["error alongside a clean report", JSON.stringify({ ...report(null), error: "audit unavailable" }), 200],
  ["lower findings missing details", JSON.stringify({ ...report("moderate"), advisories: {} }), 200],
]) {
  test(`shared audit command rejects ${name}`, async () => {
    const result = await runAudit(body, status);
    assert.notEqual(result.code, 0, result.output);
  });
}

test("publish helper rejects critical findings before checking auth or publishing", async () => {
  const result = await runAudit(JSON.stringify(report("critical")), 200, "publish:packages");
  assert.equal(result.code, 1, result.output);
  assert.match(result.output, /Publishing blocked: the production dependency audit did not pass/);
  assert.doesNotMatch(result.output, /==> pnpm publish/);
  assert.ok(result.requests.length > 0);
  assert.ok(result.requests.every((url) => url.includes("/-/npm/v1/security/")), result.requests.join(", "));
});

const { classifySevereAdvisories, readExceptionPolicy } = require("./security-audit-exceptions");
const checkTime = Date.parse("2030-01-10T12:00:00Z");
const approved = {
  advisory: "GHSA-2345-6789-cfgh",
  package: "example",
  severity: "high",
  version: "1.2.3",
  owner: "@maintainer",
  expires: "2030-01-11",
  reason: "Synthetic policy test",
  approval: "Test fixture",
};
const advisory = {
  github_advisory_id: approved.advisory,
  module_name: approved.package,
  severity: approved.severity,
  findings: [{ version: approved.version }],
};
const severeCounts = { high: 1, critical: 0 };

test("a reviewed exception applies only before midnight UTC on its expiry date", () => {
  const exceptions = readExceptionPolicy([approved]);
  const active = classifySevereAdvisories([advisory], severeCounts, exceptions, checkTime);
  assert.equal(active.accepted.length, 1);
  assert.equal(active.blocked.length, 0);
  assert.equal(active.inconsistent, false);
  const expired = classifySevereAdvisories([advisory], severeCounts, exceptions, Date.parse("2030-01-11T00:00:00Z"));
  assert.equal(expired.blocked.length, 1);
});

test("an exception does not cover changed identity, package, severity, or added versions", () => {
  const exceptions = readExceptionPolicy([approved]);
  for (const change of [
    { github_advisory_id: "GHSA-2345-6789-cfgj" },
    { module_name: "other-package" },
    { severity: "critical" },
    { findings: [{ version: approved.version }, { version: "1.2.4" }] },
    { findings: [] },
  ]) {
    const result = classifySevereAdvisories([{ ...advisory, ...change }], severeCounts, exceptions, checkTime);
    assert.equal(result.blocked.length, 1);
  }
});

test("a count without complete severe advisory details cannot be exempted", () => {
  const result = classifySevereAdvisories([advisory], { high: 2, critical: 0 },
    readExceptionPolicy([approved]), checkTime);
  assert.equal(result.inconsistent, true);
});

test("the exception policy rejects missing owners, invalid dates, missing approval and duplicate records", () => {
  for (const data of [
    {},
    [{ ...approved, owner: "" }],
    [{ ...approved, expires: "2030-02-30" }],
    [{ ...approved, expires: undefined }],
    [{ ...approved, approval: "" }],
    [approved, approved],
  ]) {
    assert.throws(() => readExceptionPolicy(data), /exceptions|audit exception/);
  }
});

test("the shared audit command uses reviewed exceptions without altering the report", async () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "xtask-audit-test-"));
  const scripts = path.join(temp, "scripts");
  const config = path.join(temp, ".github");
  try {
    fs.mkdirSync(scripts);
    fs.mkdirSync(config);
    for (const name of ["security-audit.js", "security-audit-exceptions.js"]) {
      fs.copyFileSync(path.join(__dirname, name), path.join(scripts, name));
    }
    const policy = path.join(config, "security-audit-exceptions.json");
    const auditScript = path.join(scripts, "security-audit.js");
    const data = report("high");
    data.advisories[123] = { ...data.advisories[123], ...advisory };
    const future = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10);
    fs.writeFileSync(policy, JSON.stringify([{ ...approved, expires: future }]));
    const allowed = await runAudit(JSON.stringify(data), 200, undefined, auditScript);
    assert.equal(allowed.code, 0, allowed.output);
    assert.match(allowed.output, /Production audit: 1 high, 0 critical/);
    assert.match(allowed.output, /Approved exception:/);

    fs.writeFileSync(policy, JSON.stringify([{ ...approved, expires: "2000-01-01" }]));
    const denied = await runAudit(JSON.stringify(data), 200, undefined, auditScript);
    assert.equal(denied.code, 1, denied.output);
    assert.match(denied.output, /Unapproved or expired/);
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
});
