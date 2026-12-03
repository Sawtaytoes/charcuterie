/**
 * The logic browser suite's `optimizeDeps.include`, in its own module
 * so `charcuterie-check-optimize-deps` can read it in plain Node after
 * the suite runs in CI.
 *
 * Pre-declared so Vite optimises every test dependency at startup.
 * Discovering one mid-run triggers a re-optimisation and a page
 * reload, which lands in the middle of a property and fails it for
 * reasons that have nothing to do with the code.
 *
 * @see ../../docs/decisions/2026-08-15-the-optimizedeps-list-is-its-own-module-checked-by-ci.md
 */
export const optimizeDepsInclude = Object.freeze([
  // The agent bridge's public subpaths, as an app imports them: the
  // seam's public-subpath test reads one registry through both.
  "@charcuterie/logic/agent",
  "@charcuterie/logic/agent/react",
  // The charts bindings' browser tests. Missing from the inline list
  // before it moved here; the parity check found them on its first
  // cold run.
  "@tanstack/charts",
  "@tanstack/charts/adapter/renderer",
  "@tanstack/charts/motion",
  "@tanstack/charts/scales/band",
  "@tanstack/charts/scales/linear",
  "@tanstack/charts/svg/renderer",
  "@tanstack/charts/tooltip",
  // `expectTypeOf`, which Vitest loads from this package.
  "expect-type",
  "fast-check",
  "preact",
  "preact/hooks",
  "preact/test-utils",
  "react",
  "react-dom",
  "react-dom/client",
])
