# @xtaskjs/throttler

Rate limiter integration for [xtaskjs.io](https://xtaskjs.io). Throttler ensures that users can only make a limited number of requests per TTL window to each endpoint. Users are identified by their IP address by default, and a custom key generator can be provided for alternative identification strategies.

Throttler includes a built-in in-memory store to track request counts. It also supports Redis as an alternative storage provider through an optional peer dependency.

The package integrates automatically with the xtaskjs dependency container and the xtaskjs lifecycle. When `@xtaskjs/throttler` is installed in an xtaskjs application, it is discovered and initialized without requiring manual wiring.

## Installation

```bash
npm install @xtaskjs/throttler
```

For Redis-backed throttling, also install the `redis` package:

```bash
npm install redis
```

## Quick Start

### Global configuration

```ts
import { configureThrottler } from "@xtaskjs/throttler";

configureThrottler({
  limit: 100,    // max requests per TTL window
  ttl: "1m",     // window duration (ms, s, m, h, d)
  driver: "memory", // "memory" | "redis"
});
```

### Applying the decorator

```ts
import { Controller, Get } from "@xtaskjs/common";
import { Throttle } from "@xtaskjs/throttler";

@Controller("/api")
export class ItemsController {

  // Inherits the global configuration (100 req / 1 min)
  @Throttle(10, "30s")
  @Get("/items")
  listItems() {
    return [];
  }
}
```

`@Throttle` can be applied at the **class** level (applies to all routes) or at the **method** level (applies to a specific route). A method-level decorator always takes precedence over the class-level one.

### TTL format

| Input | Meaning |
|-------|---------|
| `500` / `"500ms"` | 500 milliseconds |
| `"30s"` | 30 seconds |
| `"5m"` | 5 minutes |
| `"1h"` | 1 hour |
| `"1d"` | 1 day |

### Reverse proxy deployments

The default key is the adapter's `request.clientIdentity.ip`. If it is
unavailable, the limiter uses the socket peer (`socket.remoteAddress`, or
`raw.socket.remoteAddress` for Fastify). If neither supplies a valid IP, the
request shares the `"unknown"` bucket. Throttler does not interpret
`X-Forwarded-For`, `Forwarded` or the framework's `request.ip` itself.

| Deployment | Configuration |
|------------|---------------|
| Direct connection | No proxy configuration. The socket peer is the client. |
| One HTTP reverse proxy | Restrict access to the application to that proxy. Have it replace incoming `X-Forwarded-For` with the IP it observes, and trust its address in the adapter. |
| Multiple HTTP reverse proxies | Only trust proxy addresses you operate. The internet-facing proxy replaces the incoming header; downstream trusted proxies append the address of their immediate upstream peer. The HTTP adapter stops at the first untrusted hop. |

For a single NGINX proxy on the same host, keep the application bound to
loopback and set this in the NGINX location that forwards to it:

```nginx
proxy_set_header X-Forwarded-For $remote_addr;
```

This example assumes NGINX sees the client directly. If NGINX runs in a
container or on another host, use the proxy address actually seen by the app
and keep the app reachable only from the trusted proxy. See the [NGINX
`proxy_set_header` reference](https://nginx.org/en/docs/http/ngx_http_proxy_module.html#proxy_set_header).

Configure trust in the HTTP adapter, **not** in `configureThrottler()`.
For the named adapters selected through Core, the same option is available
with `node-http`, `express`, or `fastify`:

```ts
import { CreateApplication } from "@xtaskjs/core";

await CreateApplication({
  adapter: "node-http",
  autoListen: true,
  server: { host: "127.0.0.1", port: 3000 },
  clientIdentity: { trustProxy: (ip) => ip === "127.0.0.1" },
});
```

For Core's named Express and Fastify adapters, supply the existing framework
instance as `adapterInstance`. Standalone adapters without this integration
and custom adapters that do not emit `clientIdentity` use the socket fallback. If the
proxy sends no usable forwarded IP, or the topology cannot establish a trusted
chain, requests can share the proxy's socket bucket. An unvalidated client
header is not a suitable alternative.

Before enabling proxy trust, verify the boundary: the proxy operator must
replace the incoming forwarding header at the public edge and restrict access
to the backend; the application operator must configure the adapter to trust
only the proxy addresses seen on the transport. The limiter only consumes the
resulting identity. Check with a disposable endpoint with a low limit: a
direct client should reach its own limit; through a trusted proxy, one client
getting HTTP 429 must not block a second client. With proxy trust disabled,
both forwarded requests intentionally share the proxy's socket bucket.

The repository exercises those three cases with temporary loopback HTTP
servers and no external proxy or Redis dependency:

```bash
pnpm --filter @xtaskjs/throttler exec vitest run test/reverse-proxy.integration.test.ts
```

**Migration:** if you relied on the previous default forwarding-header or
`request.ip` keys, configure the adapter before deployment. Clients behind an
unconfigured proxy share the proxy's bucket. Existing counters under the old
keys are not moved; they expire under their normal TTL. Redis and memory store
configuration is unchanged.

### Custom key generator

Both `configureThrottler({ keyGenerator })` and the `keyGenerator` option in
`@Throttle(limit, ttl, options)` still accept
`(context: ThrottleKeyContext) => string | Promise<string>`. The guard passes
the original request with `method` and `path`. A decorator-level generator
takes precedence over the global generator, and custom results are used as
returned. For example, use a user ID set by authenticated middleware:

```ts
configureThrottler({
  limit: 60,
  ttl: "1m",
  keyGenerator: ({ request }) =>
    request?.user?.id != null
      ? "user:" + String(request.user.id)
      : request?.clientIdentity?.ip ?? "unknown",
});
```

With a custom generator, the application is responsible for choosing trusted
inputs. Do not copy forwarding headers into a key.

### `skipIf`

Skip throttling entirely for certain requests:

```ts
configureThrottler({
  skipIf: ({ request }) => request?.headers?.["x-internal-token"] === process.env.INTERNAL_TOKEN,
});
```

### Redis store

```ts
configureThrottler({
  driver: "redis",
  redis: { url: "redis://localhost:6379" },
});
```

You can pass an existing `redis` client instance:

```ts
import { createClient } from "redis";

const client = createClient({ url: "redis://localhost:6379" });
await client.connect();

configureThrottler({
  driver: "redis",
  redis: { client },
});
```

### Injecting `ThrottlerService`

```ts
import { AutoWired, Qualifier } from "@xtaskjs/core";
import { ThrottlerService, getThrottlerServiceToken } from "@xtaskjs/throttler";

export class MyService {
  @AutoWired()
  @Qualifier(getThrottlerServiceToken())
  private throttler!: ThrottlerService;

  async resetLimit(ip: string) {
    await this.throttler.reset(ip);
  }
}
```

## Resources

- [Website](https://xtaskjs.io)
- [npm package](https://www.npmjs.com/package/@xtaskjs/throttler)
- [Source repository](https://github.com/xtaskjs/xtask)
