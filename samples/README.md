# Sample applications

Start with the [repository quick start](../README.md#quick-start). Each example has its own instructions for dependencies and how to run it.

- [01-new_app](01-new_app/README.md): minimal `@xtaskjs/core` node-http application.
- [02-express_app](02-express_app/README.md): Express adapter sample with static assets and file-backed views.
- [03-fastify_app](03-fastify_app/README.md): Fastify adapter sample with views and static assets.
- [04-typeorm_app](04-typeorm_app/README.md): TypeORM integration sample.
- [06-security_app](06-security_app/README.md): node-http security sample.
- [07-security_express_app](07-security_express_app/README.md): Express security sample.
- [08-email_express_app](08-email_express_app/README.md): Express mailer sample with file-backed email templates.
- [09-internationalization_app](09-internationalization_app/README.md): node-http internationalization sample with request-scoped locale resolution, custom formatters, and lazy namespaces.
- [10-internationalization_express_app](10-internationalization_express_app/README.md): Express internationalization sample with localized pages, views, and lazy checkout translations.
- [11-scheduler_app](11-scheduler_app/README.md): node-http scheduler sample with boot jobs, named groups, retries, and inspection endpoints.
- [12-cache_app](12-cache_app/README.md): in-memory query and service caching.
- [13-cache_redis_app](13-cache_redis_app/README.md): Redis-backed caching.
- [14-http_cache_web_app](14-http_cache_web_app/README.md): HTTP caching with Express.
- [15-fastify_http_cache_web_app](15-fastify_http_cache_web_app/README.md): HTTP caching with Fastify.
- [16-queues_memory_app](16-queues_memory_app/README.md): node-http queues sample using the in-memory transport, queue handlers, pattern listeners, and publish decorators.
- [17-queues_rabbitmq_app](17-queues_rabbitmq_app/README.md): node-http queues sample using RabbitMQ, topic bindings, retries, and dead-letter handling.
- [18-value_objects_app](18-value_objects_app/README.md): node-http value objects sample with DTO hydration, normalization, JSON-backed properties, and DI-backed factories.
- [19-cqrs_app](19-cqrs_app/README.md): node-http CQRS sample with a write model, read projection, command/query buses, and separate SQLite read/write databases.
- [20-cqrs_postgres_replication_app](20-cqrs_postgres_replication_app/README.md): node-http CQRS sample with PostgreSQL master/slave replication in Docker, master-only writes, and slave-only reads.
- [21-event_source_rabbitmq_app](21-event_source_rabbitmq_app/README.md): node-http event-source sample with a TypeORM-backed SQLite event store, replayed aggregates, projection updates, and RabbitMQ delivery.
- [22-event_source_cqrs_app](22-event_source_cqrs_app/README.md): node-http interoperability sample where event-source owns writes and CQRS builds the read model from persisted domain events.
- [23-socket_io_express_app](23-socket_io_express_app/README.md): Express + Socket.IO sample with decorated gateways, room joins, acknowledgements, and HTTP-triggered broadcasts.
- [24-throttler_app](24-throttler_app/README.md): request rate limiting.
- [25-testing_app](25-testing_app/README.md): in-memory testing runtime sample showing module graph creation, DI overrides/mocking, lifecycle hooks, and isolated test containers with `@xtaskjs/testing`.
- [26-bots_app](26-bots_app/README.md): unified bots sample with Telegram, Slack, and WhatsApp adapters in a single `@xtaskjs/bots` runtime.
- [27-bots_webhook_security_app](27-bots_webhook_security_app/README.md): unified bots webhook sample for Slack/Telegram with HMAC signature validation and JWT-protected audit routes via `@xtaskjs/security`.
- [28-mcp_server_app](28-mcp_server_app/README.md): MCP server sample exposing `@xtaskjs/mcp` decorators over stdio and Streamable HTTP transports.
- [29-mcp_auth_http_app](29-mcp_auth_http_app/README.md): MCP HTTP sample with Bearer/OAuth authentication over `/mcp` using the official SDK adapter.

## Bots walkthrough

Recommended order:

1. [Unified bots](26-bots_app/README.md)
2. [Webhook security](27-bots_webhook_security_app/README.md)

From the repository root, install and build the workspace first:

```bash
pnpm install --frozen-lockfile
pnpm run build
```

Then run the examples:

```bash
cd samples/26-bots_app && pnpm test && pnpm start
```

Then in a new terminal:

```bash
cd samples/27-bots_webhook_security_app && pnpm test && pnpm start
```

With the webhook sample running, trigger signed test calls:

```bash
cd samples/27-bots_webhook_security_app && pnpm run curl:webhooks
```
