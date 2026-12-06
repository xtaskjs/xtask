const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { applyPlan, nextVersion, planVersions, publishingManifest } = require("./version-changed-packages");

const pkg = (name, version = "1.2.3") => ({ name: "@xtaskjs/" + name, version });

test("computes SemVer increments without affecting other segments", () => {
  assert.deepEqual(["major", "minor", "patch"].map((kind) => nextVersion("1.2.3", kind)),
    ["2.0.0", "1.3.0", "1.2.4"]);
  assert.throws(() => nextVersion("1.2.3-rc.0", "patch"), /stable/);
});

test("manifest detection ignores version, test scripts and tooling dependencies", () => {
  assert.deepEqual(
    publishingManifest({ version: "1.0.0", devDependencies: { vitest: "^1" }, scripts: { test: "a" } }),
    publishingManifest({ version: "1.0.1", devDependencies: { vitest: "^2" }, scripts: { test: "b" } })
  );
  assert.notDeepEqual(publishingManifest({ peerDependencies: { zod: "^3" } }),
    publishingManifest({ peerDependencies: { zod: "^4" } }));
});

test("uses per-package bumps and leaves pending or first npm versions alone", async () => {
  const result = await planVersions(
    [pkg("fastify-http"), pkg("core"), pkg("mailer", "1.3.0"), pkg("new")],
    { bump: "patch", major: "@xtaskjs/fastify-http" },
    (name) => name.endsWith("/new") ? null : ["1.2.3", "2.0.0-rc.1"]
  );
  assert.deepEqual(result.map((entry) => entry.target), ["2.0.0", "1.2.4", undefined, undefined]);
  assert.match(result[2].detail, /already prepared/);
});

test("rejects stale versions and invalid package selections", async () => {
  await assert.rejects(planVersions([pkg("core")], { patch: "unknown" }, () => ["1.2.3"]), /not a changed/);
  await assert.rejects(planVersions([pkg("core")], { patch: "core", major: "core" }, () => ["1.2.3"]), /More than one/);
  await assert.rejects(planVersions([pkg("core")], { bump: "patch" }, () => ["1.2.3", "2.0.0"]), /behind npm/);
  await assert.rejects(planVersions([pkg("core")], { bump: "patch" }, () => { throw Error("offline"); }), /offline/);
});

test("requires explicit bumps and only edits the selected manifest version", async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "xtaskjs-bump-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const filename = path.join(dir, "package.json");
  const original = '{\r\n  "name": "@xtaskjs/core",\r\n  "version": "1.2.3",\r\n  "dependencies": {"@xtaskjs/common": "workspace:^"}\r\n}\r\n';
  fs.writeFileSync(filename, original);
  const project = { ...pkg("core"), filename, original };
  const registry = () => ["1.2.3"];
  const unassigned = await planVersions([project], {}, registry);
  assert.throws(() => applyPlan(unassigned), /No files changed/);
  assert.equal(fs.readFileSync(filename, "utf8"), original);
  const plan = await planVersions([project], { minor: "core" }, registry);
  assert.equal(applyPlan(plan), 1);
  assert.equal(fs.readFileSync(filename, "utf8"), original.replace('"1.2.3"', '"1.3.0"'));
  const pending = await planVersions([{ ...project, version: "1.3.0" }], { minor: "core" }, registry);
  assert.equal(applyPlan(pending), 0);
});
