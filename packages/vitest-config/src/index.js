/**
 * Shared Vitest config factory for the Charcuterie fleet.
 *
 * Ships a factory, not a static file: each app calls
 * `createVitestConfig({ ... })` and supplies its own 20% (project
 * name, setup files, extra `test` fields) while the shared
 * defaults — globals, sensible excludes, CI-aware timeouts, v8
 * coverage — come from here. Mirrors `@charcuterie/eslint-config`'s
 * factory-not-fixed-array shape, so one package serves apps whose
 * suites otherwise diverge.
 */

import { createRequire } from "node:module"
import { isAbsolute, join } from "node:path"

import { defineConfig, mergeConfig } from "vitest/config"

import { viewportNames, viewports } from "./viewports.js"

const requireFromHere = createRequire(import.meta.url)

/**
 * Vitest's own defaults — 5s for a test in node, 15s in a browser —
 * are budgets for a machine running one suite.
 *
 * This fleet's runner is not that machine. It takes every repo's
 * jobs, and one merge round puts several repos' CI plus image builds
 * on it at the same time. On 2026-09-22 mail-sifter's `unit-tests`
 * job timed out on ONE synchronous better-sqlite3 test — no `await`
 * in it, 33ms on this workstation — while its 65 siblings in the same
 * file passed. That is a 150x slowdown, which is machine starvation
 * and not a defect in the test.
 *
 * A larger budget costs a PASSING test nothing: the clock stops when
 * the test returns. It changes only how long a hung one waits, and
 * only on CI.
 *
 * ⚠️ This is a budget, not a cure for a slow test. A suite that is
 * slow because it does too much work is still slow. Raise this only
 * when the evidence is machine starvation.
 */
const CI_TIMEOUT = 30_000

/*
 * `process.env.CI` is read at CALL time, not at module load: a test
 * can then set the variable and call the factory, rather than import
 * a fresh copy of the module — which Vite's import analysis refuses.
 * Vitest evaluates this config once per run, so the answer is the
 * same either way.
 */
/**
 * The CI budget on its own, for a config that cannot adopt the whole
 * factory — Charcuterie's Storybook and DOM projects are hand-rolled
 * and sat on Vitest's 15s browser default until four test windows
 * multiplied the runner's load and a 4s story took 17s (CI,
 * 2026-10-05). Spread it into `test`. Off CI it is empty, for the
 * reason below.
 *
 * @returns {{ hookTimeout?: number, testTimeout?: number }}
 */
export const createCiTimeouts = () =>
  process.env.CI
    ? {
        hookTimeout: CI_TIMEOUT,
        testTimeout: CI_TIMEOUT,
      }
    : {}

const createBaseConfig = () =>
  defineConfig({
    test: {
      globals: true,
      /*
       * ⚠️ On CI ONLY. Off CI this factory names no number at all,
       * because Vitest's own defaults are MODE-AWARE and naming one
       * here would lower them:
       *
       *   testTimeout ??= browser.enabled ? 15_000 : 5_000
       *   hookTimeout ??= browser.enabled ? 30_000 : 10_000
       *
       * 1.2.0 wrote `5_000` and `10_000` off CI, which restated the
       * node defaults and quietly CUT every browser suite's budget to
       * a third. mux-magic's two preview-modal stories take about ten
       * seconds each; they passed for months on the 15s browser
       * default and failed the moment their project adopted this
       * factory.
       */
      ...createCiTimeouts(),
      exclude: [
        "**/dist/**",
        "**/node_modules/**",
        "**/storybook-static/**",
      ],
      coverage: {
        provider: "v8",
        reporter: ["text", "html"],
        exclude: [
          "**/dist/**",
          "**/*.config.*",
          "**/*.stories.*",
        ],
      },
    },
    /*
     * ⚠️ How `testingLibrarySetup.js` learns it is on CI.
     *
     * A setup file for a BROWSER project runs in the browser, where
     * `process` does not exist at all — reading `process.env.CI`
     * there throws `ReferenceError: process is not defined` and takes
     * the whole test file down with it. Vite only ever substitutes
     * `process.env.NODE_ENV`, so the flag has to be handed over
     * deliberately.
     *
     * This config is evaluated in node, so it knows the answer. Vite
     * replaces the expression at transform time and the browser sees
     * a literal.
     */
    define: {
      "import.meta.env.CHARCUTERIE_CI": JSON.stringify(
        Boolean(process.env.CI),
      ),
    },
  })

