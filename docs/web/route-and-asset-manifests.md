# Optional web package: route and asset manifests

**Status:** proposed contract, not implemented. Do not create or publish
`@xtaskjs/web` yet. See [the CLI pilot](https://github.com/xtaskjs/xtask/issues/7)
and [its measurements](https://github.com/xtaskjs/xtaskjs.io/blob/2fc3207/docs/cli-static-benchmark.md).
Cold mobile LCP medians were 720 ms (SSR), 724 ms (pilot) and 704 ms (Astro);
the ranges overlap. The static variants transferred zero JS on repeat visits,
but revalidating HTML made them slower on repeat in this experiment. Keep the
preview optional. A reusable package needs a second real consumer or other
evidence that it is worth maintaining.

See [trade-offs, budgets and migration](./trade-offs-budgets-and-migration.md) for the pilot decision and rollout gates.

## Build contract

- Only routes declared in the web build config are considered. For a declared
  route, the default is `static`. Static renderers receive the explicit locale
  and public build data, never a request, session or account. Existing xTaskJS
  controllers are not discovered or prerendered automatically.
- The builder expands supported locales into concrete, canonical public paths.
  The first version supports only exact paths (no route patterns): one
  locale and one output HTML file per static entry. Locale negotiation is
  separate from those URLs; a request-dependent locale redirect is private,
  `no-store`, and does not change the bytes served at a localized URL.
- Emit `routes.json` and `assets.json` together as deployment artifacts. They
  share an integer `schemaVersion` and a `buildId`. In v1, the build ID is a
  SHA-256 digest of the canonicalized, sorted manifests without the ID,
  including the full digests of the emitted HTML and assets. Rebuilding the
  same inputs yields the same files and ID. Never reuse an ID across different
  artifacts.
- The asset map is keyed by a stable logical ID. Each entry describes an
  output file, a root-relative public URL, a media type and a SHA-256 digest
  of the actual bytes. Serve only content-addressed asset URLs as
  `public, max-age=31536000, immutable`. Localized HTML starts with
  `public, max-age=0, must-revalidate`; a different TTL is a deployment decision.
- The manifests are consumed by the build and host, not fetched wholesale by
  the browser. Emit only the asset URLs each page needs. No controller source
  paths, session data or environment values belong in either manifest.
- Deploy the matching pair and their files together. Different schema or build
  IDs, duplicate canonical paths, undeclared asset references, file paths
  outside the output directory, or missing/mismatched static artifacts fail
  validation. Install the optional routes only after validation; do not
  fall back to request-time rendering when a static artifact is missing.

## v1 shape

The snippets below illustrate the schema. SHA-256 strings and the shared build
ID are placeholders; a real build uses `sha256:<64 lowercase hex digits>` for
digests and the ID, and the complete hex digest in each asset URL.

`routes.json`:

```json
{
  "schemaVersion": 1,
  "buildId": "sha256:<build>",
  "routes": [
    {
      "path": "/documentation/cli/es-ES/",
      "locale": "es-ES",
      "mode": "static",
      "file": "documentation/cli/es-ES/index.html",
      "digest": "sha256:<html>",
      "assets": ["cli.styles"]
    },
    {
      "path": "/preview/cli-account",
      "locale": "es-ES",
      "mode": "on-demand",
      "rendererId": "cli-account-preview",
      "assets": ["cli.styles"]
    }
  ]
}
```

`assets.json`:

```json
{
  "schemaVersion": 1,
  "buildId": "sha256:<build>",
  "assets": {
    "cli.styles": {
      "file": "assets/cli.<hash>.css",
      "url": "/assets/cli.<hash>.css",
      "mediaType": "text/css",
      "digest": "sha256:<hash>"
    }
  }
}
```

## Explicit opt-in for on-demand rendering

An entry must declare `mode: "on-demand"` and a `rendererId`. It emits no HTML
file, and the builder must not import or call its renderer. At runtime the
application must explicitly mount the optional handler and register the
matching ID in a server-side registry. A missing registration is a
configuration error, not permission to load another module or route.
The manifest does not install a server, add a catch-all or change routing
precedence by itself. Reject conflicts when mounting; leave unlisted routes,
including the current SSR baseline, with the original adapter and controllers.

An on-demand response defaults to `Cache-Control: private, no-store`. Keep that
policy for v1; public caching of request-dependent HTML is out of scope.
Application-level auth, guards, DI and locale handling stay in the application.
Only `GET` and `HEAD` are considered for this optional handler; mutations
remain on existing routes.

## Boundaries for the next checkpoint

The Node build owns manifest generation. The web host owns explicit runtime
registration. Browser code uses per-page asset URLs and never imports the
backend core. The first example should use one separately loaded island with
useful HTML when JS is disabled. No new template language, changes to
`@xtaskjs/common`, controller or DI model, or package creation are part of
this proposal.
