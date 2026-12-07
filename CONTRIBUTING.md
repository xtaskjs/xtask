# Contributing to xTaskJS

Thank you for helping make xTaskJS better. xTaskJS is an open source project, and every contribution counts, whether you report a bug, fix a typo, review a pull request, or write a new feature.

This guide explains how to take part:

- [Code of conduct](#code-of-conduct)
- [Ways to contribute](#ways-to-contribute)
- [Got a question or a problem?](#got-a-question-or-a-problem)
- [Reporting a security issue](#reporting-a-security-issue)
- [Reporting a bug](#reporting-a-bug)
- [Requesting a feature](#requesting-a-feature)
- [Development setup](#development-setup)
- [Repository layout](#repository-layout)
- [Submitting a pull request](#submitting-a-pull-request)
- [Coding rules](#coding-rules)
- [Commit message guidelines](#commit-message-guidelines)
- [Backward compatibility](#backward-compatibility)
- [Reviewing pull requests](#reviewing-pull-requests)
- [License](#license)

## Code of conduct

xTaskJS has adopted the [Contributor Covenant](https://www.contributor-covenant.org/) as its code of conduct. Everyone who takes part in the project is expected to follow it. Read the [full text](CODE_OF_CONDUCT.md) to learn which behavior is expected, which is not tolerated, and how to report it.

## Ways to contribute

You don't have to write code to help:

- **Report bugs** that you find, with a minimal reproduction.
- **Suggest features** or improvements to existing APIs.
- **Improve the documentation**: package READMEs, the [samples](samples/README.md), and the guides in [`docs/`](docs).
- **Add or improve a sample application** that shows how to use a package.
- **Review pull requests** and test them in your own projects.
- **Answer questions** from other users in the [issue tracker](https://github.com/xtaskjs/xtask/issues).
- **Submit patches** that fix bugs or implement accepted features.

## Got a question or a problem?

Read the [documentation](https://xtaskjs.io/documentation) and the [examples](samples/README.md) first; many questions are answered there. If you are still stuck, search the [existing issues](https://github.com/xtaskjs/xtask/issues?q=is%3Aissue) before you open a new one. Someone may already have asked, or there may be a workaround.

When you open an issue to ask a question, include the package names and versions, your Node.js version, and the code you are trying to run.

## Reporting a security issue

**Do not report security vulnerabilities in public issues, pull requests, or discussions.**

Report them privately through the [repository security page](https://github.com/xtaskjs/xtask/security) using GitHub's private vulnerability reporting. See [SECURITY.md](SECURITY.md) for supported versions. Maintainers will confirm the report, work on a fix, and coordinate disclosure with you before any details become public.

## Reporting a bug

If you find a bug in the source code, you can help by [opening an issue](https://github.com/xtaskjs/xtask/issues/new). Even better, you can [submit a pull request](#submitting-a-pull-request) with a fix.

Before you open an issue:

1. Make sure you are using the latest published version of the affected `@xtaskjs/*` packages. The bug may already be fixed.
2. Search the [issue tracker](https://github.com/xtaskjs/xtask/issues?q=is%3Aissue) for a report of the same problem. If you find one, add any new information to it instead of opening a duplicate.

A good bug report contains:

- **A clear title** that describes the problem.
- **The affected packages and versions**, as listed by `pnpm list "@xtaskjs/*"`.
- **Your environment**: Node.js version, operating system, and HTTP adapter (Node HTTP, Express, or Fastify).
- **A minimal reproduction**: the smallest amount of code that shows the problem. A small public repository, or a change to one of the [samples](samples/README.md), is ideal. We cannot fix a bug that we cannot reproduce, so issues without enough information to reproduce them may be closed.
- **Expected and actual behavior**, including the full error message and stack trace.

## Requesting a feature

Open an [issue](https://github.com/xtaskjs/xtask/issues/new) that describes the feature, the problem it solves, and how you would use it. Examples of the API you would like to write help a lot.

Consider the size of the change:

- **Major features**: open an issue first and outline your proposal so it can be discussed. This avoids duplicated work and helps the change fit the project's design before you invest time in it. New packages and changes to the core runtime (dependency injection, lifecycle, routing, or the HTTP adapter contract) always fall in this group.
- **Small features**: you can open a pull request directly, with a description of the change.

## Development setup

You need:

- [Node.js 22](https://nodejs.org/)
- [pnpm](https://pnpm.io/) at the version pinned in [`package.json`](package.json) (currently `10.0.0`). With Corepack, run `corepack enable`.
- [Git](https://git-scm.com/)
- GNU Make, for the shortcuts below (optional).

On Windows, run every command in [WSL](https://learn.microsoft.com/windows/wsl/); the package build scripts expect a POSIX shell.

Fork the repository on GitHub, then clone your fork and install the dependencies:

```bash
git clone https://github.com/<your-username>/xtask.git
cd xtask
git remote add upstream https://github.com/xtaskjs/xtask.git
pnpm install --frozen-lockfile
```

Installing also sets up a Git `pre-commit` hook (Husky and lint-staged) that runs ESLint with `--fix` on the staged package sources.

### Common commands

Run them from the repository root. `make help` lists every target.

| Task | Make | pnpm |
| --- | --- | --- |
| Build all packages | `make build` | `pnpm run build` |
| Lint the package sources | `make lint` | `pnpm run lint` |
| Fix lint errors | `make lint-fix` | `pnpm run lint:fix` |
| Run all tests | `make test` | `pnpm run test` |
| Test one package | `make test PACKAGE=@xtaskjs/core` | `pnpm run test --filter=@xtaskjs/core` |
| Watch package tests | `make test-watch` | `pnpm run test:watch` |
| Test the samples | `make test-samples` | `pnpm run test:samples` |
| Tests with coverage | `make coverage` | `pnpm run test:coverage` |
| Production dependency audit | `make audit` | `pnpm run security:audit` |
| **Everything CI runs** | `make check` | |

`make check` runs the same steps as the CI `verify` job: frozen install, tooling tests, dependency audit, lint, package tests, sample tests, and build. Run it before you open a pull request.

Some samples and integration tests need external services such as PostgreSQL, Redis, or RabbitMQ. Their READMEs explain how to start them.

## Repository layout

This is a pnpm workspace built with [Turborepo](https://turbo.build/):

```text
packages/<name>/        # Published @xtaskjs/<name> packages
  src/                  # Source code
  test/                 # Vitest tests (*.test.ts)
  README.md             # Package documentation
  CHANGELOG.md          # Package changelog
samples/                # Runnable sample applications, numbered by topic
scripts/                # Workspace scripts: tests, audit, release
docs/                   # Guides for maintainers, security, and design notes
```

## Submitting a pull request

1. Search the [open and closed pull requests](https://github.com/xtaskjs/xtask/pulls?q=is%3Apr) for one that matches your change, so you don't duplicate work.
2. For anything bigger than a small fix, make sure an issue describes the bug or feature, and that the design has been discussed.
3. Sync your fork and create a branch from `main`:

   ```bash
   git fetch upstream
   git switch -c fix/throttler-proxy-ip upstream/main
   ```

   Use a short descriptive name with a type prefix, such as `fix/…`, `feat/…`, or `docs/…`.
4. Make your changes, **including tests** that cover them. A bug fix should include a test that fails without the fix.
5. Update the documentation that your change affects: the package `README.md`, and a sample if the public usage changes.
6. Follow the [coding rules](#coding-rules), and run the full check:

   ```bash
   make check
   ```

7. Commit your changes with a message that follows the [commit message guidelines](#commit-message-guidelines).
8. Push your branch and open a pull request against `xtaskjs/xtask:main`. In the description, explain **what** changed and **why**, link the related issue (`Fixes #123`), and point out anything reviewers should look at closely.

### After you open the pull request

CI runs the same checks as `make check`; the pull request can only be merged when they pass. Reviewers may ask for changes. To update the pull request:

1. Make the changes in your branch.
2. Run `make check` again.
3. Push. If the branch needs to catch up with `main`, rebase it and force-push:

   ```bash
   git fetch upstream
   git rebase upstream/main
   git push --force-with-lease
   ```

Keep each pull request focused on one change. Unrelated refactoring or formatting makes a pull request harder to review; send it separately.

Don't change package versions or `CHANGELOG.md` files in your pull request. Maintainers do that when they release; see the [release guide](docs/maintainers/releasing.md).

## Coding rules

To keep the code base consistent:

- Write all source code in **TypeScript** and keep it type-safe. Avoid `any` unless there is no reasonable alternative.
- **Lint passes**: `pnpm run lint` must report no errors. The ESLint configuration is in [`eslint.config.mjs`](eslint.config.mjs). Use `import type` for type-only imports.
- **Formatting** follows [`.editorconfig`](.editorconfig) and [`.prettierrc`](.prettierrc): 2-space indentation, single quotes, LF line endings, and a 120-character line limit.
- **Test what you change.** Tests use [Vitest](https://vitest.dev/) and live in each package's `test/` folder as `*.test.ts` files. Don't lower the coverage of the package you touch.
- **Document public APIs.** Every public decorator, class, option, and function needs an entry or example in the package README.
- **Keep packages independent.** Shared behavior belongs in `@xtaskjs/core` or `@xtaskjs/common`. Code specific to Express or Fastify stays in its adapter package. Don't add a dependency between packages unless it is needed.
- **Be careful with dependencies.** Every new runtime dependency must be justified, and it must pass the production dependency audit (`make audit`).
- **Keep it portable.** Code must run on Node.js 22 and must not assume a particular operating system.

## Commit message guidelines

xTaskJS uses [Conventional Commits](https://www.conventionalcommits.org/). The format gives the project a readable history and is used to generate the changelogs and release notes.

```text
<type>(<scope>): <subject>

<body>

<footer>
```

The header is required; the scope, body, and footer are optional. Keep each line under 100 characters.

```text
fix(throttler): use trusted client identity for default rate limits
feat(core): normalize HTTP client identity across adapters
docs(express-http): document supported Express versions and migration
```

### Type

| Type | Use it for |
| --- | --- |
| `feat` | A new feature |
| `fix` | A bug fix |
| `docs` | Documentation only |
| `test` | Adding or correcting tests |
| `refactor` | A code change that neither fixes a bug nor adds a feature |
| `perf` | A change that improves performance |
| `build` | The build system or external dependencies |
| `ci` | CI configuration and workflows |
| `chore` | Other maintenance that doesn't change source or tests |

### Scope

The scope is the name of the affected package without the `@xtaskjs/` prefix, such as `core`, `common`, `express-http`, `fastify-http`, `security`, or `throttler`. For changes outside the packages, use `samples`, `release`, or `deps`, or leave the scope out when the change affects the whole repository.

### Subject

- Use the imperative, present tense: "add", not "added" or "adds".
- Don't capitalize the first letter.
- Don't end with a period.

### Body

Explain the motivation for the change and how it differs from the previous behavior. Use the imperative, present tense, as in the subject.

### Footer

Reference the issues the commit closes (`Closes #123`). Describe **breaking changes** in a paragraph that starts with `BREAKING CHANGE:`, followed by what changed and how to migrate.

## Backward compatibility

Applications depend on xTaskJS, so upgrades must stay predictable:

- Don't break public APIs in a minor or patch release. Public APIs are everything that a package exports and documents: decorators, classes, functions, options, and their behavior.
- When an API needs to change, keep the old form working, mark it as deprecated (with a `@deprecated` JSDoc tag that names the replacement), and document the migration. The old form can be removed in the next major version.
- If a breaking change cannot be avoided, say so in the pull request and use a `BREAKING CHANGE:` footer in the commit.

## Reviewing pull requests

Reviews are a valuable contribution, and anyone can review. When you review a pull request:

- Check out the branch, run `make check`, and try the change in a sample or your own app.
- Check that the change has tests and documentation, and that it doesn't break public APIs.
- Be specific and kind. Explain why you suggest a change, and say what is good, too.

Maintainers make the final decision to merge.

## License

By contributing to xTaskJS, you agree that your contributions are licensed under the project's [MIT License](LICENSE).
