const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const http = require("node:http");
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

async function runAudit(body, status = 200) {
  const server = http.createServer((request, response) => {
    request.resume();
    request.on("end", () => {
      response.writeHead(status, { "content-type": "application/json" });
      response.end(body);
    });
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");

  try {
    const child = spawn("pnpm", ["run", "security:audit"], {
      cwd: require("node:path").resolve(__dirname, ".."),
      env: { ...process.env, npm_config_registry: `http://127.0.0.1:${server.address().port}/` },
    });
    let output = "";
    child.stdout.on("data", (chunk) => { output += chunk; });
    child.stderr.on("data", (chunk) => { output += chunk; });
    const [code] = await once(child, "close");
    return { code, output };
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
]) {
  test(`shared audit command rejects ${name}`, async () => {
    const result = await runAudit(body, status);
    assert.notEqual(result.code, 0, result.output);
  });
}
