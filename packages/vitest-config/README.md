# @charcuterie/vitest-config

A shared Vitest config **factory** for the Charcuterie fleet. Config that is code ships
as a function, not a static file — the shared defaults use Chromium through Playwright,
with globals, excludes, and v8 coverage; each app supplies its own delta.

## Usage

```ts
// vitest.config.ts
import { createVitestConfig } from "@charcuterie/vitest-config"

export default createVitestConfig({
  test: {
    setupFiles: ["./src/test/setup.ts"],
  },
})
```

Overrides are **deep-merged** over the base (via Vitest's own `mergeConfig`), so passing
`test.exclude` extends rather than replaces the shared excludes only where you intend.

`vitest`, `@vitest/browser`, `@vitest/browser-playwright`, and `playwright` are peer
dependencies. The app owns their versions. Renovate bumps this package's ranges fleet-wide
when the shared defaults change.

## Give each window its own failure-screenshot directory

Every browser test runs in four windows. On Vitest 4, a failure screenshot is saved to
`<test dir>/__screenshots__/<test file>/<test name>-1.png`, and that path names no
window. A test that fails in all four windows writes one file four times at once, so
only the last picture survives. Vitest then copies that file into `.vitest-attachments/`.
When one window's write cuts the file short while another window's copy reads it, the
copy never returns: one libuv thread spins at 100% CPU and `vitest run` never finishes
([libuv/libuv#5429](https://github.com/libuv/libuv/pull/5429)). In Charcuterie's own
`logic-dom` suite, 1 run in 8 of a test file that failed in every window hung this way.

Pass `screenshotsDirectory`, an **absolute** path, and each window saves its failure
screenshots in its own `<screenshotsDirectory>/<instance name>/`:

```ts
// vitest.config.ts — the factory
import { join } from "node:path"
import { createVitestConfig } from "@charcuterie/vitest-config"

export default createVitestConfig(
  { test: { name: "web" } },
  { screenshotsDirectory: join(import.meta.dirname, "__screenshots__") },
)
```

```ts
// a hand-rolled browser project
instances: createViewportInstances({
  project: "storybook",
  screenshotsDirectory: join(import.meta.dirname, "__screenshots__"),
}),
```

- The path must be absolute, and a relative one throws. Vitest resolves a top-level
  `browser.screenshotDirectory` against the project root, but uses an instance's value as
  given, so a relative path would land wherever the process started.
- Through the factory, the option also reaches an `instances` list the app passes
  itself. An instance that already names a `screenshotDirectory` keeps it.
- ⚠️ **A test file must sit under the project's `root`.** Vitest builds the path as
  `<screenshotDirectory>/<test dir relative to root>/<test file>/<test name>-1.png`. A
  file outside the root, such as a story that a `packages/docs` project loads from
  `../ui/src`, has a relative path that starts with `../`. That climbs out of the window's
  folder, so the four windows share one path again.
- `@storybook/addon-vitest` turns failure screenshots off in a Storybook project unless
  the config sets `browser.screenshotFailures` itself. The option changes nothing there
  except for a `page.screenshot()` call in a `play` function.
- An instance's `screenshotDirectory` wins over a top-level `browser.screenshotDirectory`,
  so the option replaces any top-level value for these windows.
- ⚠️ **Do not combine the option with `toMatchScreenshot` reference images on Vitest 4.**
  That matcher builds its reference path with `join(root, screenshotDirectory)`, which
  appends an absolute directory to the root instead of using it. The reference then lands
  under a folder named after the whole checkout path, and it never matches on another
  machine. A top-level `screenshotDirectory` has the same flaw, because Vitest makes it
  absolute too. No Charcuterie suite uses `toMatchScreenshot`.
- Vitest 5.1.2 puts the project name in the path itself
  ([vitest-dev/vitest#11949](https://github.com/vitest-dev/vitest/issues/11949)), so the
  option can go after that upgrade. Skip Vitest 5.0 through 5.1.1: they save failure
  screenshots under `attachmentsDir`, ignore `screenshotDirectory`, and share one path
  again.

## `optimizeDeps.include` drift — the parity check

A repo running Vitest **browser mode** pre-declares its dependencies in
`optimizeDeps.include`. Vite discovers dependencies lazily, so one that is *not*
declared gets found part-way through a run, which triggers a re-optimization and
reloads the page underneath the running tests. It surfaces as one of:

```
TypeError: Cannot read properties of null (reading 'useMemoCache')
TypeError: Failed to fetch dynamically imported module: …?v=<hash>
```

Neither message names the missing dependency. It is a **race**, not a determinate
break, so an incomplete list passes until it doesn't — and a warm `node_modules/.vite`
means it passes *more* often locally than in CI.

**Each subpath is its own entry.** `@charcuterie/logic` in the list does not cover
`@charcuterie/logic/query`.

Two fleet repos carried a comment describing this hazard and drifted anyway. A comment
asking a human to remember is not a mechanism; this is.

### Wiring it up

Export the list from its own module so a plain Node process can read it without
loading a Vite config:

```js
// packages/web/optimizeDeps.js
export const optimizeDepsInclude = [
  "@charcuterie/logic",
  "@charcuterie/logic/query",
  "react",
  // …
]
```

```ts
// packages/web/vitest.config.ts
import { optimizeDepsInclude } from "./optimizeDeps.js"

export default defineConfig({
  // …
  optimizeDeps: { include: optimizeDepsInclude },
})
```

Then run the check **after** the suite, in the same CI job — the optimizer writes its
metadata as it discovers, so before a run there is nothing to compare and mid-run the
picture is incomplete:

```yaml
- run: pnpm vitest run
- run: pnpm charcuterie-check-optimize-deps ./packages/web/optimizeDeps.js --cache-dir packages/web/node_modules/.vite
```

`--cache-dir` defaults to `node_modules/.vite`. Point it at the **package's** cache:
it lives beside the package, not at the repo root, and clearing or reading the wrong
one is how a "cold" run passes while proving nothing.

It exits `1` listing the specifiers to add. Pass `--allow-extra` to tolerate declared
entries that were never optimized (stale, but harmless at runtime).

A plugin that owns its suite's cache, such as Storybook's `storybookTest()`, writes it
in another layout. Pass that `_metadata.json` with `--metadata-file <path>` in place of
`--cache-dir`. A plugin can also add entries to the same `include`, such as
`storybookTest()`'s setup files. Export those from the list module as
`pluginOptimizeDepsInclude`: they count as declared, so the comparison stays exact,
and the config spreads only `optimizeDepsInclude`.

Every entry must resolve from the package that owns the config. One that does not is
skipped at startup with a "Failed to resolve dependency" warning, and is found mid-run
instead, which is the reload this check exists to prevent. A dependency of a linked
workspace package, such as one of `ui`'s, is not resolvable from a package that only
depends on `ui`, so that package declares it too, at the same version.

The same check is available programmatically:

```js
import { checkOptimizeDepsParity } from "@charcuterie/vitest-config/check-optimize-deps"

const { missing, extra } = checkOptimizeDepsParity({
  cacheDir: "packages/web/node_modules/.vite",
  include: optimizeDepsInclude,
})
```
