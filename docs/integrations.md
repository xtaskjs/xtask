# Writing an xtaskjs integration

An integration is a package (or a piece of your application) that needs to
start when the DI container is ready and stop when the application closes: an
ORM, a message broker, a scheduler, a WebSocket server... `@xtaskjs/core` runs
every integration through one contract, `XTaskIntegration`. Core does not need
to know about a package to start it.

## The contract

```ts
import type { XTaskIntegration } from "@xtaskjs/core";

export const integration: XTaskIntegration = {
  name: "@xtaskjs/mikro-orm",
  order: 310,
  dependsOn: ["@xtaskjs/config"],
  async initialize(container, lifecycle) {
    // Open connections, register providers in the container...
  },
  async shutdown() {
    // Close what initialize() opened.
  },
};
```

| Field | Required | Meaning |
| --- | --- | --- |
| `name` | yes | Unique name, usually the package name. |
| `initialize(container, lifecycle)` | yes | Runs once the DI container is built, before the container's lifecycle listeners are registered. |
| `shutdown()` | no | Runs while the application closes. |
| `dependsOn` | no | Integrations that must initialize before this one and shut down after it. Names that are not present are ignored, so you can order yourself after an optional package. |
| `order` | no | Tie-breaker among integrations that are ready at the same time: lower runs first. Defaults to `DEFAULT_INTEGRATION_ORDER` (10000), after all built-in integrations. |
| `afterListen(container, lifecycle, adapter)` | no | Runs after the HTTP server starts listening, with the HTTP adapter. |
| `shutdownStage` | no | `"afterStop"` (default) or `"beforeServerClose"`. See [Shutdown](#shutdown). |

Core validates the object and fails startup with a `TypeError` that names the
source and the problem if it does not satisfy the contract.

## How core finds integrations

Core builds the list at startup from three sources. When two entries share a
`name`, the later source replaces the earlier one:

1. **Discovered packages.** Every `@xtaskjs/*` package declared in the
   application's `package.json` (`dependencies`, `devDependencies`,
   `peerDependencies` or `optionalDependencies`) that exports `integration`.
   Packages that are never integrations (`@xtaskjs/common`,
   `@xtaskjs/express-http`, `@xtaskjs/fastify-http`, `@xtaskjs/testing`...) are
   not loaded. A package that exports nothing named `integration` is skipped.
2. **Registered integrations.** `registerIntegration(integration)` adds one for
   every application created afterwards in the process;
   `unregisterIntegration(name)` removes it.
3. **Explicit integrations.** `CreateApplication({ integrations: [...] })`.
   Use it for integrations outside the `@xtaskjs` scope or inside your own
   application:

   ```ts
   import { CreateApplication } from "@xtaskjs/core";
   import { integration as searchIntegration } from "./search/integration";

   await CreateApplication({ integrations: [searchIntegration] });
   ```

Built-in packages released before this contract export only
`initializeXxxIntegration` / `shutdownXxxIntegration`. Core still drives them
through those functions, with the same order and arguments as before.

## Order

Integrations initialize in dependency order: each one after everything it
`dependsOn`. Among the integrations whose dependencies are satisfied, the lowest
`order` goes first; on a tie, the one found first. A dependency cycle stops
startup with an `IntegrationDependencyCycleError` that names it, for example:

```
Circular dependency between xtaskjs integrations: app/a -> app/b -> app/a
(each one lists the next in 'dependsOn'). Remove one of those entries to break the cycle.
```

The built-in integrations use these `order` values (exported as
`XTASK_INTEGRATION_ORDER`). To run between two of them, pick a value in
between, or use `dependsOn` when you actually depend on another integration.

| Package | `order` | `dependsOn` |
| --- | --- | --- |
| `@xtaskjs/config` | 100 | |
| `@xtaskjs/socket-io` | 200 | |
| `@xtaskjs/typeorm` | 300 | |
| `@xtaskjs/cqrs` | 400 | `@xtaskjs/typeorm` |
| `@xtaskjs/event-source` | 500 | `@xtaskjs/typeorm` |
| `@xtaskjs/security` | 600 | |
| `@xtaskjs/mailer` | 700 | |
| `@xtaskjs/cache` | 800 | |
| `@xtaskjs/scheduler` | 900 | |
| `@xtaskjs/queues` | 1000 | |
| `@xtaskjs/internationalization` | 1100 | |
| `@xtaskjs/throttler` | 1200 | |
| `@xtaskjs/validation` | 1300 | |
| `@xtaskjs/mcp` | 1400 | |

## Shutdown

`app.close()` shuts integrations down in the reverse of their initialization
order, in two stages:

1. `"beforeServerClose"` integrations, before the HTTP server closes. Use it for
   anything attached to the server, such as WebSockets, so open connections do
   not keep it from closing.
2. The HTTP server closes and the lifecycle stops.
3. `"afterStop"` integrations (the default): databases, brokers, schedulers...

## Testing an integration

`sortIntegrations()` returns a list in the order core would use, and
`IntegrationRuntime` runs one:

```ts
import { IntegrationRuntime, sortIntegrations } from "@xtaskjs/core";

const runtime = new IntegrationRuntime(sortIntegrations([configIntegration, integration]));
await runtime.initialize(container, lifecycle);
await runtime.shutdown("afterStop");
```

`resolveIntegrations()` returns the full, sorted list core would start for the
current application.
