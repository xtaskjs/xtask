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
  adapter: new FastifyAdapter(fastifyApp, {
    templateEngine: { views: { home: "home.html" } },
  }),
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
    views: { home: "home.html" },
  },
  staticFiles: {
    publicPath: path.join(process.cwd(), "resources/public"),
    urlPrefix: "/assets",
  },
});
```

For example, `resources/public/app.css` is available at `/assets/app.css`.

### Mount precedence

- A native Fastify route that matches instead of the adapter wildcard wins,
  even under `/assets`.
- For `GET` at or below a dedicated mount such as `/assets`, the static
  handler runs before xTaskJS controllers. A missing, rejected, or unavailable
  resource returns plain `404 Not Found` without trying a controller.
- The mount is matched on a path boundary. For example, `/assets-old/app.css`
  is outside `/assets`. Requests outside the mount and methods other than
  `GET` are not served by the static handler.
- With an explicit `/` mount, an existing permitted asset wins, but a miss
  falls through to normal xTaskJS routing.

There is no directory listing or automatic index. Static responses are streamed by
[`@fastify/send`](https://github.com/fastify/send). The adapter checks the
configured root and allows only regular files in that root. Dotfiles,
symbolic links and directory junctions inside the root are not followed,
even when they point to other public files. The configured root itself
cannot be a symbolic link. Rejected paths get the same response as a
missing asset under the dedicated mount.

### Static request limits

Dedicated mounts (for example `/assets`) allow 300 GET requests per socket
peer within 60 seconds by default. Missing assets count toward the same quota.
A limited response is `429 Too Many Requests` with `Retry-After` in seconds
and `Cache-Control: no-store`. The limit does not affect controller requests
or native Fastify routes that take precedence over the adapter.

Use `staticFiles.rateLimit: { max: 120, timeWindowMs: 60_000 }` to tune the
quota. Counters live in the application process. Behind a reverse proxy,
clients can share its socket address; forwarded headers are not used by this
limiter. For per-client limits at a trusted proxy or CDN, enforce the limit
there, prevent direct access to the origin, and set
`staticFiles.rateLimit: false` to avoid counting the proxy as one client.
Do not disable the adapter's limit on an unprotected public origin.

The legacy `/` mount has no adapter-level static quota because asset misses
can be ordinary controller requests. Migrate to a dedicated mount for
adapter-level limiting, or enforce the policy at the trusted edge.

### Migrate from implicit static serving

1. Set `staticFiles.publicPath` to the absolute path of your existing public
   asset directory and set `staticFiles.urlPrefix` to `"/assets"`.
2. Update templates and asset URLs, for example `/app.css` to
   `/assets/app.css` and `/app.js` to `/assets/app.js`. Check any proxy or CDN
   rules that refer to the old URLs. The Fastify samples 03 and 15 use this layout.
3. If you need to keep the old URLs, use `urlPrefix: "/"` explicitly. If you
   don't need static serving, omit `staticFiles` or set `enabled: false`.

You can also use the adapter shortcut in `@xtaskjs/core` (without static serving or built-in file views):

```typescript
await CreateApplication({
  adapter: "fastify",
  adapterInstance: fastifyApp,
});
```

### Public-asset caching

The built-in static handler does not add `Cache-Control`, `ETag`, or
`Last-Modified` headers by default. It does not expose a cache policy through
`staticFiles`. This is not a `no-store` guarantee: a browser or proxy can apply
its own policy when no explicit directive is present
([HTTP Caching, RFC 9111](https://www.rfc-editor.org/rfc/rfc9111.html#section-4.2.2)).

If you set a cache policy at a reverse proxy or CDN, apply it only to successful
responses for known public assets under the dedicated mount, not to controllers,
authenticated responses, or missing assets:

- **Versioned or content-hashed filenames** such as `app.a1b2c3.css`: a long
  lifetime can be appropriate, for example
  `Cache-Control: public, max-age=31536000, immutable`. Use a new URL whenever
  the bytes change ([RFC 8246](https://www.rfc-editor.org/rfc/rfc8246.html)).
- **URLs reused across deploys** such as `app.css`: use a short lifetime or
  require revalidation with `Cache-Control: no-cache`. Without a validator,
  revalidation may require fetching the full file again.

With a sample running on port 3000, inspect the response to a normal GET:

```bash
curl -sS -D - -o /dev/null http://127.0.0.1:3000/assets/app.css
```

Check the headers directly and, if applicable, separately through your proxy or CDN.

## Built-in HTML views

Register each view once in `templateEngine.views`, for example
`{ home: "home.html", article: "blog/article.html" }`. Controllers continue to use
`view("home", model)`; the built-in renderer no longer treats view identifiers
as filenames. Registered filenames must resolve inside `viewsPath`. Only put
trusted, application-authored templates in that directory.

`{{value}}` and nested model keys are escaped in HTML text and supported quoted
attributes. Quoted anchor `href` placeholders must occupy the whole attribute
and take a root-relative URL. Script, style, unquoted attributes, HTML
structure, and other unsupported interpolation contexts are rejected.

### Migrating intentional HTML fragments

Keep `{{value}}` for ordinary model data. If a legacy template expected a string
to become markup, prefer moving fixed markup into the template itself. For a
fragment that must come from the model, use both an explicit template slot and
the adapter helper:

```html
<!-- home.html, registered as "home" in templateEngine.views -->
<section>{{{notice}}}</section>
```

```ts
import { trustedHtml, view } from "@xtaskjs/fastify-http";

return view("home", { notice: trustedHtml("<p><strong>Maintenance complete.</strong></p>") });
```

Use `trustedHtml()` only with application-authored markup or output already
sanitized for HTML fragments by the application. The helper does not sanitize:
never wrap raw request data, user content or unreviewed external HTML. Obtain
the helper from the same adapter that renders the view. A plain string in
a triple-brace slot is rejected; a wrapped value in double braces is still escaped.

The triple-brace slot must be the only content (apart from whitespace) in an
explicitly closed `article`, `aside`, `div`, `footer`, `header`, `main`, `nav` or
`section` element. It cannot be used in attributes, links, scripts, or styles.

Configured custom render callbacks and native engines keep receiving their
original template identifiers and model values. They are responsible for
choosing trusted templates and applying escaping appropriate to their contexts.

## Resources
- Project site and documentation: [xtaskjs.io](https://xtaskjs.io)
- npm package: [@xtaskjs/express-http](https://www.npmjs.com/package/@xtaskjs/fastify-http)
- Source repository: [xtaskjs/xtaskjs](https://github.com/xtaskjs/xtaskjs)