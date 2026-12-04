/**
 * The published API must not narrow. `src/__fixtures__/oldConsumer.ts`
 * is a strict consumer written against `@charcuterie/logic` 2.14.0 and
 * `@charcuterie/ui` 4.31.1: it extends `AgentPlaceScopeProps`, reads
 * its `label` and `AgentOutputChoice.value` as strings, and builds an
 * `AccordionSectionProps` (a `./src/*` subpath) from the props 4.31.1
 * required. This compiles it, `strict`, against this head, through the
 * same package names a consumer imports, so it reads `logic`'s built
 * declarations: run `pnpm build` first, as CI does.
 */

import { join } from "node:path"

import ts from "typescript"
import { expect, test } from "vitest"

const fixture = join(
  import.meta.dirname,
  "__fixtures__",
  "oldConsumer.ts",
)

/** Every error a strict compile of `file` reports, with its code. */
const compileStrict = (file: string) =>
  ts
    .getPreEmitDiagnostics(
      ts.createProgram([file], {
        allowImportingTsExtensions: true,
        jsx: ts.JsxEmit.ReactJSX,
        lib: ["lib.dom.d.ts", "lib.esnext.d.ts"],
        module: ts.ModuleKind.ESNext,
        moduleResolution: ts.ModuleResolutionKind.Bundler,
        noEmit: true,
        skipLibCheck: true,
        strict: true,
        target: ts.ScriptTarget.ESNext,
        types: [],
      }),
    )
    .map(
      (diagnostic) =>
        `TS${diagnostic.code}: ${ts.flattenDiagnosticMessageText(diagnostic.messageText, "\n")}`,
    )

test("a strict consumer of the published 2.14.0 and 4.31.1 types still compiles", () => {
  expect(compileStrict(fixture)).toEqual([])
}, 60_000)
