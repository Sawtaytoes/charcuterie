/**
 * The bridge is opt-in at the bundle level, too: no other entry point
 * of `@charcuterie/logic` reaches `src/agent/`, so an app that never
 * imports `@charcuterie/logic/agent` ships none of it, and today's
 * consumers' bundles are unchanged.
 *
 * Walks every file each `package.json` export reaches through relative
 * imports, type-only imports included, so even a type cannot thread
 * the engine into another entry. `sourceRules.test.ts` in `ui` pins
 * what each entry reaches by bare specifier; this pins the one
 * directory no other entry may reach.
 */

import { readFile } from "node:fs/promises"
import { dirname, join, relative, resolve } from "node:path"
import { fileURLToPath } from "node:url"

import ts from "typescript"
import { expect, test } from "vitest"

const packageDirectory = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "../..",
)

const agentDirectory = join(packageDirectory, "src/agent")

type ExportTarget = string | { source?: string }

const getEntrySources = async () => {
  const manifest = JSON.parse(
    await readFile(
      join(packageDirectory, "package.json"),
      "utf8",
    ),
  ) as { exports: Record<string, ExportTarget> }

  return Object.entries(manifest.exports).flatMap(
    ([name, target]) =>
      typeof target === "object" && target.source
        ? [
            {
              name,
              source: join(packageDirectory, target.source),
            },
          ]
        : [],
  )
}

const collectReachedFiles = async (entryFile: string) => {
  const visited = new Set<string>()

  const visit = async (file: string) => {
    if (visited.has(file)) {
      return
    }

    visited.add(file)

    // The compiler's own pre-pass: every import, `export … from`, and
    // dynamic import, with comments and strings already ignored.
    const { importedFiles } = ts.preProcessFile(
      await readFile(file, "utf8"),
      true,
      true,
    )

    for (const { fileName } of importedFiles) {
      if (
        fileName.startsWith(".") &&
        !fileName.endsWith(".css")
      ) {
        await visit(resolve(dirname(file), fileName))
      }
    }
  }

  await visit(entryFile)

  return [...visited]
}

test("the agent entry exists, and is the only entry that reaches src/agent", async () => {
  const entries = await getEntrySources()

  expect(entries.map(({ name }) => name)).toContain(
    "./agent",
  )

  for (const { name, source } of entries) {
    if (name === "./agent" || name.startsWith("./agent/")) {
      continue
    }

    const reachingAgent = (
      await collectReachedFiles(source)
    )
      .filter((file) =>
        file.startsWith(`${agentDirectory}/`),
      )
      .map((file) => relative(packageDirectory, file))

    expect({ entryPoint: name, reachingAgent }).toEqual({
      entryPoint: name,
      reachingAgent: [],
    })
  }
})

test("the agent engine reaches no package: no React, no Preact, no DOM library", async () => {
  const reached = await collectReachedFiles(
    join(agentDirectory, "index.ts"),
  )

  const bareSpecifiers = new Set<string>()

  for (const file of reached) {
    const { importedFiles } = ts.preProcessFile(
      await readFile(file, "utf8"),
      true,
      true,
    )

    for (const { fileName } of importedFiles) {
      if (!fileName.startsWith(".")) {
        bareSpecifiers.add(fileName)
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
