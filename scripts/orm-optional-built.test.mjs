import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

// Makes typeorm and @xtaskjs/typeorm unresolvable, as if they were not installed.
const blockTypeOrm = String.raw`
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const Module = require("node:module");
const resolve = Module._resolveFilename;
Module._resolveFilename = function (request, ...rest) {
  if (request === "typeorm" || request.startsWith("typeorm/") || request === "@xtaskjs/typeorm") {
    const error = new Error("Cannot find module '" + request + "'");
    error.code = "MODULE_NOT_FOUND";
    throw error;
  }
  return resolve.call(this, request, ...rest);
};
const [mode] = process.argv.slice(1);
const load = mode === "require" ? async (name) => require(name) : (name) => import(name);
`;

const container = String.raw`
const makeContainer = (types) => {
  const named = new Map();
  const instances = new Map();
  return {
    named,
    getRegisteredTypes: () => types,
    get: (type) => {
      if (!instances.has(type)) instances.set(type, new type(named));
      return instances.get(type);
    },
    registerNamedInstance: (name, value) => named.set(name, value),
  };
};
`;

const cqrsSmoke = blockTypeOrm + container + String.raw`
import assert from "node:assert/strict";
const cqrs = await load("@xtaskjs/cqrs");

class CreateUser { constructor(id, name) { this.id = id; this.name = name; } }
class User {}
class CreateUserHandler {
  constructor(named) { this.named = named; }
  async execute(command) {
    const users = this.named.get(cqrs.getWriteRepositoryToken(User));
    await users.save(users.create({ id: command.id, name: command.name }));
    return command.id;
  }
}
cqrs.CommandHandler(CreateUser)(CreateUserHandler);

// Explicit in-memory persistence.
cqrs.configureCqrs({ persistence: cqrs.createInMemoryCqrsPersistence({ entities: [User], shareSides: true }) });
const manager = cqrs.getCqrsLifecycleManager();
const app = makeContainer([CreateUserHandler]);
await manager.initialize(app);
assert.equal(await manager.getCommandBus().execute(new CreateUser("u1", "Ada")), "u1");
const reads = app.named.get(cqrs.getReadRepositoryToken(User));
assert.equal((await reads.findOneBy({ id: "u1" })).name, "Ada");
assert.equal(manager.getPersistence().name, "memory");

// Default persistence falls back to none when TypeORM is missing; the buses still work.
await cqrs.resetCqrsIntegration();
await manager.initialize(makeContainer([]));
assert.equal(manager.getPersistence(), undefined);
assert.throws(() => manager.getReadDataSource(), /CQRS persistence is not configured/);
await cqrs.resetCqrsIntegration();
`;

const eventSourceSmoke = blockTypeOrm + container + String.raw`
import assert from "node:assert/strict";
const es = await load("@xtaskjs/event-source");

const manager = es.getEventSourceLifecycleManager();
await manager.initialize(makeContainer([]));
const store = manager.getStore();
await store.append({ stream: "user", streamId: "u1", aggregateName: "User", events: [{ eventName: "UserCreated", payload: { name: "Ada" } }] });
const history = await store.load("user", "u1");
assert.equal(history.length, 1);
assert.equal(history[0].payload.name, "Ada");
await es.resetEventSourceIntegration();

// The deprecated TypeORM store of the main entry fails only when used.
const typeormStore = es.createTypeOrmEventStore({ dataSourceName: "events" });
await assert.rejects(typeormStore.load("user", "u1"), /requires @xtaskjs\/typeorm and typeorm/);
`;

const subpathSmoke = String.raw`
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const [mode, name, exportName] = process.argv.slice(1);
const api = mode === "require" ? require(name) : await import(name);
assert.equal(typeof api[exportName], "function", name + " should export " + exportName);
`;

const run = (pkg, script, args) => {
  const result = spawnSync(process.execPath, [
    "--no-experimental-require-module", "--input-type=module", "--eval", script, ...args,
  ], {
    cwd: fileURLToPath(new URL(`../packages/${pkg}/`, import.meta.url)),
    encoding: "utf8",
    timeout: 90_000,
  });
  if (result.error) throw result.error;
  assert.equal(result.status, 0, result.stdout + result.stderr);
};

// Declarations outside the typeorm/ subpath must not need TypeORM to type-check.
const declarationsOutsideTypeOrm = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === "typeorm" ? [] : declarationsOutsideTypeOrm(path);
    return entry.name.endsWith(".d.ts") ? [path] : [];
  });

for (const pkg of ["cqrs", "event-source"]) {
  test(`${pkg} main entry declarations do not import TypeORM`, () => {
    const dist = fileURLToPath(new URL(`../packages/${pkg}/dist/cjs/`, import.meta.url));
    const files = declarationsOutsideTypeOrm(dist);
    assert.ok(files.length > 0, `no declarations found in ${dist}`);
    for (const file of files) {
      assert.doesNotMatch(
        readFileSync(file, "utf8"),
        /(from|import\()\s*["'](typeorm|@xtaskjs\/typeorm)(\/[^"']*)?["']/,
        `${file} imports TypeORM`
      );
    }
  });
}

for (const mode of ["require", "import"]) {
  test(`cqrs built package works without TypeORM (${mode})`, () => run("cqrs", cqrsSmoke, [mode]));
  test(`event-source built package works without TypeORM (${mode})`, () => run("event-source", eventSourceSmoke, [mode]));
  test(`cqrs/typeorm subpath loads (${mode})`, () =>
    run("cqrs", subpathSmoke, [mode, "@xtaskjs/cqrs/typeorm", "TypeOrmCqrsPersistence"]));
  test(`event-source/typeorm subpath loads (${mode})`, () =>
    run("event-source", subpathSmoke, [mode, "@xtaskjs/event-source/typeorm", "TypeOrmEventStore"]));
}
