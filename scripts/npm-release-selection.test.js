const test = require("node:test");
const assert = require("node:assert/strict");
const { readPublishedVersions, selectUnpublished } = require("./npm-release-selection");
const pkg = (name, version) => ({ name: "@xtaskjs/" + name, manifest: { version } });

test("skips existing versions, keeps dependency order and can resume a partial release", async () => {
  const packages = [pkg("common", "1.0.49"), pkg("core", "1.1.0"), pkg("fastify-http", "2.0.0")];
  const versions = new Map([
    ["@xtaskjs/common", new Set(["1.0.49"])],
    ["@xtaskjs/core", new Set(["1.0.49"])],
    ["@xtaskjs/fastify-http", new Set(["1.0.48"])],
  ]);
  const lookup = (name) => versions.get(name);
  const plan = await selectUnpublished(packages, lookup);
  assert.deepEqual(plan.published, packages.slice(0, 1));
  assert.deepEqual(plan.pending, packages.slice(1));
  versions.get("@xtaskjs/core").add("1.1.0");
  assert.deepEqual((await selectUnpublished(packages, lookup)).pending, packages.slice(2));
  versions.get("@xtaskjs/fastify-http").add("2.0.0");
  assert.deepEqual((await selectUnpublished(packages, lookup)).pending, []);
});

test("aborts on a registry error, new prerelease or stale version", async () => {
  await assert.rejects(selectUnpublished([pkg("core", "1.1.0")], () => { throw Error("offline"); }), /offline/);
  await assert.rejects(selectUnpublished([pkg("core", "1.1.0-rc.1")], () => new Set(["1.0.49"])), /stable versions/);
  await assert.rejects(selectUnpublished([pkg("core", "1.1.0")], () => new Set(["1.2.0"])), /older/);
});

test("checks version metadata and fails closed on unknown package or bad responses", async () => {
  const name = "@xtaskjs/core";
  for (const [status, error] of [[404, /not registered/], [429, /429/], [500, /500/]]) {
    await assert.rejects(readPublishedVersions(name, async () => new Response(null, { status })), error);
  }
  await assert.rejects(readPublishedVersions(name, async () => Response.json({ name, versions: [] })), /Invalid/);
  assert.deepEqual(await readPublishedVersions(name, async () => Response.json({ name, versions: { "1.1.0": {} } })), new Set(["1.1.0"]));
});
