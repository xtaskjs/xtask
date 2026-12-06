# @xtaskjs/express-http

Express adapter package for xtaskjs HTTP applications.

This package is part of the xtaskjs project, hosted at [xtaskjs.io](https://xtaskjs.io).

## Installation
```bash
npm install @xtaskjs/express-http
```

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

## Resources
- Project site and documentation: [xtaskjs.io](https://xtaskjs.io)
- npm package: [@xtaskjs/express-http](https://www.npmjs.com/package/@xtaskjs/express-http)
- Source repository: [xtaskjs/xtaskjs](https://github.com/xtaskjs/xtaskjs)
