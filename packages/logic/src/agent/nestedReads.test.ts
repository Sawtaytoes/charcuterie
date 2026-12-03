/**
 * A read started inside another read is refused, on any registry. It
 * calls nothing, and returns no entries or a fixed error.
 */

import { expect, test } from "vitest"

import {
  createAgentBridge,
  NESTED_READ_ERROR,
} from "./createAgentBridge.ts"
import { createAgentRegistry } from "./createAgentRegistry.ts"
import type {
  AgentBridge,
  AgentEntryDescriptor,
  AgentOutputEntry,
  AgentQueryResult,
} from "./types.ts"

const describe = (
  overrides: Partial<AgentEntryDescriptor> &
    Pick<AgentEntryDescriptor, "kind">,
): AgentEntryDescriptor => ({
  component: "Fake",
  ownership: "component",
  ...overrides,
})

/** A bridge on its own registry whose every callback is counted. */
const createCountedBridge = () => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  const counts = { calls: 0 }

  const count =
    <Value>(value: Value) =>
    () => {
      counts.calls += 1

      return value
    }

  registry.register(
    describe({
      getDescription: count("Other description"),
      getElement: count(null),
      kind: "text",
      label: "Other",
      read: count("other-value"),
    }),
  )

  return { bridge: createAgentBridge(registry), counts }
}

type NestedReads = {
  query: Promise<AgentQueryResult>
  snapshot: readonly AgentOutputEntry[]
}

const readNested = (bridge: AgentBridge): NestedReads => ({
  query: bridge.query({ kind: "text" }),
  snapshot: bridge.snapshot(),
})

test("a read started from a descriptor callback is refused, on another registry too, and calls nothing", async () => {
  const other = createCountedBridge()

  const registry = createAgentRegistry({
    generation: "test",
  })

  const nested: NestedReads[] = []

  registry.register(
    describe({
      kind: "text",
      label: "Notes",
      read: () => {
        nested.push(readNested(other.bridge))

        return "notes-value"
      },
    }),
  )

  expect(
    createAgentBridge(registry).snapshot(),
  ).toMatchObject([
    { label: "Notes", value: "notes-value" },
  ])

  expect(nested).toHaveLength(1)

  expect(nested[0]?.snapshot).toEqual([])

  expect(await nested[0]?.query).toEqual({
    error: NESTED_READ_ERROR,
  })

  expect(other.counts.calls).toBe(0)

  // Outside a read, the same bridge reads as usual.
  expect(other.bridge.snapshot()).toMatchObject([
    { label: "Other", value: "other-value" },
  ])
})

test("a read started from canRead is refused, on the same bridge", async () => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  let reads = 0

  registry.register(
    describe({
      kind: "text",
      label: "Notes",
      read: () => {
        reads += 1

        return "notes-value"
      },
    }),
  )

  const nested: NestedReads[] = []

  let isNestedReadStarted = false

  const bridge: AgentBridge = createAgentBridge(registry, {
    canRead: () => {
      // Once, so a nested read that is not refused cannot recurse.
      if (!isNestedReadStarted) {
        isNestedReadStarted = true

        nested.push(readNested(bridge))
      }

      return true
    },
  })

  expect(bridge.snapshot()).toMatchObject([
    { value: "notes-value" },
  ])

  // The outer read's own call, and none from the nested reads.
  expect(reads).toBe(1)

  expect(nested[0]?.snapshot).toEqual([])

  expect(await nested[0]?.query).toEqual({
    error: NESTED_READ_ERROR,
  })
})
