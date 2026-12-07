# Release and publishing guide

Use Node.js 22 and the pnpm version pinned in `package.json` (currently
`10.0.0`). On Windows, use WSL for commands that run the package build
scripts. Run the commands from the workspace root.

### Make shortcuts (WSL on Windows)

From the repository root, run `make` or `make help`. It lists every target and
what it does. Targets that contact GitHub require the
[GitHub CLI](https://cli.github.com/) and `gh auth login`.

```bash
make check                                      # Full local check; no publication
make test PACKAGE=@xtaskjs/fastify-http CONCURRENCY=1
make pack                                       # Local tarballs in dist/npm
make release-order
make release-notes FROM="$previous_commit" VERSION=2.0.0
```

Set `previous_commit` to the last published commit for the first grouped release;
`2.0.0` is an example, not a package version bump. Once a prior `release/v*` tag
is available locally, `make release-notes` can infer the baseline and overall
version. To override them, use `FROM` and `VERSION` (or `PREVIOUS_VERSION`).
Notes reflect **committed** package versions at `HEAD`. The output is written
to `release-notes.md` (override with `OUT`); a successful run replaces it.

- `make publish-plan` compares exact workspace versions with public npm without uploading anything.
- `make publish-check` runs the GitHub workflow with publishing turned off
  (frozen install, audit, build, and packing; no OIDC publish job).
- `make publish CONFIRM=<full-commit-SHA>` requests the **real npm batch** via
  the existing workflow and its audit gate. Copy the full SHA from
  `git rev-parse HEAD`. Only exact versions absent from npm are selected.
  Configure npm Trusted Publishing for the selected packages first. The command checks that local
  `HEAD` matches GitHub's `main`; keep `main` unchanged during dispatch and
  confirm the SHA and outcome in Actions. This does not bump versions.
- `make release CONFIRM=draft FROM="$previous_commit" VERSION=2.0.0` creates
  an **unpublished GitHub draft** with fresh grouped notes for the exact
  committed SHA. Use the same arguments as for the local preview. It does not
  publish to npm. Verify the npm versions before clicking **Publish release**
  on GitHub. The draft uses `release/v*`, not the npm trigger `v*`.

No target commits or pushes your local changes.

### 1. Configure npm Trusted Publishing once

In [npm package settings](https://docs.npmjs.com/trusted-publishers/), add
a **GitHub Actions** trusted publisher for **each existing package** in
the batch. Use these exact values:

| npm field | Value |
| --- | --- |
| Organization or user | `xtaskjs` |
| Repository | `xtask` |
| Workflow filename | `publish.yml` |
| Environment name | Leave blank |
| Allowed actions | Enable direct `npm publish` |

You need maintainer access and may be asked for 2FA when saving. Do not
enable dist-tag management just for this workflow. The trusted-publisher
setting is per npm package, not per GitHub repository.

The GitHub workflow publishes with OIDC, without `NPM_TOKEN`,
`NODE_AUTH_TOKEN`, or `npm whoami`. Local `npm login` cannot authenticate
GitHub Actions. If you have an old publishing token, retire it once you
have confirmed OIDC and checked that no other workflow still uses it.
The legacy local `publish:packages` helper still requires token-based
authentication; it is not used by GitHub Actions.

### 2. Prepare and verify the release

- Decide the version bump for each affected package using SemVer; do not
  treat breaking changes as patches. An existing npm name/version cannot
  be reused. The workflow skips exact versions already available on npm.
  Run `make publish-plan` to review the pending packages. The workflow uses
  stable versions of existing public packages. New packages need their
  initial registration separately.
- Check dependency order with `pnpm run release:order`. If every package
  really needs the same kind of bump, the helper can prepare it without
  publishing: `node ./scripts/release-packages.js version patch` (replace
  `patch` with the deliberate choice). For mixed bumps, prepare manifests
  and internal ranges explicitly. Check packed manifests: pnpm converts
  `workspace:` dependencies to npm version ranges when packing.
- If dependency ranges changed, first regenerate the lockfile with
  `pnpm install --lockfile-only` and review the diff. Then validate:

  ```bash
  pnpm install --frozen-lockfile
  pnpm run security:audit
  pnpm run lint
  pnpm run test
  pnpm run test:samples
  pnpm run build
  pack_dir="$(mktemp -d)"
  pnpm run pack:packages --pack-destination "$pack_dir"
  ```

  Packaging creates local tarballs and does not publish. Inspect them and
  test the relevant dependency closure in a clean consumer before release.
  In particular, smoke-test the framework website before adopting the
  release there; an npm release does not deploy `xtaskjs.io`.

The production audit uses the pinned pnpm version, covers the workspace
(including samples), and blocks publishing if it cannot run, emits invalid
data or reports unapproved high/critical findings. Per-package CI reports
are diagnostic, not a substitute for the gate. The release helper reruns
the audit before its legacy local publish path; the audit has a two-minute timeout.
GitHub builds and packs without OIDC permission. The separate publish job
requires that job to pass and publishes its exact tarballs with npm.

### Prepare versions only for changed packages

Use a reviewed commit (or release tag) as `FROM` and commit the source
changes before preparing versions. This first command only shows a plan:

```bash
make version-plan FROM="$previous_commit"
make version-plan FROM="$previous_commit" BUMP=patch MAJOR="fastify-http config validation" MINOR=core
make version-bump FROM="$previous_commit" BUMP=patch MAJOR="fastify-http config validation" MINOR=core
```

The version levels above are examples, not a release recommendation.
`PATCH`, `MINOR`, and `MAJOR` accept package names separated by spaces or
commas, with or without the `@xtaskjs/` scope. They override `BUMP`, which
is optional; without it, assign a level to every package requiring a bump.
Review changes in runtime compatibility before using a patch default.

The plan compares `FROM` with `HEAD` for package source, TypeScript build
configuration, and publish-relevant manifest changes. Version-only,
test-only, documentation-only and root-only changes do not cause bumps.
The script checks public npm versions; an unpublished version already
prepared locally is left alone. Applying edits only the selected
`package.json` version fields. It does not update dependency ranges,
bump unchanged dependents, commit, tag, or publish. Review dependent
packages separately when changing a public contract.

Use `make publish-plan` after reviewing the version edits to confirm which
exact versions the workflow will select. Commit the intended manifests
before running the GitHub workflow.

### 3. Publish through GitHub Actions

1. Commit and push the reviewed version changes to `main`, then wait for
   CI to pass for that commit.
2. Open **Actions > Publish Packages > Run workflow**, select `main` and
   leave **Publish to npm** unchecked for the first run. This verifies the
   audit, build, and packing. It does not publish or test the npm trust link.
3. When you are ready to release, run the workflow on that same reviewed
   revision with **Publish to npm** checked. It installs the frozen
   lockfile, audits again, builds and packs, then publishes in dependency
   order using OIDC.
   A push of a tag matching `v*` also requests a real release; do not use
   tags for verification.
4. Verify the exact version and intended dist-tag in npm, for example:

   ```bash
   npm view @xtaskjs/core dist-tags --registry=https://registry.npmjs.org/
   npm view "@xtaskjs/core@<released-version>" version --registry=https://registry.npmjs.org/
   ```

   Replace `<released-version>` with your release version. If publishing
   stops partway through, correct the cause and run `make publish-plan`;
   a fresh workflow run skips the versions that already reached npm.
   If none are pending, it completes without creating a publish job.

To test failures without publishing, run
`node --test scripts/security-audit.test.js` from the workspace root.
It uses simulated registry commands to verify that a failing audit stops
the helper before authentication or publication.

### Group several package versions into one GitHub release

The npm packages keep independent versions. Generate one Markdown release
from two Git snapshots once the package version changes are committed.
For the first grouped release, choose the commit that represents the previous
published set and an umbrella release version:

```bash
previous_commit="REPLACE_WITH_PREVIOUS_PUBLISHED_COMMIT"
node scripts/release-notes.js --from "$previous_commit" --to HEAD --release-version 2.0.0 > release-notes.md
```

Replace the placeholder and example version. For
later releases the tool can find the nearest previous `release/v*` tag
and increment its version by the largest package bump. For example, a
package major bump makes the umbrella release major. A new package alone
counts as a minor bump. Use `--release-version` for prereleases or
to choose the umbrella version yourself. With an explicit `--from`
that is not a release tag, supply `--previous-version` to infer the bump
instead. The tool reads Git history, not the working tree or npm.

```bash
node scripts/release-notes.js > release-notes.md
```

The report contains old and new npm versions, updated changelog sections
and commits by package, shared commits, and a review list of changed
packages without a version bump. Read the report before release, verify
the planned package versions in npm, and only announce versions that
were actually published.

To turn the notes into one GitHub release, use **Releases > Draft a new
release**, select the reviewed release commit and use an umbrella tag
such as `release/v2.0.0`. Paste the generated Markdown, save as a draft
and publish the GitHub release only after verifying the npm results.
Use `release/v*`, not `v*`: the latter triggers the existing npm
publishing workflow. The notes generator never creates tags, edits
versions, or publishes anything.

### Dependency audit exceptions

The source of truth is [`.github/security-audit-exceptions.json`](../../.github/security-audit-exceptions.json).
It starts empty. Before adding an exception, get a maintainer's approval
in a pull request or issue and record the `approval` reference and `reason`.
Each entry also requires the exact GHSA ID (`advisory`), npm `package`,
installed `version`, `severity` (`high` or `critical`), an accountable
`owner` (GitHub user or team), and an `expires` date in `YYYY-MM-DD` format.
The exception expires at **00:00 UTC on that date**. It does not cover other
versions, packages, severities or advisories. Invalid policy data or incomplete
high/critical details block the gate. Remove exceptions when the dependency is
fixed; do not extend one without a fresh review.

## Startup import concurrency

The core autoload scanner imports discovered files using a bounded async pool.

You can tune startup behavior with `XTASK_IMPORT_CONCURRENCY`:

- Small apps (up to ~30 files): `6-10`
- Medium apps (~30-120 files): `10-16`
- Large apps (120+ files): `16-24`

Default is `10` (and never higher than the amount of discovered files).

```bash
XTASK_IMPORT_CONCURRENCY=16 pnpm start
```

In constrained environments (CI/small containers), avoid very high values to prevent filesystem saturation.
