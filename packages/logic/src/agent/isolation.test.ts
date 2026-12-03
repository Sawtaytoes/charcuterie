/**
 * The bridge is opt-in at the bundle level, too: nothing else in
 * `@charcuterie/logic` reaches `src/agent/` — the engine at `./agent`
 * and the React seam at `./agent/react` — so an app that never
 * imports `@charcuterie/logic/agent` ships none of it, and today's
 * consumers' bundles are unchanged.
 *
 * The `./src/<directory>/*` exports make every shipped source file
 * outside `src/agent/` an entry point, so the walk starts from
 * **every** file the package ships, as `pnpm pack` lists them, not
 * only the named exports. It follows relative imports and the package's own
 * name (`@charcuterie/logic/...`), type-only imports included, so
 * neither a type nor a self-import can thread the engine into another
 * entry. `sourceRules.test.ts` in `ui` pins what each entry reaches by
 * bare specifier; this pins the one directory nothing else may reach.
 */

import { execFileSync } from "node:child_process"
import { readFile } from "node:fs/promises"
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
 * the file a pattern export maps it to, longest prefix first, as Node
 * picks. `null` for a path the package refuses, which no bundler can
 * load either.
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

  const pattern = Object.entries(exports)
    .filter(
      ([key]) =>
        key.endsWith("*") &&
        subpath.startsWith(key.slice(0, -1)),
    )
    .sort(
      ([first], [second]) => second.length - first.length,
    )
    .at(0)

  if (!pattern || typeof pattern[1] !== "string") {
    return null
  }

  const [key, replacement] = pattern

  return join(
    packageDirectory,
    replacement.replace("*", subpath.slice(key.length - 1)),
  )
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

/** Every source file the package ships, as `pnpm pack` lists them. */
const getShippedSourceFiles = () =>
  (
    JSON.parse(
      execFileSync(
        "pnpm",
        ["pack", "--dry-run", "--json", "--ignore-scripts"],
        { cwd: packageDirectory, encoding: "utf8" },
      ),
    ) as { files: { path: string }[] }
  ).files
    .map(({ path }) => path)
    .filter(
      (path) =>
        path.startsWith("src/") && /\.tsx?$/.test(path),
    )
    .map((path) => join(packageDirectory, path))

test("nothing outside src/agent reaches it, through a relative import or the package's own name", async () => {
  const exports = await readExports()

  expect(Object.keys(exports)).toContain("./agent")

  const outside = getShippedSourceFiles().filter(
    (file) => !file.startsWith(`${agentDirectory}/`),
  )

  expect(outside.length).toBeGreaterThan(50)

  // The conformance harness ships, so it is walked too.
  expect(
    outside.filter((file) =>
      file.startsWith(join(sourceDirectory, "conformance")),
    ).length,
  ).toBeGreaterThan(0)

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

test("no export pattern covers the agent's internals, in any spelling, so readAgentNodes is reachable from no entry", async () => {
  const exports = await readExports()

  // The directories the package ships, from the pack listing, not
  // from the disk: a stray local folder must not count.
  const directories = [
    ...new Set(
      getShippedSourceFiles().map(
        (file) =>
          relative(sourceDirectory, file).split("/")[0] ??
          "",
      ),
    ),
  ]
    .filter((name) => name !== "agent")
    .sort()

  const patterns = Object.entries(exports)
    .filter(([key]) => key.includes("*"))
    .sort(([first], [second]) =>
      first.localeCompare(second),
    )

  // One pattern for each shipped directory but `agent`, each mapping
  // to itself, in any order in the manifest. A pattern starts with a
  // whole directory name, so no spelling of a path can match it and
  // land in `src/agent/`: Node refuses `.` and `..` segments in what a
  // pattern matches.
  expect(patterns).toEqual(
    directories.map((name) => [
      `./src/${name}/*`,
      `./src/${name}/*`,
    ]),
  )

  const require = createRequire(
    join(sourceDirectory, "index.ts"),
  )

  for (const spelling of [
    "src/agent/createAgentRegistry.ts",
    "src//agent/createAgentRegistry.ts",
    "src///agent/projection.ts",
    "src/core/../agent/projection.ts",
  ]) {
    expect(
      () => require.resolve(`${PACKAGE_NAME}/${spelling}`),
      spelling,
    ).toThrow(
      expect.objectContaining({
        code: expect.stringMatching(
          /^ERR_(PACKAGE_PATH_NOT_EXPORTED|INVALID_MODULE_SPECIFIER)$/,
        ),
      }),
    )
  }

  // Deep imports into the shipped directories still work.
  expect(
    require.resolve(
      `${PACKAGE_NAME}/src/core/createStatus.ts`,
    ),
  ).toBe(join(sourceDirectory, "core/createStatus.ts"))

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

const getBareSpecifiers = async (
  files: readonly string[],
) => {
  const bareSpecifiers = new Set<string>()

  for (const file of files) {
    for (const specifier of await getImports(file)) {
      if (!specifier.startsWith(".")) {
        bareSpecifiers.add(specifier)
      }
    }
  }

  return [...bareSpecifiers].sort()
}

test("the React seam reaches react alone and none of the engine, so the provider costs the registry only", async () => {
  const exports = await readExports()

  expect(
    resolveSelfImport(
      "@charcuterie/logic/agent/react",
      exports,
    ),
  ).toBe(join(agentDirectory, "react/index.ts"))

  const reached = await collectReachedFiles(
    join(agentDirectory, "react/index.ts"),
    exports,
  )

  expect(await getBareSpecifiers(reached)).toEqual([
    "react",
  ])

  // The engine is everything `snapshot` and `query` need. An app that
  // renders the provider loads it only when it imports `./agent`.
  const engineFiles = [
    "createAgentBridge.ts",
    "projection.ts",
    "words.ts",
  ].map((file) => join(agentDirectory, file))

  expect(
    reached.filter((file) => engineFiles.includes(file)),
  ).toEqual([])
})

test("the Preact binding still reaches no React", async () => {
  const exports = await readExports()

  const reached = await collectReachedFiles(
    join(sourceDirectory, "preact/index.ts"),
    exports,
  )

  expect(
    (await getBareSpecifiers(reached)).filter(
      (specifier) =>
        specifier === "react" ||
        specifier.startsWith("react/") ||
        specifier.startsWith("react-dom"),
    ),
  ).toEqual([])
})
