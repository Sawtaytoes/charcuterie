import type { UserConfig } from "vitest/config"

/**
 * The shared Vitest config factory. Deep-merges `overrides` over the
 * Charcuterie base (globals, excludes, v8 coverage).
 *
 * `options` holds factory settings that are not Vitest config:
 *
 * - `screenshotsDirectory` — an ABSOLUTE path. Each browser window
 *   saves its failure screenshots in its own
 *   `<screenshotsDirectory>/<instance name>/`, including the windows of
 *   an `instances` list the app passes itself. Without it, the four
 *   windows share one failure-screenshot path on Vitest 4, and a test
 *   that fails in several of them can hang the run. Build it from the
 *   config file's directory: `join(import.meta.dirname, "__screenshots__")`.
 */
export declare const createVitestConfig: (
  overrides?: UserConfig,
  options?: { screenshotsDirectory?: string },
) => UserConfig

/**
 * One Chromium browser instance per named viewport — all four by
 * default, named `<project>-<viewport>` (`chromium-narrow` when the
 * project has no name). Pass `names` when a suite genuinely needs
 * fewer windows, and `project` in a hand-rolled config whose project
 * has a name, or two browser projects in one run collide.
 *
 * Pass `screenshotsDirectory`, an ABSOLUTE path, so each instance
 * saves its failure screenshots in its own
 * `<screenshotsDirectory>/<instance name>/`. A relative path throws,
 * because Vitest uses an instance's `screenshotDirectory` as given.
 * Test files must sit under the project root, and the option does not
 * mix with `toMatchScreenshot` on Vitest 4; see the README.
 */
export declare const createViewportInstances: (options?: {
  names?: readonly import("./viewports.js").ViewportName[]
  project?: string
  screenshotsDirectory?: string
}) => {
  browser: "chromium"
  name: string
  provide: {
    viewport: import("./viewports.js").ViewportName
  }
  screenshotDirectory?: string
  viewport: { height: number; width: number }
}[]

export {
  type Viewport,
  type ViewportName,
  viewportNames,
  viewports,
} from "./viewports.js"

/**
 * The CI timeout budget alone — 30s for a test and a hook on CI, and
 * nothing off CI so Vitest's mode-aware defaults stand. For a
 * hand-rolled config that cannot adopt `createVitestConfig()`; spread
 * it into `test`.
 */
export declare const createCiTimeouts: () => {
  hookTimeout?: number
  testTimeout?: number
}
