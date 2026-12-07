/**
 * The package ships `src` as it is (see `files` in `package.json`), so
 * no file there other than a test imports Vitest: a helper only tests
 * use lives outside `src`, in `testHelpers`. The one exception is the
 * conformance harness, which other packages import through the
 * `./src/conformance/*` export to run the suite under their own Vitest.
 */

import { globSync, readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"
import { expect, test } from "vitest"

const sourceDirectory = fileURLToPath(
  new URL("../", import.meta.url),
)

const EXCEPTIONS = ["conformance/runConformanceSuite.ts"]

const listVitestImporters = () =>
  globSync("**/*.{ts,tsx,js}", {
    cwd: sourceDirectory,
    withFileTypes: true,
  })
    .filter(
      (entry) =>
        entry.isFile() && !/\.test\.tsx?$/.test(entry.name),
    )
    .map((entry) => `${entry.parentPath}/${entry.name}`)
    .filter((path) =>
      /\bfrom\s+["'](?:vitest|@vitest\/[^"'/]+)(?:\/[^"']*)?["']/.test(
        readFileSync(path, "utf8"),
      ),
    )
    .map((path) => path.slice(sourceDirectory.length))
    .sort()

test("no published file other than a test, or the conformance harness, imports Vitest", () => {
  // The scan finds the harness, so it is reading.
  expect(listVitestImporters()).toEqual(EXCEPTIONS)
})
