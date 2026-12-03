/**
 * Review round 5 of the React seam: a snapshot taken inside `canRead`
 * runs a whole read inside another one. A composite keeps its parts'
 * marks from its latest `getElement` call, so before the fix the
 * nested read replaced them, and the outer read merged fields its own
 * marks had dropped. The first two tests failed before the fix.
 */

import { expect, test } from "vitest"

import { createAgentBridge } from "../createAgentBridge.ts"
import { createAgentRegistry } from "../createAgentRegistry.ts"
import type {
  AgentBridge,
  AgentElement,
  AgentEntryDescriptor,
  AgentOutputEntry,
} from "../types.ts"
import { createCompositeDescriptor } from "./liveDescriptor.ts"

/** An element under one mark, or under none. */
const createElement = (
  mark: "hidden" | "none" | "secret",
): AgentElement => {
  const element: AgentElement = {
    closest: (selector) =>
      selector === `[data-agent-${mark}]` ? element : null,
    getAttribute: () => null,
  }

  return element
}

/**
 * A picker with one part that sits under `outer` on the outer read and
 * under `nested` on the read `canRead` starts. `isSameBridge` takes the
 * nested snapshot from the outer bridge, so the two reads share its
 * secret history too.
 */
const readWithNestedSnapshot = ({
  isSameBridge,
  nested,
  outer,
}: {
  isSameBridge: boolean
  nested: AgentElement
  outer: AgentElement
}) => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  let depth = 0

  const part: AgentEntryDescriptor = {
    component: "Listbox",
    getDescription: () => "Private description",
    getElement: () => (depth === 0 ? outer : nested),
    kind: "button",
    ownership: "dom",
  }

  registry.register(
    createCompositeDescriptor(
      () => ({
        component: "Picker",
        getElement: () => createElement("none"),
        kind: "singlePicker",
        label: "Region",
        ownership: "caller",
        read: () => "region-value",
      }),
      () => [part],
    ),
  )

  const nestedSnapshots: (readonly AgentOutputEntry[])[] =
    []

  let nestedBridge: AgentBridge | undefined

  const outerBridge = createAgentBridge(registry, {
    canRead: () => {
      if (depth === 0) {
        depth += 1

        nestedSnapshots.push(
          (nestedBridge ?? outerBridge).snapshot(),
        )

        depth -= 1
      }

      return true
    },
  })

  nestedBridge = isSameBridge
    ? undefined
    : createAgentBridge(registry)

  const outerSnapshot = outerBridge.snapshot()

  return { nestedSnapshots, outerSnapshot }
}

test("a part hidden on the outer read stays out of it, though a nested read shows it", () => {
  const { nestedSnapshots, outerSnapshot } =
    readWithNestedSnapshot({
      isSameBridge: true,
      nested: createElement("none"),
      outer: createElement("hidden"),
    })

  // The nested read is right to show it: there, nothing hides it.
  expect(nestedSnapshots).toMatchObject([
    [{ description: "Private description" }],
  ])

  expect(outerSnapshot).toMatchObject([
    { label: "Region", value: "region-value" },
  ])

  expect(JSON.stringify(outerSnapshot)).not.toContain(
    "Private description",
  )
})

test("a part hidden on the outer read and secret on a nested read stays out of the outer read", () => {
  const { nestedSnapshots, outerSnapshot } =
    readWithNestedSnapshot({
      isSameBridge: false,
      nested: createElement("secret"),
      outer: createElement("hidden"),
    })

  expect(nestedSnapshots).toMatchObject([
    [{ isSecret: true, value: "[redacted]" }],
  ])

  expect(JSON.stringify(nestedSnapshots)).not.toContain(
    "Private description",
  )

  expect(JSON.stringify(outerSnapshot)).not.toContain(
    "Private description",
  )
})

test("a part visible on the outer read and secret on a nested read: each read answers from its own marks", () => {
  // Passed before the fix as well. The outer read classified the
  // entry before `canRead` ran, from marks that showed the part, so it
  // shows the part's fields; the nested read redacts the entry.
  const { nestedSnapshots, outerSnapshot } =
    readWithNestedSnapshot({
      isSameBridge: true,
      nested: createElement("secret"),
      outer: createElement("none"),
    })

  expect(nestedSnapshots).toMatchObject([
    [{ isSecret: true, value: "[redacted]" }],
  ])

  expect(JSON.stringify(nestedSnapshots)).not.toContain(
    "Private description",
  )

  expect(outerSnapshot).toMatchObject([
    {
      description: "Private description",
      value: "region-value",
    },
  ])
})
