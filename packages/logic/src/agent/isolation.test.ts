/**
 * The bridge is opt-in at the bundle level, too: nothing else in
 * `@charcuterie/logic` reaches `src/agent/`, so an app that never
 * imports `@charcuterie/logic/agent` ships none of it, and today's
 * consumers' bundles are unchanged.
 *
 * The `./src/*` export makes every source file an entry point, so the
 * walk starts from **every** file outside `src/agent/`, not only the
 * named exports. It follows relative imports and the package's own
 * name (`@charcuterie/logic/...`), type-only imports included, so
 * neither a type nor a self-import can thread the engine into another
 * entry. `sourceRules.test.ts` in `ui` pins what each entry reaches by
 * bare specifier; this pins the one directory nothing else may reach.
 */

import { readdir, readFile } from "node:fs/promises"
import { createRequire } from "node:module"
import { dirname, join, relative, resolve } from "node:path"
import { fileURLToPath } from "node:url"

import ts from "typescript"
import { expect, test } from "vitest"

import * as agentEntry from "./index.ts"

const packageDirectory = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "../..",
)

const sourceDirectory = join(packageDirectory, "src")

const agentDirectory = join(sourceDirectory, "agent")

const PACKAGE_NAME = "@charcuterie/logic"

type ExportTarget = string | null | { source?: string }

const readExports = async () =>
  (
    JSON.parse(
      await readFile(
        join(packageDirectory, "package.json"),
        "utf8",
      ),
    ) as { exports: Record<string, ExportTarget> }
  ).exports

/**
 * Where a self-import lands in source: a named export's `source`, or
 * a path the `./src/*` pattern allows. `null` for a path the package
 * refuses, which no bundler can load either.
 */
const resolveSelfImport = (
  specifier: string,
  exports: Record<string, ExportTarget>,
) => {
  const subpath = `.${specifier.slice(PACKAGE_NAME.length)}`

  const target = exports[subpath === "." ? "." : subpath]

  if (
    target &&
    typeof target === "object" &&
    target.source
  ) {
    return join(packageDirectory, target.source)
  }

  if (
    subpath.startsWith("./src/") &&
    !subpath.startsWith("./src/agent/")
  ) {
    return join(packageDirectory, subpath)
  }

  return null
}

const getImports = async (file: string) =>
  ts
    .preProcessFile(
      await readFile(file, "utf8"),
      true,
      true,
    )
    .importedFiles.map(({ fileName }) => fileName)

const collectReachedFiles = async (
  entryFile: string,
  exports: Record<string, ExportTarget>,
) => {
  const visited = new Set<string>()

  const visit = async (file: string) => {
    if (visited.has(file)) {
      return
    }

    visited.add(file)

    for (const specifier of await getImports(file)) {
      const next = specifier.startsWith(".")
        ? specifier.endsWith(".css")
          ? null
          : resolve(dirname(file), specifier)
        : specifier === PACKAGE_NAME ||
            specifier.startsWith(`${PACKAGE_NAME}/`)
          ? resolveSelfImport(specifier, exports)
          : null

      if (next) {
        await visit(next)
      }
    }
  }

  await visit(entryFile)

  return [...visited]
}

/** Every file the package ships from source: no tests, no harness. */
const getShippedSourceFiles = async () =>
  (await readdir(sourceDirectory, { recursive: true }))
    .map((file) => join(sourceDirectory, file))
    .filter(
      (file) =>
        /\.tsx?$/.test(file) &&
        !/\.test\.tsx?$/.test(file) &&
        !file.startsWith(
          join(sourceDirectory, "conformance"),
        ),
    )

test("nothing outside src/agent reaches it, through a relative import or the package's own name", async () => {
  const exports = await readExports()

  expect(Object.keys(exports)).toContain("./agent")

  const outside = (await getShippedSourceFiles()).filter(
    (file) => !file.startsWith(`${agentDirectory}/`),
  )

  expect(outside.length).toBeGreaterThan(50)

  for (const file of outside) {
    const reachingAgent = (
      await collectReachedFiles(file, exports)
    )
      .filter((reached) =>
        reached.startsWith(`${agentDirectory}/`),
      )
      .map((reached) => relative(packageDirectory, reached))

    expect({
      file: relative(packageDirectory, file),
      reachingAgent,
    }).toEqual({
      file: relative(packageDirectory, file),
      reachingAgent: [],
    })
  }
})

test("a self-import is followed, so it cannot hide an edge", async () => {
  const exports = await readExports()

  expect(
    resolveSelfImport("@charcuterie/logic/agent", exports),
  ).toBe(join(agentDirectory, "index.ts"))

  expect(
    resolveSelfImport("@charcuterie/logic", exports),
  ).toBe(join(sourceDirectory, "react/index.ts"))

  expect(
    resolveSelfImport(
      "@charcuterie/logic/src/core/createStatus.ts",
      exports,
    ),
  ).toBe(join(sourceDirectory, "core/createStatus.ts"))
})

test("the ./src/* export refuses the agent's internals, so readAgentNodes is reachable from no entry", async () => {
  const exports = await readExports()

  expect(exports["./src/agent/*"]).toBeNull()

  const require = createRequire(
    join(sourceDirectory, "index.ts"),
  )

  for (const internal of [
    "createAgentRegistry.ts",
    "projection.ts",
  ]) {
    expect(() =>
      require.resolve(
        `${PACKAGE_NAME}/src/agent/${internal}`,
      ),
    ).toThrow(
      expect.objectContaining({
        code: "ERR_PACKAGE_PATH_NOT_EXPORTED",
      }),
    )
  }

  expect(Object.keys(agentEntry)).not.toContain(
    "readAgentNodes",
  )
})

test("the agent engine reaches no package: no React, no Preact, no DOM library", async () => {
  const exports = await readExports()

  const reached = await collectReachedFiles(
    join(agentDirectory, "index.ts"),
    exports,
  )

  const bareSpecifiers = new Set<string>()

  for (const file of reached) {
    for (const specifier of await getImports(file)) {
      if (!specifier.startsWith(".")) {
        bareSpecifiers.add(specifier)
      }
    }
  }

  expect([...bareSpecifiers]).toEqual([])

  // And it stays out of the framework bindings' directories.
  expect(
    reached
      .map((file) => relative(packageDirectory, file))
      .filter(
        (file) =>
          !file.startsWith("src/agent/") &&
          !file.startsWith("src/core/"),
      ),
  ).toEqual([])
})
