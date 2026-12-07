/**
 * The package ships `src` as it is (see `files` in `package.json`), so
 * no file there other than a test imports Vitest: a helper only tests
 * use lives outside `src`, in `testHelpers`. The one exception is the
 * conformance harness, which other packages import through the
 * `./src/conformance/*` export to run the suite under their own Vitest.
 * Each module is parsed with TypeScript, and every module specifier in
 * its syntax tree is read, so no form of import is missed, and no
 * string, comment, or regular expression is taken for one.
 */

import {
  globSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import ts from "typescript"
import { expect, test } from "vitest"

const sourceDirectory = fileURLToPath(
  new URL("../", import.meta.url),
)

const EXCEPTIONS = ["conformance/runConformanceSuite.ts"]

/** A string literal or plain template, inside any parentheses. */
const readLiteral = (
  node: ts.Node | undefined,
): string | undefined =>
  node === undefined
    ? undefined
    : ts.isParenthesizedExpression(node)
      ? readLiteral(node.expression)
      : ts.isStringLiteral(node) ||
          ts.isNoSubstitutionTemplateLiteral(node)
        ? node.text
        : undefined

/** The module specifier a syntax node names, if it names one. */
const readSpecifier = (node: ts.Node) => {
  if (
    ts.isImportDeclaration(node) ||
    ts.isExportDeclaration(node)
  ) {
    return readLiteral(node.moduleSpecifier)
  }

  if (
    ts.isImportEqualsDeclaration(node) &&
    ts.isExternalModuleReference(node.moduleReference)
  ) {
    return readLiteral(node.moduleReference.expression)
  }

  if (
    ts.isCallExpression(node) &&
    (node.expression.kind === ts.SyntaxKind.ImportKeyword ||
      (ts.isIdentifier(node.expression) &&
        node.expression.text === "require"))
  ) {
    return readLiteral(node.arguments[0])
  }

  if (
    ts.isImportTypeNode(node) &&
    ts.isLiteralTypeNode(node.argument)
  ) {
    return readLiteral(node.argument.literal)
  }

  return undefined
}

/** Every module specifier in a syntax tree, depth first. */
const listSpecifiers = (node: ts.Node): string[] => [
  ...[readSpecifier(node)].filter(
    (specifier): specifier is string =>
      specifier !== undefined,
  ),
  ...node
    .getChildren()
    .flatMap((child) => listSpecifiers(child)),
]

/**
 * Whether a module imports Vitest or a `@vitest/*` package, in any
 * form: a static, side-effect, or type import, a re-export, an
 * `import x = require()`, a dynamic `import()`, or a `require()`.
 */
const getImportsVitest = (fileName: string, text: string) =>
  // Every specifier the walk can recognize is a literal containing "vitest", so the prefilter misses nothing.
  text.includes("vitest") &&
  listSpecifiers(
    ts.createSourceFile(
      fileName,
      text,
      ts.ScriptTarget.Latest,
      true,
    ),
  ).some((specifier) =>
    /^(?:vitest|@vitest\/[^/]+)(?:\/.*)?$/.test(specifier),
  )

/** Every script extension the package can publish. */
const SCRIPTS = "**/*.{ts,tsx,mts,cts,js,jsx,mjs,cjs}"

const listVitestImporters = (directory: string) =>
  globSync(SCRIPTS, {
    cwd: directory,
    withFileTypes: true,
  })
    .filter(
      (entry) =>
        entry.isFile() && !/\.test\.tsx?$/.test(entry.name),
    )
    .map((entry) => join(entry.parentPath, entry.name))
    .filter((path) =>
      getImportsVitest(path, readFileSync(path, "utf8")),
    )
    .map((path) => path.slice(join(directory, "/").length))
    .sort()

test("no published file other than a test, or the conformance harness, imports Vitest", () => {
  // The scan finds the harness, so it is reading.
  expect(listVitestImporters(sourceDirectory)).toEqual(
    EXCEPTIONS,
  )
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
  [
    "a namespace re-export",
    'export * as testApi from "vitest"',
  ],
  [
    "a type-only namespace re-export",
    'export type * as testTypes from "vitest"',
  ],
  [
    "a dynamic import in parentheses",
    'const api = await import(("vitest"))',
  ],
  [
    "a require call in parentheses",
    'const api = require(("vitest"))',
  ],
  ["an import-equals", 'import api = require("vitest")'],
  ["a type import", 'type Api = typeof import("vitest")'],
])("the scan sees %s", (_form, text) => {
  expect(getImportsVitest("case.ts", text)).toBe(true)
})

test.each([
  [
    "a lookalike package",
    'import { like } from "vitest-like"',
  ],
  ["a lookalike scope", 'import "@vitestish/expect"'],
  ["a string", 'const name = "vitest"'],
  ["a comment", '// import "vitest"'],
  [
    "a regular expression",
    'const pattern = /import "vitest"/',
  ],
])("the scan ignores %s", (_form, text) => {
  expect(getImportsVitest("case.ts", text)).toBe(false)
})

test("the scan reads every script extension the package can publish, and skips tests", () => {
  const directory = mkdtempSync(
    join(tmpdir(), "published-"),
  )

  try {
    for (const name of [
      "module.mjs",
      "common.cjs",
      "typed.mts",
      "typedCommon.cts",
      "view.jsx",
      "plain.ts",
      "skipped.test.ts",
    ]) {
      writeFileSync(
        join(directory, name),
        'import "vitest"\n',
      )
    }

    expect(listVitestImporters(directory)).toEqual([
      "common.cjs",
      "module.mjs",
      "plain.ts",
      "typed.mts",
      "typedCommon.cts",
      "view.jsx",
    ])
  } finally {
    rmSync(directory, { recursive: true })
  }
})
