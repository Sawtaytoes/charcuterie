/**
 * Marks follow the composed tree, as names do: a mark on a wrapper
 * around the slot an element is assigned to covers the element, and
 * so everything the element's entry owns. A closed root's slots are
 * found through the roots a region names.
 */

import { afterEach, expect, test } from "vitest"

import { createAgentBridge } from "./createAgentBridge.ts"
import { createAgentRegistry } from "./createAgentRegistry.ts"

afterEach(() => {
  document.body.replaceChildren()
})

/** A host whose shadow tree hides its slot, and a light-DOM button in it. */
const mountSlotted = (mode: ShadowRootMode) => {
  const host = document.body.appendChild(
    document.createElement("div"),
  )

  const root = host.attachShadow({ mode })

  root.innerHTML = `<div data-agent-hidden><slot></slot></div>`

  const button = host.appendChild(
    document.createElement("button"),
  )

  button.textContent = "Billing"

  return { button, root }
}

/** A `Tabs` on `button`, owning a panel with a field, under `parent`. */
const registerTabs = (
  registry: ReturnType<typeof createAgentRegistry>,
  button: Element,
  parent: Parameters<typeof registry.register>[1] = {},
) => {
  const node = registry.createNode()

  const panel = registry.registerPlace(
    { label: "Billing" },
    { parent: node },
  )

  registry.register(
    {
      component: "Field",
      kind: "text",
      label: "Card number",
      ownership: "dom",
      read: () => "4242",
    },
    { parent: panel.node },
  )

  registry.register(
    {
      component: "Tabs",
      getChoices: () => [
        { label: "Billing", value: "billing" },
      ],
      getElement: () => button,
      kind: "singlePicker",
      label: "Sections",
      ownership: "component",
      read: () => "billing",
    },
    { ...parent, node },
  )
}

test("a hidden wrapper around an element's slot hides its entry and what it owns", () => {
  const { button } = mountSlotted("open")

  const registry = createAgentRegistry({
    generation: "test",
  })

  registerTabs(registry, button)

  const output = JSON.stringify(
    createAgentBridge(registry).snapshot(),
  )

  expect(output).toBe("[]")
})

test("a closed root's hidden wrapper counts once a region names the root", () => {
  const { button, root } = mountSlotted("closed")

  const unnamed = createAgentRegistry({
    generation: "test",
  })

  registerTabs(unnamed, button)

  // Code outside a closed root cannot see in, so nothing hides it.
  expect(createAgentBridge(unnamed).snapshot()).not.toEqual(
    [],
  )

  const named = createAgentRegistry({
    generation: "test",
  })

  const region = named.registerRegion({
    getShadowRoots: () => [root],
  })

  registerTabs(named, button, { parent: region.node })

  expect(createAgentBridge(named).snapshot()).toEqual([])
})
