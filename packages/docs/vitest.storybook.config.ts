import { join } from "node:path"
import {
  createCiTimeouts,
  createViewportInstances,
} from "@charcuterie/vitest-config"

import { storybookTest } from "@storybook/addon-vitest/vitest-plugin"
import { playwright } from "@vitest/browser-playwright"
import { defineConfig } from "vitest/config"

import { optimizeDepsInclude } from "./optimizeDeps.storybook.js"

export default defineConfig({
  // Linked pnpm workspaces must share the renderer's React instance.
  resolve: { dedupe: ["react", "react-dom"] },
  plugins: [
    storybookTest({
      configDir: join(import.meta.dirname, ".storybook"),
    }),
  ],
  // Pre-bundled, and checked in CI against the cache `storybookTest()`
  // sets for this suite; see the module.
  optimizeDeps: {
    include: [...optimizeDepsInclude],
  },
  test: {
    // Four windows on a shared runner is four times the load; the
    // factory's CI budget, which a hand-rolled config does not get.
    ...createCiTimeouts(),
    name: "storybook",
    browser: {
      enabled: true,
      provider: playwright(),
      headless: true,
      // Each window saves its failure screenshots in its own
      // directory, so a story that fails in all four cannot hang the
      // run on one shared file; see `createViewportInstances`.
      instances: createViewportInstances({
        project: "storybook",
        screenshotsDirectory: join(
          import.meta.dirname,
          "__screenshots__",
        ),
      }),
    },
  },
})
