# @xtaskjs/core

Core package for xtaskjs, a modern, fast Node.js web framework.

This package is part of the xtaskjs project, hosted at [xtaskjs.io](https://xtaskjs.io).

## Installation
```bash
npm install @xtaskjs/core
```

## Usage
```typescript
import { ... } from '@xtaskjs/core';
```

## HTTP Platform Adapters
`@xtaskjs/core` now supports an adapter layer similar to NestJS. You can switch servers without changing controller code.

```typescript
import { CreateApplication } from "@xtaskjs/core";

async function main() {
	const app = await CreateApplication({
		adapter: "node-http", // "express" | "fastify"
		autoListen: true,
		server: { host: "127.0.0.1", port: 3000 },
		logger: {
			appName: "xTaskjs",
			useColors: true,
			file: {
				enabled: true,
				path: "./logs/app.log",
			},
		},
	});
}
```

`logger` is applied globally through the container, and each injected `Logger` automatically receives the class name as context.

With `express` or `fastify`, pass your instance in `adapterInstance`:

```typescript
const app = await CreateApplication({
	adapter: "express",
	adapterInstance: express(),
});
```

For Express support, install the adapter package:

```bash
npm install @xtaskjs/express-http
```

For Fastify support, install the adapter package:

```bash
npm install @xtaskjs/fastify-http
```

## Request Validation

`CreateApplication()` now enables a global validation pipe by default. Controllers can bind DTOs directly from the request using the decorators exported by `@xtaskjs/common`:

```typescript
import { Body, Controller, Param, Post } from "@xtaskjs/common";
import { IsString } from "class-validator";

class CreateUserDto {
	@IsString()
	name!: string;
}

@Controller("users")
class UsersController {
	@Post("/:id")
	create(@Param("id") id: string, @Body() body: CreateUserDto) {
		return { id, body };
	}
}
```

Install the validator dependencies in the app workspace:

```bash
npm install class-transformer class-validator
```

## Template Engines

Controllers can return rendered views with `view(...)`:

```typescript
import { view } from "@xtaskjs/core";

return view("home", { title: "Hello" });
```

The selected adapter must implement view rendering (for example `@xtaskjs/express-http` via `templateEngine`).

## Features
- Dependency Injection
- Application Lifecycle
- Kernel and Server utilities

## Controller Route Integration
- `Container.registerLifeCycleListeners(app)` now registers lifecycle handlers/runners and controller routes.
- `ApplicationLifeCycle.registerControllerRoute(...)` stores resolved routes.
- `ApplicationLifeCycle.dispatchControllerRoute(method, path, ...args)` executes guards, pipes, middlewares, and the route handler.

## DI Lazy Resolution
- Constructor dependencies are now injected as transparent lazy proxies.
- A dependency instance is created only on first real access (property read, method call, etc.).
- Singleton and transient scopes are preserved after lazy resolution.
- Controller instances are still resolved during lifecycle registration so routes are available at startup.

This improves startup time when your graph includes integrations that are not used on every execution path (for example scheduler, mailer, or queue services).

```typescript
import { CreateApplication } from "@xtaskjs/core";

// Startup: controllers are registered so routes are available immediately.
await CreateApplication({
	container: {
		resolutionStrategy: "lazy", // default: "lazy" | explicit eager: "eager"
	},
});

// Services behind constructor deps are instantiated on first use.
// Example: a controller dependency will be materialized when the handler accesses it.
```

Notes:
- `@AutoWired` field injection remains eager to preserve required/optional validation semantics.
- Lazy behavior currently applies to constructor-injected dependencies.

To force eager constructor injection:

```typescript
await CreateApplication({
	container: {
		resolutionStrategy: "eager",
	},
});
```

## DI Instantiation Metrics
- Container tracks per-component instantiation time and instance counts.
- Metrics are enabled by default and can be disabled with `container.metricsEnabled: false`.

```typescript
const app = await CreateApplication({
	container: {
		resolutionStrategy: "lazy",
		metricsEnabled: true,
	},
});

const kernel = app.getKernel();
const container = await kernel.getContainer();

const metrics = container.getInstantiationMetrics();
// [{ componentName, scope, instancesCreated, totalInstantiationMs, averageInstantiationMs, lastInstantiationMs }]
```

## Hot Manifest Watcher (Dev)
- In development, core can watch source directories and apply incremental manifest updates.
- On file change, only the changed file is reloaded and its container bindings are invalidated/re-registered.
- This avoids full project rescans on each restart cycle during local development.

```typescript
const app = await CreateApplication({
	hotManifestWatcher: {
		enabled: true,   // default in NODE_ENV=development
		debounceMs: 60,  // optional
	},
	container: {
		resolutionStrategy: "lazy",
	},
});
```

Notes:
- Watcher is disabled by default outside development.
- It tracks `.ts` and `.js` files and ignores `.test` / `.spec` files.

Watcher lifecycle events:
- `hotManifestUpdated`: emitted after a file hot reload attempt, includes file, components, durationMs, and metrics snapshot.
- `hotManifestMetrics`: emitted after update/error with aggregate metrics (`filesHotUpdated`, `reloadErrors`, `averageUpdateMs`, `totalUpdateMs`, `lastUpdateMs`).
- `hotManifestReloadError`: emitted when a reload fails, includes file, error message, and metrics snapshot.

## Prebuilt Manifest (Production)
To avoid runtime scans in production cold starts, you can pre-generate a manifest during build:

```bash
pnpm -C packages/core prebuild:manifest
```

Programmatic usage:

```typescript
import { prebuildManifest } from "@xtaskjs/core";

await prebuildManifest({ projectRoot: process.cwd() });
```

Runtime load order in `Kernel.boot`:
- prebuilt manifest (`.xtask-manifest.prebuilt.json`) when enabled (default in production)
- cached manifest (`.xtask-manifest.json`)
- full filesystem scan fallback

You can override in app bootstrap:

```typescript
await CreateApplication({
  prebuiltManifest: { enabled: true },
});
```

## Metrics Log Configuration
- Metrics logs are disabled by default.
- Set `XTASKJS_SHOW_METRICS_LOGS=true` to show runtime metric logs like `[Metrics] Heap MB` and `CPU { ... }`.

## Import Scan Concurrency
- Autoload now imports discovered files with a bounded async pool.
- Use `XTASK_IMPORT_CONCURRENCY` to tune how many files are imported in parallel during startup scan.
- Default is `10` (and never higher than total discovered files).

Recommended tuning by project size:
- Small apps (up to ~30 files): `6-10`
- Medium apps (~30-120 files): `10-16`
- Large apps (120+ files): `16-24`

Example:

```bash
XTASK_IMPORT_CONCURRENCY=16 npm start
```

Tip:
- Avoid very high values in constrained environments (CI, small containers) because excessive parallel imports can increase filesystem pressure and reduce overall startup stability.

## Startup Benchmark
- Run `pnpm -C packages/core benchmark:startup` from the workspace root.
- Optional env vars:
	- `XTASKJS_BENCH_WARMUP` (default: `3`)
	- `XTASKJS_BENCH_ITERATIONS` (default: `10`)
	- `XTASKJS_BENCH_NODE_ENV` (default: `test`)
- Example:
	- `XTASKJS_BENCH_WARMUP=5 XTASKJS_BENCH_ITERATIONS=20 XTASKJS_BENCH_NODE_ENV=production pnpm -C packages/core benchmark:startup`

## Integrations
Packages such as `@xtaskjs/typeorm`, `@xtaskjs/queues` or `@xtaskjs/socket-io`
plug into startup and shutdown through the `XTaskIntegration` contract. Core
starts every declared `@xtaskjs/*` package that exports `integration`, in
dependency order (`dependsOn`, then `order`), and shuts them down in reverse
order. Add your own with `registerIntegration()` or
`CreateApplication({ integrations: [...] })`.

See [Writing an xtaskjs integration](https://github.com/xtaskjs/xtask/blob/main/docs/integrations.md).

## Resources
- Project site and documentation: [xtaskjs.io](https://xtaskjs.io)
- npm package: [@xtaskjs/core](https://www.npmjs.com/package/@xtaskjs/core)
- Source repository: [xtaskjs/xtaskjs](https://github.com/xtaskjs/xtaskjs)

## HTTP client identity

Core's named `node-http`, `express` and `fastify` adapters expose
`request.clientIdentity` with `ip`, `peerIp` and `source` (`"socket"` or
`"proxy"`). The field is absent or undefined if the adapter cannot establish a
valid socket peer. Applications can read the field without changing their
controller signatures. The original framework IP and headers are not changed.

By default, the socket peer is the client. To opt in behind a known proxy:

```ts
await CreateApplication({
  clientIdentity: { trustProxy: (ip) => ip === "192.0.2.10" },
});
```

Replace the example address with the actual proxy's address. Configure the
public-facing proxy to replace incoming `X-Forwarded-For` values before
forwarding, and only trust proxy addresses you control. The adapter starts at
the socket, walks the validated forwarding chain toward the client, and stops
at the first untrusted hop. If the chain is absent, malformed, or too large,
the socket peer is used. `Forwarded` and framework-specific IP getters are
not inputs to this contract. The trust predicate sees canonical IP addresses,
including IPv4-mapped IPv6 represented as IPv4.

`clientIdentity` on `CreateApplication` is for named adapters. When passing
a `new NodeHttpAdapter(...)` or the Core Fastify compatibility adapter
directly, provide the policy in that adapter's constructor. Custom adapters
own their identity policy; leave `request.clientIdentity` unset if they cannot
establish it from the transport. See the [Throttler deployment and migration guide](../throttler/README.md#reverse-proxy-deployments) for how the limiter consumes this field.

### Contract for adapter authors

Set the optional, read-only `HttpRequestLike.clientIdentity` on the normalized
request **before** calling the registered `HttpRequestHandler`. Existing
adapters may omit it; consumers must handle an undefined identity.

| Field | What the adapter supplies |
| --- | --- |
| `peerIp` | The normalized IP of the immediate peer, obtained from the actual transport (`socket.remoteAddress` for Node HTTP and Express, `raw.socket.remoteAddress` for Fastify). |
| `ip` | The normalized client IP. Use `peerIp` unless an explicitly trusted proxy provides a valid forwarding chain. |
| `source` | `"socket"` when using the transport peer; `"proxy"` when using the validated forwarding chain. |

Reuse the public `resolveHttpClientIdentity` helper to get the same validation
and normalization as Core. Pass the address obtained from the socket, not
`request.ip`. `trustProxy` must come from the adapter's deployment configuration
and return true only for known proxies. Do not copy identity from request
headers, parameters, or the body. If the socket has no valid peer, leave the
field unset. Do not overwrite framework-native IP properties or raw headers.

```ts
import {
  resolveHttpClientIdentity,
  type HttpClientIdentityOptions,
  type HttpRequestLike,
} from "@xtaskjs/core";

function attachClientIdentity(
  request: HttpRequestLike, // The adapter's own normalized request object.
  remoteAddress: string | undefined, // The underlying transport peer.
  policy: HttpClientIdentityOptions = {},
): void {
  const identity = resolveHttpClientIdentity(
    remoteAddress,
    request.headers?.["x-forwarded-for"],
    policy,
  );
  Object.defineProperty(request, "clientIdentity", {
    value: identity ? Object.freeze(identity) : undefined,
    enumerable: true,
    configurable: true,
  });
}
```

When building an adapter, exercise the registered handler with direct traffic,
a trusted proxy, an untrusted proxy, absent or invalid forwarding metadata,
and an unavailable transport peer. Assert the complete identity, including
`peerIp` and `source`, without changing the existing request data.
