# @xtaskjs/fastify-http

> Requires Fastify 5.12.2 or newer in the Fastify 5 line. Fastify 4 is no longer supported by this adapter.

Fastify adapter package for xtaskjs HTTP applications.

This package is part of the xtaskjs project, hosted at [xtaskjs.io](https://xtaskjs.io).

## Installation
```bash
npm install @xtaskjs/fastify-http
```

## Usage
```typescript
import fastify from "fastify";
import { CreateApplication, view } from "@xtaskjs/core";
import { FastifyAdapter } from "@xtaskjs/fastify-http";

const fastifyApp = fastify();
const app = await CreateApplication({
  adapter: new FastifyAdapter(fastifyApp),
});

await app.listen({ port: 3000 });

// In a controller:
return view("home", { title: "Hello" });
```

By default, `FastifyAdapter` uses:

- `views/` as templates directory
- `.html` as the template extension for filesystem templates

## Custom Views and Static Assets

Static file serving is disabled by default in every environment. To enable it,
supply both an absolute `publicPath` and an explicit `urlPrefix`. Use a
dedicated assets directory containing only public files. It must exist when
the adapter starts. Keep the directory and its parents writable only by trusted
deployment processes; do not serve from a directory used for uploads. Restart
the adapter if your deployment replaces the asset directory itself.

```typescript
import path from "path";

const adapter = new FastifyAdapter(fastifyApp, {
  templateEngine: {
    viewsPath: path.join(process.cwd(), "resources/views"),
    fileExtension: ".html",
  },
  staticFiles: {
    publicPath: path.join(process.cwd(), "resources/public"),
    urlPrefix: "/assets",
  },
});
```

For example, `resources/public/app.css` is then available at `/assets/app.css`.
Native Fastify routes matched before the adapter wildcard take precedence.
For GET requests at or under a dedicated mount, static assets take precedence
over xTaskJS controllers; a missing or unavailable asset returns plain
`404 Not Found` rather than falling through to a controller. Requests outside
the mount continue to xTaskJS as before. There is no directory listing or
automatic index. Static responses are streamed by
[`@fastify/send`](https://github.com/fastify/send). The adapter checks the
configured root and allows only regular files in that root. Dotfiles,
symbolic links and directory junctions inside the root are not followed,
even when they point to other public files. The configured root itself
cannot be a symbolic link. Rejected paths get the same response as a
missing asset under the dedicated mount.

**Migrating from implicit static serving:** If your app previously used
`public/` and URLs such as `/app.css`, declare that directory explicitly and
prefer moving those URLs to `/assets/app.css`. To preserve old URLs, configure
`urlPrefix: "/"` explicitly. With that compatibility mount, existing assets
win, but misses fall through to normal xTaskJS routing and its usual 404.

You can also use the adapter shortcut in `@xtaskjs/core` (without static serving):

```typescript
await CreateApplication({
  adapter: "fastify",
  adapterInstance: fastifyApp,
});
```

## Resources
- Project site and documentation: [xtaskjs.io](https://xtaskjs.io)
- npm package: [@xtaskjs/express-http](https://www.npmjs.com/package/@xtaskjs/fastify-http)
- Source repository: [xtaskjs/xtaskjs](https://github.com/xtaskjs/xtaskjs)