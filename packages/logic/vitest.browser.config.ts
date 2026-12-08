import { join } from "node:path"
import {
  createCiTimeouts,
  createViewportInstances,
} from "@charcuterie/vitest-config"
import { playwright } from "@vitest/browser-playwright"
import { defineConfig } from "vitest/config"

import { optimizeDepsInclude } from "./optimizeDeps.js"

/**
 * The DOM half: the React 19 and Preact bindings, running the
 * same conformance suite as the core.
 *
 * Chromium headless, matching `mux-magic/packages/web` — the
 * reference app for every convention in this repo.
 *
 * No JSX plugin and no aliasing. The conformance harness mounts
 * its host with `createElement`, so React resolves to React and
 * Preact resolves to Preact with nothing in between; a
 * `preact/compat` alias here would mean the Preact adapter was
 * quietly testing React's binding.
 */
export default defineConfig({
  resolve: { dedupe: ["react", "react-dom"] },
  test: {
    // Four windows on a shared runner is four times the load; the
    // factory's CI budget, which a hand-rolled config does not get.
    ...createCiTimeouts(),
    name: "logic-dom",
    include: [
      "src/**/*.browser.test.ts",
      // Checks this config, so it sits beside it and out of the
      // shipped `src/`.
      "failureScreenshotDirectory.browser.test.ts",
    ],
    browser: {
      enabled: true,
      provider: playwright(),
      headless: true,
      // Each window saves its failure screenshots in its own
      // directory, so a test that fails in all four cannot hang the
      // run on one shared file; see `createViewportInstances`.
      instances: createViewportInstances({
        project: "logic-dom",
        screenshotsDirectory: join(
          import.meta.dirname,
          "__screenshots__",
        ),
      }),
    },
  },
  // The list is its own module, so CI can check it against what the
  // optimizer actually did; see `optimizeDeps.js`.
  optimizeDeps: {
    include: [...optimizeDepsInclude],
  },
})
