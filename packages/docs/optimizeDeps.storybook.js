/**
 * The `storybook` suite's `optimizeDeps.include`
 * (`vitest.storybook.config.ts`), in its own module so
 * `charcuterie-check-optimize-deps` can read it in plain Node after the
 * suite runs. See `optimizeDeps.ui.js` for why the list exists.
 *
 * **CI does not check this list yet.** `storybookTest()` sets the
 * suite's cache to `node_modules/.cache/storybook/<version>/<id>/sb-vitest`,
 * a layout the parity check cannot find, and adds entries of its own,
 * some under generated names such as
 * `@storybook/addon-vitest/internal/setup-file.browser.3`, so the
 * optimizer's metadata never matches a list an author can write.
 *
 * @see ../../docs/decisions/2026-08-15-the-optimizedeps-list-is-its-own-module-checked-by-ci.md
 */
export const optimizeDepsInclude = Object.freeze([
  // `ui` registers with the agent bridge through the seam.
  "@charcuterie/logic/agent/react",
  "@floating-ui/react",
])
