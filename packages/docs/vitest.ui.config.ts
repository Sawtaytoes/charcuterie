import { join } from "node:path"
import {
  createCiTimeouts,
  createViewportInstances,
} from "@charcuterie/vitest-config"

import tailwindcss from "@tailwindcss/vite"
import react from "@vitejs/plugin-react"
import { playwright } from "@vitest/browser-playwright"
import { defineConfig } from "vitest/config"

import { optimizeDepsInclude } from "./optimizeDeps.ui.js"

/**
 * The DOM behaviour suite: `@charcuterie/ui`'s `*.test.tsx` files,
 * run in the same chromium the stories render in.
 *
 * It cannot use `storybookTest()` — that plugin owns `test.include`
 * and overwrites whatever it is given, because its whole job is to
 * turn the `stories` globs into the test list. So the pieces it
 * would have supplied are assembled here instead, and the project
 * annotations are applied in `vitest.ui.setup.ts`.
 *
 * The config lives in `packages/docs` rather than `packages/ui`
 * because the preview — decorators, the a11y addon, the token
 * stylesheet — lives here, and `ui` may not depend on `docs`. The
 * *files* still sit beside their components.
 */
export default defineConfig({
  // Linked pnpm workspaces must share the renderer's React instance.
  resolve: { dedupe: ["react", "react-dom"] },
  // The one thing `storybookTest()` sets that has no other way in.
  //
  // `@storybook/addon-a11y`'s `afterEach` always *runs* axe and
  // always files a report — but it only re-throws the violations
  // when `import.meta.env.VITEST_STORYBOOK === "false"`, its test
  // for "a standalone Vitest run rather than the Storybook UI".
  // Without this line every test here passes with a full set of
  // violations attached to a report nobody reads, which is the
  // failure mode that looks exactly like success.
  define: {
    "import.meta.env.VITEST_STORYBOOK": '"false"',
  },
  plugins: [react(), tailwindcss()],
  // Its own cache, so the parity check reads this suite's optimizer
  // and no other docs suite's.
  cacheDir: "node_modules/.vite/ui-dom",
  // Pre-bundled, and checked after the suite in CI; see the module.
  optimizeDeps: {
    include: [...optimizeDepsInclude],
  },
  test: {
    // Four windows on a shared runner is four times the load; the
    // factory's CI budget, which a hand-rolled config does not get.
    ...createCiTimeouts(),
    name: "ui-dom",
    include: [
      join(import.meta.dirname, "../ui/src/**/*.test.tsx"),
      join(
        import.meta.dirname,
        "../email-viewer/src/**/*.test.tsx",
      ),
    ],
    setupFiles: [
      join(import.meta.dirname, "vitest.ui.setup.ts"),
    ],
    browser: {
      enabled: true,
      provider: playwright(),
      headless: true,
      instances: createViewportInstances({
        project: "ui-dom",
      }),
      screenshotFailures: false,
    },
  },
})
