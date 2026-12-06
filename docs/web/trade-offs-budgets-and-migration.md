# Optional web package: decision, budgets and migration

**Decision for [#8](https://github.com/xtaskjs/xtask/issues/8): no-go for a
broader engine now.** Keep the optional CLI preview and one independently
loaded island. The [route and asset manifests](./route-and-asset-manifests.md)
remain a proposed boundary, not a released API. No new package, dependency
on `@xtaskjs/common`, template language or controller model is needed for
the prototype.

## What the pilot showed

The [CLI benchmark](https://github.com/xtaskjs/xtaskjs.io/blob/2fc3207/docs/cli-static-benchmark.md)
ran nine cold/warm pairs per variant. Cold mobile LCP medians were **720 ms**
for xTaskJS SSR, **724 ms** for the static pilot and **704 ms** for Astro.
The ranges overlap. Cold TTFB was about 151 ms for all three and each sent
8,152 B of initial JS, including Resource Timing header accounting. Warm
LCP was 244/300/272 ms respectively; warm TTFB was 0.7/150.9/151.1 ms. The SSR
document was fresh in the private browser cache for five minutes; the static
documents revalidated. The static variants retransferred zero JS; SSR's
median 300 B was revalidation overhead. Do not treat the warm comparison as
an isolated renderer comparison.

The [copy-command prototype](https://github.com/xtaskjs/xtaskjs.io/blob/d11067c/docs/cli-static-pilot.md#optional-copy-command-island-8)
is opt-in. The loader and component sources are each under 1 KiB
uncompressed. Chromium verified one component request only after opening the
panel, and usable manual copying without JavaScript or with the module blocked.
The benchmark above used the plain pilot, not the island variant.

## Trade-offs

| Choice | Benefit | Cost or boundary |
| --- | --- | --- |
| Keep the existing SSR route | Full request context and personalized navigation; no rebuild when content changes | Requires the app at request time, and personalized HTML must not enter shared caches |
| Prerender public HTML by locale | No session or database lookup when serving a page; deployable on a static host | A rebuild is required when content changes; HTML, assets, locale aliases and rollback need coordination |
| Enhance one island | Working HTML first; no page-wide hydration; only one component downloaded on demand | Small initial loader and a network round trip on first use; the manual fallback must remain useful |
| Extract a web engine now | Could make these primitives reusable across apps | Adds public API, tooling, host integration and upgrade obligations without a demonstrated performance win |
| Use Astro for a static-first site | Avoid maintaining a broad static-site toolchain ourselves | Assess content/migration cost and xTaskJS integration separately; this benchmark only compares equivalent delivery |

## Proposed performance budgets

Use the [recorded mobile profile](https://github.com/xtaskjs/xtaskjs.io/blob/2fc3207/docs/cli-static-benchmark.md#method-and-limits):
390 by 844, 4x CPU, 150 ms RTT, 1.6 Mbit/s down, 0.75 Mbit/s up. Use signed-out
visits, identical locale/content/fonts and serving setup, nine interleaved
cold/warm pairs per variant. Report medians and ranges. Keep the existing
cache policies as the real baseline; also run a separate comparison with
matching HTML cache policies to attribute renderer differences.

| Metric | Proposed review gate |
| --- | --- |
| Mobile LCP | Cold median <=800 ms and no more than +50 ms versus baseline. Warm median <=350 ms and no more than +50 ms versus the matched-cache baseline. |
| TTFB | Cold median <=180 ms and no more than +15 ms versus baseline. For warm visits compare like-for-like: <=15 ms for a fresh local cache hit or <=180 ms for revalidation, with <=15 ms regression in the same class. |
| Initial JavaScript | <=10 KiB transfer per page using the benchmark's Resource Timing accounting. Island loader <=1 KiB uncompressed; do not request the component module before interaction. |
| Lazy island | At most one extra JS request on first use, <=2 KiB uncompressed for that module, no additional request on reopening. No page-wide hydration or new browser dependency. |
| Correctness | Complete HTML and working links and native controls with JS blocked. No user/account data in build artifacts or shared cache. |

These are proposed lab guardrails, not Web Vitals targets, production SLAs or
already-enforced CI rules. The plain pilot met the absolute LCP/TTFB/JS budgets
in the recorded run. Matched-cache timings and full timing runs with the
island enabled remain follow-ups; do not claim those gates are passed yet.
Prefer reruns to declaring a regression on one noisy laptop sample.

## Migration example: existing CLI route to an opt-in preview

1. **Keep the existing route.** Leave `DocumentationController.cli`, its DI,
   session-aware navigation and private cache on `/documentation/cli` in the
   main app. Do not reuse the controller response (or its viewer) as build
   input.
2. **Build the public view.** The preview uses the existing
   `DocumentationService.getCliViewModel()` with an explicit locale and
   the existing Handlebars view. It runs without a request or session.
   Generate `en-US` and `es-ES` pages with fingerprinted assets.
3. **Opt in to one island.** From the root of `xtaskjs.io`, run:

   ```sh
   pnpm install --frozen-lockfile
   pnpm run docs:build-cli-pilot --island
   pnpm run docs:preview-cli-pilot --island
   ```

   Open `http://127.0.0.1:4173/documentation/cli` on the preview listener, or
   go directly to `/documentation/cli/es-ES/` on that listener. The
   negotiation redirect is private and uncacheable. The localized HTML
   revalidates, and only the hashed assets get one year of immutable caching.
   The first installation card renders its commands in HTML and loads the
   copy module only when its panel opens.
4. **Verify and roll back.** Check both languages, command/section links,
   keyboard and clipboard behavior, no-JS fallback, and response headers.
   Stop the preview or omit `--island` on both commands to use the original
   static pilot. To revert an eventual staging rollout, remove its exact-path
   mount and keep the existing SSR route; retain old fingerprinted assets for
   in-flight or previously served pages. Do not promote the preview to
   production by default.

## Minimum API if extraction is reconsidered

Keep separate entry points, not a new app model: a Node-only build function
that consumes explicit public route definitions and emits the two manifests
and static files; an optional server mount that consumes those artifacts and
only dispatches explicitly registered on-demand renderers; and per-component
browser entry modules that mount on existing HTML. Names and signatures are
not stable yet. Do not import Core from browser code or move controller,
locale or proxy policy into Common.

Reopen package extraction only with a **second distinct consumer**, demonstrated
reuse without changing existing routing or DI, and reproducible evidence of
a meaningful performance or maintenance benefit within the budgets above.
For a performance-led decision, look for a repeated improvement of at least
100 ms or 15% in the relevant mobile LCP, at equivalent cache policy. Until
then, keep the prototype isolated and defer a broader engine.
