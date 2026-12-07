<p align="center">
  <a href="https://xtaskjs.io/"><img src="docs/assets/xtask-mark.svg" width="72" height="72" alt="xTaskJS logo"></a>
</p>

<h1 align="center">xTaskJS</h1>

<p align="center">
  A modular TypeScript framework for Node.js. Build with controllers and dependency injection, and choose Node HTTP, Express, or Fastify.
</p>

<p align="center">
  <a href="https://github.com/xtaskjs/xtask/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/xtaskjs/xtask/actions/workflows/ci.yml/badge.svg?branch=main"></a>
  <a href="https://www.npmjs.com/package/@xtaskjs/core"><img alt="@xtaskjs/core on npm" src="https://img.shields.io/npm/v/%40xtaskjs%2Fcore?label=core"></a>
  <a href="LICENSE"><img alt="MIT license" src="https://img.shields.io/badge/license-MIT-blue"></a>
</p>

<p align="center">
  <a href="https://xtaskjs.io/documentation">Documentation</a> ·
  <a href="#quick-start">Quick start</a> ·
  <a href="samples/README.md">Examples</a> ·
  <a href="https://github.com/xtaskjs/xtask/releases">Releases</a>
</p>

## Quick start

Run the [minimal Node HTTP app](samples/01-new_app/README.md). It starts locally without Docker, Redis, or a database. Use Node.js 22 and pnpm 10.0.0 (the version pinned in the workspace); on Windows, run these commands in WSL.

```bash
git clone https://github.com/xtaskjs/xtask.git
cd xtask
pnpm install --frozen-lockfile
pnpm run build --filter=@xtaskjs/core --filter=@xtaskjs/config
pnpm --filter 01-new_app start
```

Open [`/health`](http://127.0.0.1:3000/health), or run `curl -fsS http://127.0.0.1:3000/health` in another terminal. It returns HTTP 200 and JSON with `"status": "ok"`.

## Choose your HTTP server

xTaskJS keeps route decorators, dependency injection, and the application lifecycle in the shared runtime. Select the HTTP adapter to match your app. Server-specific middleware and plugins stay with the adapter.

| Start with | Runnable example |
| --- | --- |
| **Node HTTP** for a minimal app | [01 · Node HTTP](samples/01-new_app/README.md) |
| **Express** for Express middleware and views | [02 · Express](samples/02-express_app/README.md) |
| **Fastify** for Fastify plugins and routes | [03 · Fastify](samples/03-fastify_app/README.md) |

Use the [CLI guide](https://xtaskjs.io/documentation/cli) for scaffolding and generators, or browse [all examples](samples/README.md) by what you want to build.

## Workspace packages

| Area | Packages |
| --- | --- |
| Runtime and HTTP | [core](packages/core/README.md), [common](packages/common/README.md), [express-http](packages/express-http/README.md), [fastify-http](packages/fastify-http/README.md) |
| Application fundamentals | [config](packages/config/README.md), [validation](packages/validation/README.md), [value-objects](packages/value-objects/README.md), [testing](packages/testing/README.md) |
| Data and domain | [typeorm](packages/typeorm/README.md), [cqrs](packages/cqrs/README.md), [event-source](packages/event-source/README.md) |
| Security and performance | [security](packages/security/README.md), [throttler](packages/throttler/README.md), [cache](packages/cache/README.md) |
| Background and realtime work | [scheduler](packages/scheduler/README.md), [queues](packages/queues/README.md), [socket-io](packages/socket-io/README.md) |
| Integrations | [internationalization](packages/internationalization/README.md), [mailer](packages/mailer/README.md), [mcp](packages/mcp/README.md), [bots](packages/bots/README.md) |

## Contribute

Read the [contributing guide](CONTRIBUTING.md) before you open an issue or a pull request. Run `make help` for the workspace commands or `make check` for the full local check. Use [GitHub Issues](https://github.com/xtaskjs/xtask/issues) for bugs and feature requests. For security concerns, see the [repository security page](https://github.com/xtaskjs/xtask/security) rather than posting vulnerability details in a public issue.

### Publishing workspace packages to npm

Maintainers: see the [release and publishing guide](docs/maintainers/releasing.md) for npm Trusted Publishing, package versioning, and grouped GitHub releases.

### Startup import concurrency

See [startup import concurrency](docs/maintainers/releasing.md#startup-import-concurrency) for the existing runtime tuning notes.

## License

[MIT](LICENSE)
