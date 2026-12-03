/**
 * Every descriptor property is read once per read: a getter that
 * answers differently each time cannot give one check one answer and
 * the next another.
 */

import { expect, test } from "vitest"

import { createAgentBridge } from "./createAgentBridge.ts"
import { createAgentRegistry } from "./createAgentRegistry.ts"
import { agentDescriptorKeys } from "./descriptorKeys.ts"
import type { AgentEntryDescriptor } from "./types.ts"

/** `values` behind counted getters, one count for each property. */
const withCountedGetters = <Value extends object>(
  values: Value,
) => {
  const counts: Record<string, number> = {}

  const counted = {}

  for (const [key, value] of Object.entries(values)) {
    counts[key] = 0

    Object.defineProperty(counted, key, {
      enumerable: true,
      get: () => {
        counts[key] = (counts[key] ?? 0) + 1

        return value
      },
    })
  }

  return { counted: counted as Value, counts }
}

const EVERY_FIELD = {
  component: "Fake",
  getChoices: () => [{ label: "Draft", value: "draft" }],
  getDescription: () => "What the status means",
  getElement: () => null,
  getError: () => "Pick a status",
  getHasError: () => true,
  getIsDisabled: () => false,
  getIsReadOnly: () => false,
  getLabel: () => "Status",
  getRange: () => ({}),
  getTransitions: () => ({ draft: ["done"] }),
  hasOpener: false,
  isClearable: false,
  isMovable: true,
  isSecret: false,
  kind: "status",
  label: "Status",
  ownership: "component",
  read: () => "draft",
} satisfies Required<AgentEntryDescriptor>

test("the engine reads each of an entry's properties once", () => {
  // Every property is set, so a key the type adds must be added here.
  expect(Object.keys(EVERY_FIELD).sort()).toEqual(
    [...agentDescriptorKeys].sort(),
  )

  const registry = createAgentRegistry({
    generation: "test",
  })

  const { counted, counts } =
    withCountedGetters(EVERY_FIELD)

  registry.register(counted)

  expect(
    createAgentBridge(registry).snapshot(),
  ).toHaveLength(1)

  expect(counts).toEqual(
    Object.fromEntries(
      agentDescriptorKeys.map((key) => [key, 1]),
    ),
  )
})

test("the engine reads a place's label and a row's fields once, however many entries they hold", () => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  const place = withCountedGetters({ label: "Settings" })

  const row = withCountedGetters({
    rowKey: "row-1",
    rowLabel: "First row",
  })

  const settings = registry.registerPlace(place.counted)

  const firstRow = registry.registerRow(row.counted, {
    parent: settings.node,
  })

  for (const label of ["Save", "Reset", "Export"]) {
    registry.register(
      {
        component: "Fake",
        kind: "button",
        label,
        ownership: "component",
      },
      { parent: firstRow.node },
    )
  }

  expect(
    createAgentBridge(registry).snapshot(),
  ).toHaveLength(3)

  expect(place.counts).toEqual({ label: 1 })

  expect(row.counts).toEqual({ rowKey: 1, rowLabel: 1 })
})
