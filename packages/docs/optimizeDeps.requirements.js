/**
 * The requirement suites' `optimizeDeps.include`
 * (`vitest.requirements.shared.ts`), shared by `requirements` and
 * `requirements-responsive`, in its own module so
 * `charcuterie-check-optimize-deps` can read it in plain Node after the
 * suites run in CI. See `optimizeDeps.ui.js` for why the list exists.
 *
 * It has no `@charcuterie/logic/agent/react`, though the stories it
 * mounts reach the seam through `ui`: a cold run does not optimize it
 * here, and the parity check fails on an entry that is never optimized.
 *
 * @see ../../docs/decisions/2026-08-15-the-optimizedeps-list-is-its-own-module-checked-by-ci.md
 */
export const optimizeDepsInclude = Object.freeze([
  "@floating-ui/react",
  // The overlay focus fallback, which uses floating-ui's own tab-order
  // options and `tabbable`.
  "@floating-ui/react/utils",
  "@storybook/addon-a11y/preview",
  "@storybook/addon-docs/blocks",
  "@storybook/react",
  "@tanstack/react-virtual",
  "axe-core",
  "expect-type",
  // The Gherkin runner's step support.
  "quickpickle",
  "react",
  "react-dom",
  "react-router",
  "react/jsx-dev-runtime",
  "react/jsx-runtime",
  "storybook/internal/core-events",
  // `storyNamed` maps sidebar names with it.
  "storybook/internal/csf",
  "storybook/preview-api",
  "storybook/test",
  "tabbable",
  "tailwind-merge",
])
