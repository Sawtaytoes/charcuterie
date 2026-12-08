/**
 * The published API must not narrow. `fixtures/oldConsumer.tsx`
 * is a strict consumer written against `@charcuterie/logic` 2.14.0 and
 * `@charcuterie/ui` 4.31.1, and it compiles against them. Every export
 * this branch changed has a usage there, from `./agent`,
 * `./agent/react`, the `ui` root, `ui/testing`, and each changed
 * `./src/*` file: wrappers with annotated return types, interfaces
 * that extend each props type, required fields read as their own
 * types, and props objects built from only what was required. This
 * compiles it, `strict`, against this head, through the same package
 * names a consumer imports, so it reads the built declarations: run
 * `pnpm build` first, as CI does.
 */

import { join } from "node:path"

import ts from "typescript"
import { expect, test } from "vitest"

// Outside `src`, so the package does not ship it.
const fixture = join(
  import.meta.dirname,
  "..",
  "fixtures",
  "oldConsumer.tsx",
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

test("a strict consumer of the seam 2.15.0 added still compiles", () => {
  expect(
    compileStrict(
      join(
        import.meta.dirname,
        "..",
        "fixtures",
        "phase4Consumer.tsx",
      ),
    ),
  ).toEqual([])
}, 60_000)

test("a strict consumer of the control hooks phase 5b adds compiles against this head", () => {
  expect(
    compileStrict(
      join(
        import.meta.dirname,
        "..",
        "fixtures",
        "phase5bConsumer.tsx",
      ),
    ),
  ).toEqual([])
}, 60_000)

test("a strict consumer of what phase 5c adds compiles against this head", () => {
  expect(
    compileStrict(
      join(
        import.meta.dirname,
        "..",
        "fixtures",
        "phase5cConsumer.tsx",
      ),
    ),
  ).toEqual([])
}, 60_000)

test("a strict consumer of what phase 5d adds compiles against this head", () => {
  expect(
    compileStrict(
      join(
        import.meta.dirname,
        "..",
        "fixtures",
        "phase5dConsumer.tsx",
      ),
    ),
  ).toEqual([])
}, 60_000)
