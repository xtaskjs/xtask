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

async function runAudit(body, status = 200, script = "security:audit") {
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
    const child = spawn("pnpm", ["run", script], {
      cwd: require("node:path").resolve(__dirname, ".."),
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
