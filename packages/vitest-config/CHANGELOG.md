# @charcuterie/vitest-config

## 2.2.0

### Minor Changes

- 45b86b7: `createViewportInstances()` takes an optional `screenshotsDirectory`, and `createVitestConfig()` takes it as a second argument: `createVitestConfig(overrides, { screenshotsDirectory })`. It must be an absolute path, and a relative one throws. Each browser window then saves its failure screenshots in its own `<screenshotsDirectory>/<instance name>/`. Through the factory, the option also reaches an `instances` list the app passes itself, and an instance that already names a `screenshotDirectory` keeps it. On Vitest 4, the four windows otherwise share one failure-screenshot path. A test that fails in several windows then keeps only the last picture, and the run can hang forever while Vitest copies that file into `.vitest-attachments/` (libuv/libuv#5429). Test files must sit under the project's `root`, because a file outside it climbs out of its window's folder. Do not combine the option with `toMatchScreenshot` reference images on Vitest 4, which joins the absolute path onto the root. Without the option, nothing changes.

## 2.1.0

### Minor Changes

- 00cf383: `charcuterie-check-optimize-deps` reads a cache in another layout, such as the one Storybook's `storybookTest()` owns, with `--metadata-file <path>`. A list module can export `pluginOptimizeDepsInclude`, the entries a plugin adds to the same `include`, and they count as declared, so the comparison stays exact. `checkOptimizeDepsParity` takes the same as `metadataFile` and `pluginInclude`.

## 2.0.0

### Major Changes

- f9aedc2: Every browser test now runs in four named windows: `narrow` (384x824, a Galaxy S23 Ultra),
  `tall` (1080x1920, a portrait monitor), `wide` (1920x1080) and `ultrawide` (3440x1440).

  **`@charcuterie/vitest-config` — breaking.** `createVitestConfig()` builds one Chromium
  instance per window, named `<project>-<window>` (`ui-dom-narrow`, or `chromium-narrow`
  when the project has no `test.name`), instead of a single unnamed one at Vitest's 414x896
  default, so a browser suite runs four times. The project's name leads because Vitest wants
  every instance name unique across the whole run, and a root config that lists several
  browser projects would otherwise define `chromium-narrow` once per project and refuse to
  start. A test reads its window with `inject("viewport")`; `vitest --project '*-narrow'`
  runs one window. New exports: `viewports`, `viewportNames`,
  `createViewportInstances({ names?, project? })`, `createCiTimeouts()` (the factory's 30s CI
  budget, for a hand-rolled config that cannot adopt the whole factory — four windows is four
  times the runner's load), and the
  `@charcuterie/vitest-config/viewports.js` subpath. An app's own `test.browser.instances`
  now **replaces** the default rather than being concatenated onto it.

  **`@charcuterie/playwright-config` — breaking.** The default `projects` are the same four
  windows (`chromium-narrow` …) instead of one `chromium` project, so `--project chromium`
  no longer matches. `narrow` sets `isMobile`, `hasTouch` and a 3.75 pixel ratio. New
  exports: `createViewportProjects(names?)`, and `expectNoHorizontalOverflow(page)` from
  `@charcuterie/playwright-config/responsive.js`, which fails when anything makes the page
  wider than the window and names the widest offenders.

## 1.3.0

### Minor Changes

- 92f5d2d: Name a Vitest timeout only when `CI` is set, and ship a CI-aware Testing Library budget.

  1.2.0 also wrote `testTimeout: 5_000` and `hookTimeout: 10_000` off CI. Those restate
  Vitest's **node** defaults, and Vitest's defaults are mode-aware —
  `testTimeout ??= browser.enabled ? 15_000 : 5_000` and
  `hookTimeout ??= browser.enabled ? 30_000 : 10_000` — so naming the node number cut every
  browser suite to a third of its off-CI budget. The CI values are unchanged.

  New export `@charcuterie/vitest-config/testingLibrarySetup.js`. Testing Library keeps its
  own clock: `waitFor` does not read `testTimeout`, and its 1000ms `asyncUtilTimeout` is the
  smallest budget in the stack and the first one a starved shared runner blows through. On
  CI `applyCiAsyncUtilTimeout(configure)` raises it to 10s, still inside the 30s Vitest
  allows, so a stuck `waitFor` still fails as a `waitFor`.

  The **app** passes its own `configure`, from its own setup file. This package imports no
  Testing Library and takes no new dependency.

  `createVitestConfig` now also defines `import.meta.env.CHARCUTERIE_CI`, because a browser
  project's setup file runs in the browser, where `process` does not exist.

## 1.2.0

### Minor Changes

- 63d307a: Give a test and an assertion a bigger budget on CI, where the runner is shared. Playwright waits 5s for an assertion and 30s for a test; Vitest waits 5s for a test. Both defaults are sized for a machine running one suite, and this fleet's runner is not that machine — it takes every repo's jobs, so one merge round puts several repos' CI plus image builds on the same host. On 2026-09-22 that cost mail-sifter both test jobs on its default branch: `unit-tests` timed out on one synchronous better-sqlite3 test that takes 33ms locally, while its 65 siblings in the same file passed, and `e2e-tests` could not find `getByRole("dialog")` inside 5s on two consecutive retries, on a commit that had passed on its own pull request four minutes earlier. A failed test job skips `docker-deploy`, so the merge did not ship. On CI, Playwright now allows 15s an assertion and 90s a test, and Vitest allows 30s a test and 30s a hook. Off CI every default is unchanged, so a real hang still fails fast while you are writing the test. A larger budget costs a passing test nothing: the clock stops when the assertion resolves or the test returns. An app's own `timeout`, `expect.timeout` or `testTimeout` still wins.

## 1.1.2

### Patch Changes

- 83b6a79: Resolve the Playwright browser provider lazily, so a node-only suite can use the factory. `@vitest/browser-playwright` was a top-level `import`, which made the whole module unloadable for any consumer that does not run a browser suite — a `node:fs` mock harness, a contracts package, a server package. Those consumers could not so much as read their own config without installing a browser provider they never run, and the error named the provider rather than the cause: `Cannot find package '@vitest/browser-playwright' imported from @charcuterie/vitest-config/src/index.js`. Four fleet repos hit it the day 1.1.1 went out. The provider is now required only when the caller leaves browser mode on, so `browser: { enabled: false }` is a genuine opt-out and needs no extra dependency. Browser mode is unchanged and is still the default.

## 1.1.1

### Patch Changes

- 359d24a: Run tests in Chromium through Playwright by default.

## 1.1.0

### Minor Changes

- 632ba4d: Add `charcuterie-check-optimize-deps`, a CI check that a package's
  `optimizeDeps.include` still matches what Vite's optimizer actually optimized.

  An undeclared dependency is discovered mid-run, which re-optimizes and reloads the page
  under the tests — surfacing as `Cannot read properties of null (reading 'useMemoCache')`
  or `Failed to fetch dynamically imported module: …?v=<hash>`, neither of which names the
  missing package. It is a race, so an incomplete list passes until it doesn't.

  Two fleet repos carried a comment describing this hazard and drifted anyway: the query
  adoption added `@charcuterie/logic/query` imports to seven repos and updated no list.
  mux-magic lost the race and took 16 tests with it; the audit that followed found the
  lists short by three and four entries. This replaces the manual invariant with a
  mechanism.

  Ships as a bin (`charcuterie-check-optimize-deps <list-module>`) plus a
  `@charcuterie/vitest-config/check-optimize-deps` subpath for programmatic use. Run it
  after the suite — the optimizer writes its metadata as it discovers.

## 1.0.1

### Patch Changes

- 4e4ab17: Ship TypeScript declarations for the factory functions so strict-TS apps can import them in `vitest.config.ts` / `vite.config.ts` / `playwright.config.ts` without an implicit-any (TS7016) error.