/**
 * Chromium through Playwright — the default, and the only
 * environment where a Charcuterie component's focus, ARIA and
 * computed styles mean anything. It is also the only place a
 * container query resolves.
 *
 * ⚠️ **Resolved lazily, and that is the whole point of this
 * function existing.** `@vitest/browser-playwright` used to be a
 * top-level `import`, which made the module unloadable for a
 * consumer that has no browser suite at all — a `node:fs` mock
 * harness or a contracts package could not so much as *read* its
 * own config without installing a browser provider it never runs.
 * Four repos hit that on one afternoon.
 */
/**
 * @param {{ project?: string, screenshotsDirectory?: string }} options
 *   the Vitest project name, when there is one, and the caller's
 *   failure-screenshot root, when it gave one
 */
const createBrowserConfig = ({
  project,
  screenshotsDirectory,
}) =>
  defineConfig({
    test: {
      browser: {
        enabled: true,
        provider: requireFromHere(
          "@vitest/browser-playwright",
        ).playwright(),
        headless: true,
        instances: createViewportInstances({
          project,
          screenshotsDirectory,
        }),
      },
    },
  })

/**
 * ⚠️ Every window needs its OWN failure-screenshot directory, or one
 * failing test can hang the whole run.
 *
 * On Vitest 4 a failure screenshot is saved to
 * `<test dir>/__screenshots__/<test file>/<test name>-1.png`. The path
 * names no window, so a test that fails in all four windows writes ONE
 * file four times at once, and the last write wins. Vitest then copies
 * that file into `.vitest-attachments/`. If one window's write cuts the
 * file short while another window's `fs.copyFile` is reading it,
 * libuv's copy loop keeps asking for the length the file had when the
 * copy began, reads zero bytes, and never returns: one worker thread
 * sits at 100% CPU and `vitest run` never finishes (libuv/libuv#5429).
 * mux-magic stalled on 2 of 8 runs of one failing test.
 *
 * A directory per window removes the shared file, and keeps each
 * window's picture instead of the last one written.
 *
 * ⚠️ It must be ABSOLUTE, which is why the caller supplies it. Vitest
 * resolves a top-level `browser.screenshotDirectory` against the
 * project root, but uses an instance's value as given — so a relative
 * one would land wherever the process happened to start.
 *
 * Vitest 5.1.2 puts the project name in the path itself
 * (vitest-dev/vitest#11949, fixed by vitest-dev/vitest#12042), and this
 * option can go once the fleet is on it. Skip 5.0 through 5.1.1: they
 * save failure screenshots under `attachmentsDir`, ignore
 * `screenshotDirectory`, and share one path again.
 *
 * ⚠️ A test file must sit under the project's `root`. Vitest appends
 * the test's directory RELATIVE to the root, so a file outside it (a
 * story loaded from `../ui/src`) climbs out of the window's folder with
 * `../`, and the windows share one path again. And on Vitest 4,
 * `toMatchScreenshot` joins this absolute path onto the root, so do not
 * combine the two; see the README.
 *
 * An instance that already names its own `screenshotDirectory` keeps
 * it.
 *
 * @template {{ name?: string, screenshotDirectory?: string }} Instance
 * @param {readonly Instance[]} instances
 * @param {string | undefined} screenshotsDirectory
 * @returns {Instance[]}
 */
