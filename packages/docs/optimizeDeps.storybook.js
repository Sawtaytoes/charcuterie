/**
 * The `storybook` suite's `optimizeDeps.include`
 * (`vitest.storybook.config.ts`), in its own module so
 * `charcuterie-check-optimize-deps` can read it in plain Node after the
 * suite runs in CI. See `optimizeDeps.ui.js` for why the list exists.
 *
 * `storybookTest()` keeps this suite's cache in its own layout,
 * `node_modules/.cache/storybook/<version>/<id>/sb-vitest`, at the repo
 * root, so CI passes the check that `_metadata.json` with
 * `--metadata-file`. The plugin and the Storybook presets it loads add
 * entries to the same `include`; `pluginOptimizeDepsInclude` lists them,
 * so the check stays exact.
 *
 * Every entry must resolve from this package, the config's root.
 * Vite skips one that does not, with "Failed to resolve dependency",
 * and then discovers it part-way through the run, which is the race
 * the list exists to prevent. That is why `packages/docs` lists the
 * runtimes it shares with `ui` as devDependencies.
 *
 * @see ../../docs/decisions/2026-08-15-the-optimizedeps-list-is-its-own-module-checked-by-ci.md
 * @see ../../docs/decisions/2026-08-15-a-new-subpath-import-must-join-the-consumers-optimizedeps-list.md
 */
export const optimizeDepsInclude = Object.freeze([
  // `ui` registers with the agent bridge through the seam.
  "@charcuterie/logic/agent/react",
  // The markdown editor.
  "@codemirror/commands",
  "@codemirror/lang-markdown",
  "@codemirror/language",
  "@codemirror/state",
  "@codemirror/view",
  "@floating-ui/react",
  // The overlay focus fallback, which uses floating-ui's own tab-order
  // options and `tabbable`.
  "@floating-ui/react/utils",
  // The MDX pages.
  "@mdx-js/react",
  "@storybook/global",
  "@storybook/react-dom-shim",
  // The chart components.
  "@tanstack/charts",
  "@tanstack/charts/motion",
  "@tanstack/charts/react/core",
  "@tanstack/charts/scales/band",
  "@tanstack/charts/scales/linear",
  "@tanstack/charts/svg/renderer",
  "@tanstack/charts/tooltip",
  "@tanstack/react-virtual",
  // The rich text editor.
  "@tiptap/extension-image",
  "@tiptap/extension-text-align",
  "@tiptap/extension-text-style",
  "@tiptap/react",
  "@tiptap/starter-kit",
  "axe-core",
  "expect-type",
  "parse5",
  // `ReactRouterAdapter.stories.tsx` is the only story that reaches a
  // router.
  "react-router",
  "react/jsx-dev-runtime",
  // The Storybook preview and its docs pages.
  "storybook/internal/channels",
  "storybook/internal/client-logger",
  "storybook/internal/core-events",
  "storybook/internal/docs-tools",
  "storybook/internal/preview-api",
  "storybook/internal/preview-errors",
  "tabbable",
  "tailwind-merge",
])

/**
 * What `storybookTest()` and the `@storybook/react-vite` presets add to
 * this suite's `include`, at the pinned Storybook 10.6.6. Two are
 * generated names, `setup-file.browser.3` and `setup-file.browser.4`,
 * one for each Vitest major the plugin supports.
 *
 * Listed so the check can count them as declared. When a Storybook
 * upgrade changes the set, the check fails: a new one is missing, and
 * one the plugin no longer adds is stale. Update this list from the
 * plugin's `optimizeDeps.include` then.
 */
export const pluginOptimizeDepsInclude = Object.freeze([
  // `storybookTest()` itself.
  "@storybook/addon-vitest/internal/global-setup",
  "@storybook/addon-vitest/internal/setup-file",
  "@storybook/addon-vitest/internal/setup-file.browser.3",
  "@storybook/addon-vitest/internal/setup-file.browser.4",
  "@storybook/addon-vitest/internal/test-utils",
  "react-dom/test-utils",
  "storybook/preview-api",
  "storybook/test",
  // The React framework and docs presets.
  "@storybook/addon-docs",
  "@storybook/addon-docs/blocks",
  "react",
  "react-dom/client",
  "react/jsx-runtime",
  "storybook/internal/preview/runtime",
])
