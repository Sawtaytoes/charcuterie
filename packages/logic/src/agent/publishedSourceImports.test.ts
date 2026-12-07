/**
 * The package ships `src` as it is (see `files` in `package.json`), so
 * no file there other than a test imports Vitest: a helper only tests
 * use lives outside `src`, in `testHelpers`. The one exception is the
 * conformance harness, which other packages import through the
 * `./src/conformance/*` export to run the suite under their own Vitest.
 * Each module's imports are read with TypeScript's own preprocessor, so
 * no form of import is missed.
 */

import { globSync, readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"
import ts from "typescript"
import { expect, test } from "vitest"

const sourceDirectory = fileURLToPath(
  new URL("../", import.meta.url),
)

const EXCEPTIONS = ["conformance/runConformanceSuite.ts"]

/**
 * Whether a module's source imports Vitest or a `@vitest/*` package,
 * in any form TypeScript's own preprocessor finds: a static import,
 * a side-effect import, a re-export, a dynamic `import()`, or a
 * `require()`.
 */
const getImportsVitest = (text: string) =>
  ts
    .preProcessFile(text, true, true)
    .importedFiles.some(({ fileName }) =>
      /^(?:vitest|@vitest\/[^/]+)(?:\/.*)?$/.test(fileName),
    )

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
      getImportsVitest(readFileSync(path, "utf8")),
    )
    .map((path) => path.slice(sourceDirectory.length))
    .sort()

test("no published file other than a test, or the conformance harness, imports Vitest", () => {
  // The scan finds the harness, so it is reading.
  expect(listVitestImporters()).toEqual(EXCEPTIONS)
})

test.each([
  ["a side-effect import", 'import "vitest"'],
  [
    "a dynamic import",
    'const spy = await import("@vitest/spy")',
  ],
  ["a require call", 'const { test } = require("vitest")'],
  ["a re-export", 'export { expect } from "vitest"'],
  [
    "an import from a subpath",
    'import { cdp } from "vitest/browser"',
  ],
])("the scan sees %s", (_form, text) => {
  expect(getImportsVitest(text)).toBe(true)
})

test.each([
  [
    "a lookalike package",
    'import { like } from "vitest-like"',
  ],
  ["a lookalike scope", 'import "@vitestish/expect"'],
  ["a string", 'const name = "vitest"'],
  ["a comment", '// import "vitest"'],
])("the scan ignores %s", (_form, text) => {
  expect(getImportsVitest(text)).toBe(false)
})
