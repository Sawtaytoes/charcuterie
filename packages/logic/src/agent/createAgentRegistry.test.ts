/**
 * The registry's seam-facing half: identities made before they
 * register, and regions. The React seam needs both, because a child's
 * effects run before its parent's.
 */

import { expect, test } from "vitest"

import { createAgentBridge } from "./createAgentBridge.ts"
import { createAgentRegistry } from "./createAgentRegistry.ts"
import type { AgentEntryDescriptor } from "./types.ts"

const describe = (label: string): AgentEntryDescriptor => ({
  component: "Fake",
  kind: "button",
  label,
  ownership: "component",
})

const getLabels = (
  registry: ReturnType<typeof createAgentRegistry>,
) =>
  createAgentBridge(registry)
    .snapshot()
    .map((entry) =>
      "label" in entry ? entry.label : entry.ref,
    )

test("a child registered before its parent is left out until the parent registers, then sits in its place", () => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  const placeNode = registry.createNode()

  registry.register(describe("Deploy failures"), {
    parent: placeNode,
  })

  expect(getLabels(registry)).toEqual([])

  registry.registerPlace(
    { getIsShown: () => false, label: "Email" },
    { node: placeNode },
  )

  expect(
    createAgentBridge(registry).snapshot(),
  ).toMatchObject([
    { label: "Deploy failures", place: "Email" },
  ])
})

test("a node registers once at a time, only in the registry that made it, and again after release", () => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  const other = createAgentRegistry({ generation: "othr" })

  const node = registry.createNode()

  expect(() =>
    other.registerPlace({ label: "Elsewhere" }, { node }),
  ).toThrow("was not made by this registry")

  expect(() =>
    registry.registerPlace(
      { label: "Elsewhere" },
      { node: { nodeId: 1 } },
    ),
  ).toThrow("was not made by this registry")

  const first = registry.registerPlace(
    { label: "First" },
    { node },
  )

  expect(() =>
    registry.registerPlace({ label: "Second" }, { node }),
  ).toThrow("is already registered")

  registry.register(describe("Child"), { parent: node })

  first.release()

  const second = registry.registerPlace(
    { label: "Second" },
    { node },
  )

  // The first registration's release is spent; it cannot remove the
  // second one, which reuses the identity.
  first.release()

  expect(
    createAgentBridge(registry).snapshot(),
  ).toMatchObject([{ label: "Child" }])

  second.release()

  expect(getLabels(registry)).toEqual([])
})

test("a region's marks reach entries under it through the logical chain, and are never a place", () => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  const place = registry.registerPlace({ label: "Billing" })

  const hidden = registry.registerRegion(
    {},
    { marks: { isHidden: true }, parent: place.node },
  )

  const secret = registry.registerRegion(
    {},
    { marks: { isSecret: true }, parent: place.node },
  )

  registry.register(describe("Rotate key"), {
    parent: hidden.node,
  })

  registry.register(
    {
      ...describe("Card number"),
      kind: "text",
      read: () => "4242424242424242",
    },
    { parent: secret.node },
  )

  expect(createAgentBridge(registry).snapshot()).toEqual([
    {
      actions: ["setValue", "clear"],
      component: "Fake",
      isSecret: true,
      kind: "text",
      label: "Card number",
      ref: "testc2",
      value: "[redacted]",
    },
  ])
})