const withScreenshotDirectories = (
  instances,
  screenshotsDirectory,
) => {
  if (screenshotsDirectory === undefined) {
    return [...instances]
  }

  if (
    typeof screenshotsDirectory !== "string" ||
    !isAbsolute(screenshotsDirectory)
  ) {
    throw new TypeError(
      `screenshotsDirectory must be an absolute path, because Vitest uses a browser instance's screenshotDirectory as given and does not resolve it against the project root. Received ${JSON.stringify(screenshotsDirectory)}. Build it from the config file's own directory, for example join(import.meta.dirname, "__screenshots__").`,
    )
  }

  return instances.map((instance) => {
    if (instance.screenshotDirectory !== undefined) {
      return instance
    }

    if (!instance.name) {
      throw new TypeError(
        "Every browser instance needs a name to get its own screenshot directory, and one here has none.",
      )
    }

    return {
      ...instance,
      screenshotDirectory: join(
        screenshotsDirectory,
        instance.name,
      ),
    }
  })
}

/**
 * One Chromium instance per viewport, so every browser test runs in
 * all four windows. Each instance provides its own name, which a test
 * reads with `inject("viewport")` when an assertion only makes sense
 * in some of them.
 *
 * ⚠️ Vitest wants every instance name unique across the WHOLE run, not
 * just within one project. A repo whose root config lists three
 * browser projects would otherwise define `chromium-narrow` three times
 * and refuse to start, so the name leads with the project's own name
 * when it has one: `ui-dom-narrow`, `storybook-narrow`. One window
 * across every project is `vitest --project '*-narrow'`.
 *
 * Pass `screenshotsDirectory`, an absolute path, and each instance saves
 * its failure screenshots in its own `<screenshotsDirectory>/<instance
 * name>/`. Leave it out and Vitest's default stands, which shares one
 * path between the windows — see `withScreenshotDirectories` for why
 * that can hang a run.
 *
 * @param {{
 *   names?: readonly import("./viewports.js").ViewportName[],
 *   project?: string,
 *   screenshotsDirectory?: string,
 * }} [options]
 */
export const createViewportInstances = ({
  names = viewportNames,
  project = "chromium",
  screenshotsDirectory,
} = {}) =>
  withScreenshotDirectories(
    names.map((name) => ({
      browser: "chromium",
      name: `${project}-${name}`,
      provide: { viewport: name },
      viewport: {
        height: viewports[name].height,
        width: viewports[name].width,
      },
    })),
    screenshotsDirectory,
  )

/**
 * @param {import("vitest/config").UserConfig} [overrides]
 * @param {{ screenshotsDirectory?: string }} [options] factory options
 *   that are not Vitest config. `screenshotsDirectory` is an absolute
 *   path; each browser window saves its failure screenshots in its own
 *   `<screenshotsDirectory>/<instance name>/`, including the windows of
 *   an `instances` list the app passes itself.
 * @returns the merged Vitest config — deep-merged over the shared base.
 */
export const createVitestConfig = (
  overrides = {},
  { screenshotsDirectory } = {},
) => {
  // `browser: { enabled: false }` is read BEFORE the merge, so a node
  // suite never resolves the provider package. Reading it after would
  // defeat the laziness above: the value would already be needed to
  // build the object being merged.
  const isBrowserEnabled =
    overrides?.test?.browser?.enabled !== false

  const baseConfig = createBaseConfig()

  const base = isBrowserEnabled
    ? mergeConfig(
        baseConfig,
        createBrowserConfig({
          project: overrides?.test?.name,
          screenshotsDirectory,
        }),
      )
    : baseConfig

  /*
   * `mergeConfig` CONCATENATES arrays. An app that names its own
   * `instances` would otherwise run the four shared windows plus its
   * own — so a caller's list replaces the default instead.
   */
  const overrideInstances =
    overrides?.test?.browser?.instances

  const merged = mergeConfig(base, defineConfig(overrides))

  if (isBrowserEnabled && overrideInstances) {
    merged.test.browser.instances =
      withScreenshotDirectories(
        overrideInstances,
        screenshotsDirectory,
      )
  }

  return merged
}

export { viewportNames, viewports } from "./viewports.js"
