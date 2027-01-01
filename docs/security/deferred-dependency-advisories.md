# Deferred dependency advisories (issue #4)

Baseline: `8ea5b8c`, reviewed on 2026-12-05 with Node 22 and `pnpm@10.0.0`
after a frozen-lockfile install. See [issue #4](https://github.com/xtaskjs/xtask/issues/4).
This register is for follow-up, not a list of approved release exceptions.
No advisory was suppressed and the [release gate in issue #2](https://github.com/xtaskjs/xtask/issues/2) is unchanged.

- `pnpm audit --prod --json`: 0 critical, 0 high, 20 moderate in registry
  metadata; 18 detailed advisory records.
- `pnpm audit --json`: 0 critical, 0 high, 24 moderate and 1 low in registry
  metadata; 23 detailed records, including two records for one advisory that
  covers both Vitest and its mocker. The metadata totals are not the number
  of rows in this register.
- Scope below is based on the resolved dependency paths. A sample dependency
  can appear in the workspace production audit without being bundled into an
  npm package. An optional or consumer-supplied peer is not automatically
  tooling or risk-free.

## Runtime integrations

The proposed owner for each item below is **repository maintainer (@JavierRodriguez78)**.
Review runtime items first. The fixed versions are candidates from advisory data unless a row below records a
verified resolution.

| Dependency and affected resolution | Scope and advisories | Why deferred / next check | Review by |
| --- | --- | --- | --- |
| `protobufjs@7.6.1` | Optional WhatsApp integration: `@xtaskjs/bots` and samples 26–27 via Baileys and libsignal. [GHSA-f38q-mgvj-vph7](https://github.com/advisories/GHSA-f38q-mgvj-vph7), [GHSA-j3f2-48v5-ccww](https://github.com/advisories/GHSA-j3f2-48v5-ccww). | The workspace lockfile resolves `7.6.6` through both Baileys `6.7.24` and libsignal `6.0.1`, within their existing ranges; no override or adapter API migration is required. A fresh pnpm 10 consumer of the packed bots package and Baileys `6.7.24` resolved `7.6.6`, passed serialization and adapter checks without a live WhatsApp connection, and had no production audit findings. The optional Baileys peer and existing external consumer lockfiles are unchanged: consumers must refresh and audit their own resolutions. Confirm [Dependabot alerts 2 and 3](https://github.com/xtaskjs/xtask/security/dependabot) close after the default-branch dependency graph refreshes. | 2026-12-12 |
| `music-metadata@11.12.3` | Optional WhatsApp media path: `@xtaskjs/bots` and samples 26–27 via Baileys. [GHSA-f94x-6692-553q](https://github.com/advisories/GHSA-f94x-6692-553q), [GHSA-5gfj-9q3v-qfp3](https://github.com/advisories/GHSA-5gfj-9q3v-qfp3), [GHSA-8j4c-6x6g-rq3j](https://github.com/advisories/GHSA-8j4c-6x6g-rq3j), [GHSA-53v6-4h7p-p4gj](https://github.com/advisories/GHSA-53v6-4h7p-p4gj), [GHSA-jjpr-9cvf-cq55](https://github.com/advisories/GHSA-jjpr-9cvf-cq55). | Resolved in the workspace lockfile as `11.16.1` through Baileys `6.7.24`, with a Baileys-scoped override requiring `^11.16.0`. The `@xtaskjs/bots` optional peer floor is now `^6.7.24`; this is a patch-line minimum change and does not require the Baileys v7 migration or adapter API changes. Dependabot closure awaits GitHub dependency-graph refresh. | 2026-12-12 |
| `qs@6.15.2` | Optional Slack integration in `@xtaskjs/bots` and samples 26–27 via Slack Bolt → nested Express. These records do not flag the `6.17.1` paths also present in the lockfile. [GHSA-x5fp-wj9c-mxmx](https://github.com/advisories/GHSA-x5fp-wj9c-mxmx), [GHSA-4mjr-xmp4-gh2g](https://github.com/advisories/GHSA-4mjr-xmp4-gh2g), [GHSA-6pq8-jhm2-2vcw](https://github.com/advisories/GHSA-6pq8-jhm2-2vcw). | Verify `6.16.1+` on the Slack Bolt path; prefer a supported parent update and check Slack request parsing before considering any narrower override. | 2026-12-12 |
| `@hono/node-server@1.19.14` | `@xtaskjs/mcp` and samples 28–29 via the MCP SDK. [GHSA-frvp-7c67-39w9](https://github.com/advisories/GHSA-frvp-7c67-39w9), [GHSA-rmxm-3fg6-px4f](https://github.com/advisories/GHSA-rmxm-3fg6-px4f), [GHSA-jpvv-r467-5p4w](https://github.com/advisories/GHSA-jpvv-r467-5p4w). | Workspace lockfile resolves `2.1.11` through SDK `1.32.2`, whose published range supports 2.x; HTTP bearer/OAuth and stdio were exercised. Node-server 2.x requires Node 20+. This lockfile update does not constrain external consumers of the optional SDK peer: they must refresh and audit their own lockfiles. The maintainer [backported](https://github.com/honojs/node-server/releases/tag/v1.19.19) the double-decode fix to 1.19.19, but current audit metadata still flags that branch. Dependabot closure must be verified after GitHub refreshes the default-branch dependency graph. | 2026-12-12 |

## Samples, consumer peers and tooling

The proposed owner for each item below is **repository maintainer (@JavierRodriguez78)**.

| Dependency and affected resolution | Scope and advisories | Why deferred / next check | Review by |
| --- | --- | --- | --- |
| `typeorm@0.3.30` | Runtime in samples 04, 19–22; dev/test resolution and explicit consumer peer of `@xtaskjs/typeorm`, `@xtaskjs/cqrs`, and `@xtaskjs/event-source`. [GHSA-2rp8-mm9q-fp49](https://github.com/advisories/GHSA-2rp8-mm9q-fp49). | Consumer peer floor raised to `^0.3.31 \|\| ^1.1.0` in `@xtaskjs/typeorm`, `@xtaskjs/cqrs` and `@xtaskjs/event-source` ([issue #64](https://github.com/xtaskjs/xtask/issues/64)), excluding every affected release (`<0.3.31` and `1.0.x`). The workspace lockfile and samples resolve `1.1.4`; the `typeorm-compat` CI job runs the three packages' type-check and SQL.js tests against `0.3.x`. Still pending: PostgreSQL verification on `0.3.31` (sample 20). | 2027-01-15 |
| `glob@10.5.0` | Same TypeORM sample and dev/test paths. [GHSA-3g3m-2fjr-6pw4](https://github.com/advisories/GHSA-3g3m-2fjr-6pw4), [GHSA-c6wh-w8c3-cv3g](https://github.com/advisories/GHSA-c6wh-w8c3-cv3g). | The listed floors are `13.0.7+` and `14.0.6+`. Use a compatible TypeORM release if available; check file and migration discovery before introducing a major override. | 2026-12-19 |
| `minimatch@9.0.9`, `10.2.5` | TypeORM/glob sample paths, ts-morph tooling declared as sample dependencies (01, 11–13, 16–18, 21–22), and workspace dev tooling such as ESLint and nodemon. [GHSA-g3hv-75wg-m249](https://github.com/advisories/GHSA-g3hv-75wg-m249), [GHSA-c859-jr93-m5j4](https://github.com/advisories/GHSA-c859-jr93-m5j4). | The higher listed floor is `11.0.8+`. Update the parent chains separately rather than force one major across all consumers; rerun lint, sample startup and TypeORM discovery. | 2026-12-19 |
| `valibot@1.4.1` | Only in the full workspace audit via the dev/test resolution in `@xtaskjs/validation`. Valibot is also an optional runtime peer for applications that choose it. [GHSA-5qjj-4xww-7phc](https://github.com/advisories/GHSA-5qjj-4xww-7phc). | Try `1.4.2+`, rerun the adapter tests, and decide whether the published optional peer floor should change. Do not treat absence from `--prod` as evidence that external consumers are unaffected. | 2026-12-12 |
| `vitest@4.1.7`, `@vitest/mocker@4.1.7` | Shared test/coverage tooling, not present in the production audit. [GHSA-82fw-gwwq-j7x9](https://github.com/advisories/GHSA-82fw-gwwq-j7x9) covers both packages; [GHSA-qxg6-89mg-rqv8](https://github.com/advisories/GHSA-qxg6-89mg-rqv8) also affects the mocker. | Test a coordinated `4.1.12+` line for Vitest, the matching mocker and coverage packages. Run the full suite and check mock/coverage behavior before changing the shared lock. | 2026-12-19 |
| `esbuild@0.28.0` | Low severity, via Vite/Vitest and coverage during development; not present in the production audit. [GHSA-g7r4-m6w7-qqqr](https://github.com/advisories/GHSA-g7r4-m6w7-qqqr). | Verify `0.28.1+` with the Vite version in the lockfile, then run representative build and test jobs without pulling unrelated tool upgrades into the runtime fix. | 2026-12-19 |

Review sooner if severity increases, the reachable scope changes, or a release
includes one of these integrations. At review, rerun both audits with the pinned
manager and frozen lockfile, validate the affected packages and sample paths,
and audit a fresh external consumer for changes that affect runtime peers.
