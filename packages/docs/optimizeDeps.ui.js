/**
 * The `ui-dom` suite's `optimizeDeps.include` (`vitest.ui.config.ts`),
 * in its own module so `charcuterie-check-optimize-deps` can read it in
 * plain Node after the suite runs in CI.
 *
 * Pre-declared so Vite optimizes every test dependency at startup.
 * Discovering one mid-run re-optimizes and reloads the page, and every
 * test in flight fails with "Failed to fetch dynamically imported
 * module", which names Vite's cache rather than the missing dependency.
 *
 * @see ../../docs/decisions/2026-08-15-the-optimizedeps-list-is-its-own-module-checked-by-ci.md
 * @see ../../docs/decisions/2026-08-15-a-new-subpath-import-must-join-the-consumers-optimizedeps-list.md
 */
export const optimizeDepsInclude = Object.freeze([
  // The agent bridge: `ui` registers through the seam, and the agent
  // tests read through the engine. Each subpath is its own entry.
  "@charcuterie/logic/agent",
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
  "@storybook/addon-a11y/preview",
  "@storybook/addon-docs/blocks",
  "@storybook/react",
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
  "react",
  "react-dom",
  "react-dom/client",
  // The image-failure hydration tests render on the "server" in the
  // browser.
  "react-dom/server",
  // `ReactRouterAdapter.stories.tsx` is the only story that reaches a
  // router.
  "react-router",
  "react/jsx-dev-runtime",
  "react/jsx-runtime",
  // The project annotations and the a11y addon, applied in
  // `vitest.ui.setup.ts`.
  "storybook/internal/core-events",
  "storybook/preview-api",
  "storybook/test",
  "tabbable",
  "tailwind-merge",
])
