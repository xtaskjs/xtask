# Run from the repository root with GNU Make (WSL on Windows).
.DEFAULT_GOAL := help

export CONCURRENCY ?= 2
export PACKAGE ?=
export PACK_DIR ?= dist/npm
export BUMP ?=
export MAJOR ?=
export MINOR ?=
export PATCH ?=
export FROM ?=
export VERSION ?=
export PREVIOUS_VERSION ?=
export OUT ?= release-notes.md
export CONFIRM ?=

.PHONY: help install lint lint-fix test test-samples test-watch coverage test-tools build \
	audit check pack version-plan version-bump release-order release-notes publish-plan publish-check publish release release-draft

help: ## Show commands and their options (the default).
	@printf '\n%s\n\n' 'xTaskJS | Run from the workspace root with Node.js 22 and pinned pnpm.'
	@awk 'BEGIN {FS = ":.*## "} /^[a-z][a-z-]+:.*## / {printf "  %-17s %s\n", $$1, $$2}' Makefile
	@printf '\n%s\n' 'Examples:' \
		'  make test PACKAGE=@xtaskjs/fastify-http CONCURRENCY=1' \
		'  make release-notes FROM=<previous-commit> VERSION=2.0.0' \
		'  make release CONFIRM=draft FROM=<previous-commit> VERSION=2.0.0' \
		'  make publish CONFIRM=<full-commit-SHA>  # Real npm publication via CI'

install: ## Install dependencies using the frozen lockfile.
	@printf '%s\n' '==> Installing dependencies (frozen lockfile)'
	@pnpm install --frozen-lockfile

lint: ## Check package source without editing it.
	@printf '%s\n' '==> Running lint'
	@pnpm run lint

lint-fix: ## Apply ESLint fixes to package source.
	@printf '%s\n' '==> Applying ESLint fixes'
	@pnpm run lint:fix

test: ## Run workspace tests; optional PACKAGE and CONCURRENCY (default: 2).
	@printf '==> Running tests (package: %s, concurrency: %s)\n' "$${PACKAGE:-all}" "$$CONCURRENCY"
	@set -- "--concurrency=$$CONCURRENCY"; \
	if [ -n "$$PACKAGE" ]; then set -- "$$@" "--filter=$$PACKAGE"; fi; \
	pnpm run test "$$@"

test-samples: ## Run the sample application tests.
	@printf '%s\n' '==> Testing sample applications'
	@pnpm run test:samples

test-watch: ## Run package tests in watch mode.
	@printf '%s\n' '==> Watching package tests'
	@pnpm run test:watch

coverage: ## Run workspace tests with coverage.
	@printf '%s\n' '==> Running tests with coverage'
	@pnpm run test:coverage "--concurrency=$$CONCURRENCY"

test-tools: ## Test the audit gate and release helpers.
	@printf '%s\n' '==> Testing audit and release tools'
	@node --test scripts/security-audit.test.js scripts/release-notes.test.js scripts/version-changed-packages.test.js scripts/npm-release-selection.test.js

build: ## Build the workspace packages.
	@printf '%s\n' '==> Building workspace packages'
	@pnpm run build

audit: ## Run the same production dependency gate used by CI and publishing.
	@printf '%s\n' '==> Checking production dependencies'
	@pnpm run security:audit

check: ## Run frozen install, tooling tests, audit, lint, tests, samples and build.
	@$(MAKE) --no-print-directory install
	@$(MAKE) --no-print-directory test-tools
	@$(MAKE) --no-print-directory audit
	@$(MAKE) --no-print-directory lint
	@$(MAKE) --no-print-directory test PACKAGE=
	@$(MAKE) --no-print-directory test-samples
	@$(MAKE) --no-print-directory build
	@printf '%s\n' '==> Local checks passed'

pack: build ## Build and create local npm tarballs in PACK_DIR (default: dist/npm).
	@set -eu; mkdir -p -- "$$PACK_DIR"; dest=$$(cd -- "$$PACK_DIR" && pwd -P); \
	printf '==> Packing npm tarballs into %s (no upload)\n' "$$dest"; \
	pnpm run pack:packages --pack-destination "$$dest"

version-plan: ## Preview bumped versions for changed packages (FROM required).
	@node scripts/version-changed-packages.js

version-bump: ## Apply version bumps locally (FROM and explicit bump levels required).
	@node scripts/version-changed-packages.js --apply

