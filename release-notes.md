# xTaskJS 1.0.0

Compare: 8f1724e1e44f...cf2ed29037b3

| Package | Previous version | New version |
| --- | --- | --- |
| @xtaskjs/config | 1.0.5 | 2.0.0 |
| @xtaskjs/core | 1.0.49 | 1.1.0 |
| @xtaskjs/express-http | 1.0.46 | 2.0.0 |
| @xtaskjs/fastify-http | 1.0.48 | 2.0.0 |
| @xtaskjs/mailer | 1.0.33 | 2.0.0 |
| @xtaskjs/mcp | 1.0.2 | 1.0.3 |
| @xtaskjs/socket-io | 1.0.24 | 1.0.25 |
| @xtaskjs/throttler | 1.0.23 | 2.0.0 |
| @xtaskjs/validation | 1.0.7 | 2.0.0 |

## @xtaskjs/config 2.0.0

### Commits

- ci(release): migrate npm publishing to OIDC (2e1e075)
- fix(ci): gate CI and publishing on production dependency audits (7236aaa)
- fix: remediate high and critical production dependency advisories (5e9376b)

## @xtaskjs/core 1.1.0

### Commits

- ci(release): migrate npm publishing to OIDC (2e1e075)
- docs(core): document and verify the HTTP client identity contract (5e0e9dc)
- fix(throttler): use trusted client identity for default rate limits (2019bb7)
- feat(core): normalize HTTP client identity across adapters (8024857)

## @xtaskjs/express-http 2.0.0

### Commits

- ci(release): migrate npm publishing to OIDC (2e1e075)
- docs(express-http): document supported Express versions and migration (bcfe587)
- feat(express-http): use Core client identity with Express proxy trust (1696e50)
- test(http-adapters): cover view rendering compatibility (3f4fd64)
- feat(http-adapters): require explicit opt-in for trusted HTML fragments (7828c53)
- fix(http-adapters): escape fallback views and require registered identifiers (aca65d8)
- fix(ci): gate CI and publishing on production dependency audits (7236aaa)
- fix: remediate high and critical production dependency advisories (5e9376b)

## @xtaskjs/fastify-http 2.0.0

### Commits

- ci(release): migrate npm publishing to OIDC (2e1e075)
- test(http-adapters): cover view rendering compatibility (3f4fd64)
- feat(http-adapters): require explicit opt-in for trusted HTML fragments (7828c53)
- fix(http-adapters): escape fallback views and require registered identifiers (aca65d8)
- docs(fastify-http): explain static asset migration and caching (8ea5b8c)
- fix(fastify-http): enforce static asset root and symlink policy (120dc98)
- fix(fastify-http): require explicit static asset configuration (b05ffb2)
- fix(ci): gate CI and publishing on production dependency audits (7236aaa)
- fix: remediate high and critical production dependency advisories (5e9376b)

## @xtaskjs/mailer 2.0.0

### Changelog

### Security

- Raise the minimum Handlebars version to `4.7.10` (`^4.7.10`), keeping Mailer on the patched Handlebars 4 line.
- Upgrade the direct Nodemailer dependency from 8 to 10 (`^10.0.6`).

### Compatibility

- Mailer declares Node.js `>=20.0.0`. Upgrade older Node.js deployments before updating Mailer.
- No changes are required for existing inline, Handlebars, or EJS templates. CommonJS, ESM, and TypeScript entry points were verified from a clean installation of the packed package on Node.js 22.
- If your application uses Nodemailer directly or provides a custom transport factory, review it against Nodemailer 10 and retest delivery before upgrading.

Dependency upgrades outside Mailer are tracked in [issue #4](https://github.com/xtaskjs/xtask/issues/4).

### Commits

- ci(release): migrate npm publishing to OIDC (2e1e075)
- docs(mailer): document dependency upgrades and compatibility (37dfc8c)
- fix(ci): gate CI and publishing on production dependency audits (7236aaa)
- fix: remediate high and critical production dependency advisories (5e9376b)

## @xtaskjs/mcp 1.0.3

### Commits

- ci(release): migrate npm publishing to OIDC (2e1e075)
- fix(ci): gate CI and publishing on production dependency audits (7236aaa)
- fix: remediate high and critical production dependency advisories (5e9376b)

## @xtaskjs/socket-io 1.0.25

### Commits

- ci(release): migrate npm publishing to OIDC (2e1e075)
- fix(ci): gate CI and publishing on production dependency audits (7236aaa)
- fix: remediate high and critical production dependency advisories (5e9376b)

## @xtaskjs/throttler 2.0.0

### Commits

- ci(release): migrate npm publishing to OIDC (2e1e075)
- test(throttler): verify rate limits in direct and proxied deployments (d7f3e98)
- test(throttler): verify custom keys across memory and Redis stores (22df9a3)
- fix(throttler): use trusted client identity for default rate limits (2019bb7)

## @xtaskjs/validation 2.0.0

### Commits

- ci(release): migrate npm publishing to OIDC (2e1e075)
- fix(ci): gate CI and publishing on production dependency audits (7236aaa)
- fix: remediate high and critical production dependency advisories (5e9376b)

## Shared repository changes

- fix(release): publish only versions not already on npm (cf2ed29)
- ci(release): migrate npm publishing to OIDC (2e1e075)
- feat(release): add Makefile and grouped xTaskJS release notes (dab29c5)
- docs(web): record pilot trade-offs, budgets, and migration (388c9d8)
- docs(web): define route and asset manifest contracts (122454a)
- feat(express-http): use Core client identity with Express proxy trust (1696e50)
- fix(http-adapters): escape fallback views and require registered identifiers (aca65d8)
- docs(security): record deferred dependency advisories for issue #4 (3dc1053)
- fix(fastify-http): enforce static asset root and symlink policy (120dc98)
- fix(fastify-http): require explicit static asset configuration (b05ffb2)
- fix(release): require a passing audit before publishing (20d7d56)
- fix(ci): separate audit reporting from release gating (527b2d3)
- fix(release): enforce the shared production dependency audit (bf0ba63)
- fix(deps): remediate high development dependency advisories (ee2f665)
- fix(ci): gate CI and publishing on production dependency audits (7236aaa)
- fix: remediate high and critical production dependency advisories (5e9376b)

## Release review

- Changed without a version bump (not included): @xtaskjs/bots.
