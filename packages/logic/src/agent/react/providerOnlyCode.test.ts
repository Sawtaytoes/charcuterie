/**
 * The seam's size, as a module graph. A `ui` component registers
 * through `useAgentEntry`, `useAgentEntryNode`, `AgentOwnedPlaceScope`,
 * `readAgentName`, the element tracking, and `useAgentControl` (phase
 * 5b), and renders `AgentRowScope` after `useAgentRegistry` finds a
 * provider (phase 5d), so an app that renders no
 * provider ships every module those reach. The work a provider needs,
 * such as the live descriptor, the node bookkeeping, the place and row
 * scopes, and the element maps, is reached only from `AgentRegistryProvider`,
 * which brings it on the scope it makes, so a page with no provider
 * never loads it.
 *
 * Only value imports count: a type import adds no byte to a bundle.
 * Phase 4's seam put all of it in every `ui` consumer's bundle; the
 * phase 5a size pass moved it behind the provider.
 */

import { readFile } from "node:fs/promises"
import { dirname, join, relative, resolve } from "node:path"
import { fileURLToPath } from "node:url"

import ts from "typescript"
import { expect, test } from "vitest"

const reactDirectory = dirname(
  fileURLToPath(import.meta.url),
)

const agentDirectory = resolve(reactDirectory, "..")

/** Each relative module a file imports for a value, not a type only. */
const getValueImports = async (file: string) => {
  const source = ts.createSourceFile(
    file,
    await readFile(file, "utf8"),
    ts.ScriptTarget.Latest,
  )

  return source.statements.flatMap((statement) => {
    if (
      ts.isImportDeclaration(statement) &&
      ts.isStringLiteral(statement.moduleSpecifier)
    ) {
      const clause = statement.importClause

      const isTypeOnly =
        clause !== undefined &&
        (clause.isTypeOnly ||
          (clause.name === undefined &&
            clause.namedBindings !== undefined &&
            ts.isNamedImports(clause.namedBindings) &&
            clause.namedBindings.elements.every(
              (element) => element.isTypeOnly,
            )))

      return isTypeOnly
        ? []
        : [statement.moduleSpecifier.text]
    }

    if (
      ts.isExportDeclaration(statement) &&
      !statement.isTypeOnly &&
      statement.moduleSpecifier &&
      ts.isStringLiteral(statement.moduleSpecifier)
    ) {
      return [statement.moduleSpecifier.text]
    }

    return []
  })
}

/** Every module `entries` reach through value imports, by path. */
const collectValueGraph = async (
  entries: readonly string[],
) => {
  const visited = new Set<string>()

  const visit = async (file: string) => {
    if (visited.has(file)) {
      return
    }

    visited.add(file)

    for (const specifier of await getValueImports(file)) {
      if (specifier.startsWith(".")) {
        await visit(resolve(dirname(file), specifier))
      }
    }
  }

  for (const entry of entries) {
    await visit(join(reactDirectory, entry))
  }

  return [...visited]
    .map((file) => relative(agentDirectory, file))
    .sort()
}

/** What a `ui` component imports from the seam, by the module it sits in. */
const COMPONENT_ENTRIES = [
  "useAgentEntry.ts",
  "useAgentControl.ts",
  "AgentOwnedPlaceScope.ts",
  "AgentRowScope.ts",
  "useAgentRegistry.ts",
  "agentElements.ts",
  "../nameReader.ts",
]

test("a component's registration reaches only the lean modules, so a page with no provider ships no provider code", async () => {
  expect(
    await collectValueGraph(COMPONENT_ENTRIES),
  ).toEqual([
    "nameReader.ts",
    "react/AgentOwnedPlaceScope.ts",
    "react/AgentRowScope.ts",
    "react/AgentScopeContext.ts",
    "react/agentElements.ts",
    "react/useAgentControl.ts",
    "react/useAgentEntry.ts",
    "react/useAgentRegistry.ts",
    "react/useSeamEffects.ts",
  ])
})

test("the provider brings the live descriptor, the node bookkeeping, the place and row scopes, the element store, and the controls' DOM reads", async () => {
  const reached = await collectValueGraph([
    "AgentRegistryProvider.ts",
  ])

  for (const file of [
    "descriptorKeys.ts",
    "react/agentElementStore.ts",
    "react/controlTracking.ts",
    "react/elementTracking.ts",
    "react/liveDescriptor.ts",
    "react/providedSeam.ts",
    "react/usePlaceScope.ts",
    "react/useScopeNode.ts",
  ]) {
    expect(reached).toContain(file)
  }
})