release-order: ## Print the packages in dependency order.
	@printf '%s\n' '==> Listing package release order'
	@pnpm run release:order

# Both targets use the same generator and pin its snapshot to the commit in $$sha.
define generate_notes
set -- --to "$$sha"; \
if [ -n "$$FROM" ]; then set -- "$$@" --from "$$FROM"; fi; \
if [ -n "$$VERSION" ]; then set -- "$$@" --release-version "$$VERSION"; fi; \
if [ -n "$$PREVIOUS_VERSION" ]; then set -- "$$@" --previous-version "$$PREVIOUS_VERSION"; fi; \
node scripts/release-notes.js "$$@" > "$$tmp";
endef

define require_remote_main
command -v gh >/dev/null || { printf '%s\n' 'Install GitHub CLI and run gh auth login first.' >&2; exit 1; }; \
remote=$$(git ls-remote --exit-code https://github.com/xtaskjs/xtask.git refs/heads/main); \
remote_sha=$$(printf '%s\n' "$$remote" | cut -f1); \
[ "$$sha" = "$$remote_sha" ] || { printf 'HEAD (%s) does not match GitHub main (%s).\n' "$$sha" "$$remote_sha" >&2; exit 1; };
endef

release-notes: ## Write package versions and changes to OUT (default: release-notes.md).
	@set -eu; sha=$$(git rev-parse --verify HEAD); \
	printf '==> Generating release notes for %s\n' "$$sha"; \
	[ ! -d "$$OUT" ] || { printf 'OUT is a directory: %s\n' "$$OUT" >&2; exit 1; }; \
	tmp=$$(mktemp -- "$$OUT.XXXXXX"); trap 'rm -f -- "$$tmp"' EXIT; \
	$(generate_notes) \
	mv -f -- "$$tmp" "$$OUT"; \
	printf '==> Wrote %s (no upload)\n' "$$OUT"

publish-plan: ## Show exactly which workspace versions are missing on public npm.
	@node scripts/release-packages.js plan-release

publish-check: ## Dispatch the npm workflow with publish=false for current GitHub main.
	@set -eu; sha=$$(git rev-parse --verify HEAD); \
	$(require_remote_main) \
	printf '==> Dispatching npm verification for main (%s); no packages will publish\n' "$$sha"; \
	gh workflow run publish.yml --repo xtaskjs/xtask --ref main -f publish=false

publish: ## Dispatch publication of pending npm versions; CONFIRM must equal HEAD's full SHA.
	@set -eu; sha=$$(git rev-parse --verify HEAD); \
	[ "$$CONFIRM" = "$$sha" ] || { printf 'Blocked. To publish commit %s, pass CONFIRM=%s.\n' "$$sha" "$$sha" >&2; exit 1; }; \
	$(require_remote_main) \
	printf '==> Dispatching real npm publication for main (%s)\n' "$$sha"; \
	gh workflow run publish.yml --repo xtaskjs/xtask --ref main -f publish=true; \
	printf '%s\n' '==> Workflow requested. Check GitHub Actions for the final outcome.'

release: release-draft ## Alias for release-draft. Does not publish to GitHub or npm.

release-draft: ## Create a GitHub draft release/v* with grouped notes; requires CONFIRM=draft.
	@set -eu; \
	[ "$$CONFIRM" = draft ] || { printf '%s\n' 'Blocked. Preview with make release-notes, then pass CONFIRM=draft.' >&2; exit 1; }; \
	sha=$$(git rev-parse --verify HEAD); \
	tmp=$$(mktemp); trap 'rm -f -- "$$tmp"' EXIT; \
	$(generate_notes) \
	title=$$(sed -n '1s/^# xTaskJS //p' "$$tmp"); \
	test -n "$$title"; \
	tag="release/v$$title"; \
	git check-ref-format "refs/tags/$$tag"; \
	$(require_remote_main) \
	existing=$$(git ls-remote https://github.com/xtaskjs/xtask.git "refs/tags/$$tag"); \
	[ -z "$$existing" ] || { printf 'Tag already exists on GitHub: %s\n' "$$tag" >&2; exit 1; }; \
	printf '==> Creating draft %s for %s (no publication)\n' "$$tag" "$$sha"; \
	set --; case "$${title%%+*}" in *-*) set -- --prerelease;; esac; \
	gh release create "$$tag" --repo xtaskjs/xtask --target "$$sha" --draft \
		--title "xTaskJS $$title" --notes-file "$$tmp" "$$@"
