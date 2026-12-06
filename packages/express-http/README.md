# @xtaskjs/express-http

Express adapter package for xtaskjs HTTP applications.

This package is part of the xtaskjs project, hosted at [xtaskjs.io](https://xtaskjs.io).

## Installation
```bash
npm install @xtaskjs/express-http
```

## Express compatibility

The adapter declares the Express peer range `^4.18.0 || ^5.3.0`:

| Express line | Versions accepted by the adapter |
| --- | --- |
| 4.x | `>=4.18.0 <5.0.0` |
| 5.x | `>=5.3.0 <6.0.0` |

Verified with Node.js 22 in separate consumer installations using Express
4.18.0, 4.22.1 and 5.3.0. Checks cover file views, custom/native engines, and
client identity with and without trusted proxy configuration.

This is the compatibility range, not a recommendation to deploy its oldest
version. Use a security-patched release in the chosen line. A combined upgrade
from Express 4 to 5 is optional; if you do it, follow the
[Express 5 migration guide](https://expressjs.com/en/guide/migrating-5/) for
Node.js requirements and application route or middleware changes.

## Usage
```typescript
import express from "express";
import { ExpressAdapter } from "@xtaskjs/express-http";
import { CreateApplication, view } from "@xtaskjs/core";

const expressApp = express();
const application = await CreateApplication({
  adapter: new ExpressAdapter(expressApp, {
    templateEngine: { views: { home: "home.html" } },
  }),
});

await application.listen({ port: 3000 });

// In a controller:
return view("home", { title: "Hello" });
```

By default, `ExpressAdapter` uses:

- `views/` as templates directory
- `public/` as static assets directory (`/app.css`, `/images/logo.png`, etc.)
- `.html` as the template extension for filesystem templates

## Custom Views/Public Paths

```typescript
import path from "path";

const adapter = new ExpressAdapter(expressApp, {
  templateEngine: {
    viewsPath: path.join(process.cwd(), "resources/views"),
    fileExtension: ".html",
    views: { home: "home.html" },
  },
  staticFiles: {
    publicPath: path.join(process.cwd(), "resources/public"),
    urlPrefix: "/",
  },
});
```

## Native Express Engines (pug, hbs, ejs)

```typescript
import path from "path";
import { engine as hbsEngine } from "express-handlebars";

const adapter = new ExpressAdapter(expressApp, {
  templateEngine: {
    viewsPath: path.join(process.cwd(), "views"),
    extension: "hbs",
    engine: hbsEngine(),
    viewEngine: "hbs",
  },
});
```

For applications that do not use built-in file views, you can also use the adapter shortcut in `@xtaskjs/core`:

```typescript
await CreateApplication({
  adapter: "express",
  adapterInstance: expressApp,
});
```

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
import { trustedHtml, view } from "@xtaskjs/express-http";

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

## Client identity behind a reverse proxy

When you construct `new ExpressAdapter(app)` directly, the adapter exposes
Core's `request.clientIdentity` contract. The socket peer is used by default.
To enable proxy-derived identity, set Express's [`trust proxy`
setting](https://expressjs.com/en/guide/behind-proxies.html) to the address
or subnet of proxies you operate, for example:

```ts
app.set("trust proxy", "192.0.2.10"); // Replace with the actual proxy address.
const adapter = new ExpressAdapter(app);
```

Restrict backend access to the trusted proxy and configure the public edge to
replace incoming `X-Forwarded-For`. Core validates and normalizes the
forwarding chain; absent or invalid metadata falls back to the socket.
The normalized identity is independent of Express's `request.ip`.
Avoid trusting all addresses or using a hop count unless every network path
has the expected topology.

When selecting `adapter: "express"` by name in `CreateApplication`, Core
continues to use its explicit `clientIdentity.trustProxy` option instead.
Upgrade `@xtaskjs/core` and this adapter together to versions that include the
shared identity resolver.

## Migrating an existing application

1. **Upgrade Core with the adapter.** Use a version of `@xtaskjs/core` that
   exports `resolveHttpClientIdentity`. For workspace or pre-release testing,
   install Core and the adapter from the same release build.
2. **Register file-based views.** If the application relied on a view name
   doubling as a filename, add an entry such as
   `templateEngine.views: { home: "home.html" }` in the adapter options.
   Keep the controller call `view("home", model)`.
   The [built-in view rules](#built-in-html-views) apply only to the fallback
   renderer; existing native engines and custom render callbacks keep their
   own identifiers and escaping rules.
3. **Review intentional markup.** Ordinary model values remain escaped.
   Move fixed markup into the template where possible. Use
   [the explicit fragment API](#migrating-intentional-html-fragments) only
   for application-owned or already-sanitized HTML.
4. **Review reverse-proxy configuration.** Standalone Express uses its own
   `trust proxy` setting and defaults to the socket peer. Applications that
   select Express by name through Core must configure `clientIdentity.trustProxy`
   in Core instead; see [client identity](#client-identity-behind-a-reverse-proxy).
   Direct deployments do not need a proxy setting.

Dependency and lockfile maintenance is tracked separately in
[workspace advisories #4](https://github.com/xtaskjs/xtask/issues/4).

## Resources
- Project site and documentation: [xtaskjs.io](https://xtaskjs.io)
- npm package: [@xtaskjs/express-http](https://www.npmjs.com/package/@xtaskjs/express-http)
- Source repository: [xtaskjs/xtaskjs](https://github.com/xtaskjs/xtaskjs)
