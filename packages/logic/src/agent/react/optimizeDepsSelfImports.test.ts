/**
 * Every Charcuterie subpath a browser test imports by its public name
 * is in `optimizeDeps.include`, as the subpath decision requires. The
 * CI parity check cannot catch a missing one here: Vite's scan does
 * not report a package's imports of itself, so the list and the
 * optimizer agree while the entry is missing.
 *
 * @see ../../../../../docs/decisions/2026-08-15-a-new-subpath-import-must-join-the-consumers-optimizedeps-list.md
 */

import { globSync, readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"
import { expect, test } from "vitest"

import { optimizeDepsInclude } from "../../../optimizeDeps.js"

const sourceDirectory = fileURLToPath(
  new URL("../../", import.meta.url),
)

const getBrowserTestSpecifiers = () =>
  [
    ...new Set(
      // Files only: a failure screenshot's folder takes its test's name.
      globSync("**/*.browser.test.{ts,tsx}", {
        cwd: sourceDirectory,
        withFileTypes: true,
      })
        .filter((entry) => entry.isFile())
        .flatMap((entry) =>
          [
            ...readFileSync(
              `${entry.parentPath}/${entry.name}`,
              "utf8",
            ).matchAll(
              /\bfrom\s+["'](@charcuterie\/[^"']+)["']/g,
            ),
          ].map(([, specifier]) => specifier),
        ),
    ),
  ].sort()

test("every Charcuterie subpath a browser test imports is pre-declared", () => {
  const specifiers = getBrowserTestSpecifiers()

  // The scan finds the seam's public-subpath test, so it is reading.
  expect(specifiers).toEqual(
    expect.arrayContaining([
      "@charcuterie/logic/agent",
      "@charcuterie/logic/agent/react",
    ]),
  )

  expect(
    specifiers.filter(
      (specifier) =>
        !optimizeDepsInclude.includes(specifier),
    ),
  ).toEqual([])
})
