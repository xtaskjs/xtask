import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

const smoke = String.raw`
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
const [adapter, mode] = process.argv.slice(1);
const require = createRequire(import.meta.url);
const load = mode === "require" ? async (name) => require(name) : (name) => import(name);
const api = await load("@xtaskjs/" + adapter);
const express = adapter === "express-http";
const library = await load(express ? "express" : "fastify");
const app = (library.default ?? library)();
const root = await mkdtemp(join(tmpdir(), "xtask-built-views-"));
try {
  await writeFile(join(root, "safe.html"), "<h1>🌍 {{title}}</h1>");
  await writeFile(join(root, "unsafe.html"), '<style>{{theme}}</style>');
  const Adapter = express ? api.ExpressAdapter : api.FastifyAdapter;
  assert.equal(typeof Adapter, "function");
  const instance = new Adapter(app, {
    templateEngine: { viewsPath: root, views: { safe: "safe.html", unsafe: "unsafe.html" } },
    staticFiles: { enabled: false },
  });
  const result = api.view("safe", { title: "R&D <Acme>" });
  // Call the published adapter with real framework instances and capture its response.
  let html;
  const response = {
    header() { return this; },
    status() { return this; },
    code() { return this; },
    type() { return this; },
    send(value) { html = value; return this; },
  };
  await instance.renderView({}, response, result);
  assert.equal(html, "<h1>🌍 R&amp;D &lt;Acme&gt;</h1>");
  // Unsupported placeholder contexts must still fail closed.
  html = undefined;
  await assert.rejects(instance.renderView({}, response, api.view("unsafe", { theme: "blue" })), /unsupported HTML context/);
  assert.equal(html, undefined);
} finally {
  if (!express) await app.close();
  await rm(root, { recursive: true, force: true });
}
`;

for (const adapter of ["express-http", "fastify-http"]) {
  for (const mode of ["require", "import"]) {
    test(`${adapter} built package: ${mode} and safe file rendering`, () => {
      const result = spawnSync(process.execPath, [
        "--no-experimental-require-module", "--input-type=module", "--eval", smoke, adapter, mode,
      ], {
        cwd: fileURLToPath(new URL(`../packages/${adapter}/`, import.meta.url)),
        encoding: "utf8",
        timeout: 30_000,
      });
      if (result.error) throw result.error;
      assert.equal(result.status, 0, result.stdout + result.stderr);
    });
  }
}
