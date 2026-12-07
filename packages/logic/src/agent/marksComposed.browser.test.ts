/**
 * Marks follow the composed tree, as names do: a mark on a wrapper
 * around the slot an element is assigned to covers the element, and
 * so everything the element's entry owns. A closed root's slots are
 * found through the roots a region names.
 */

import { afterEach, expect, test } from "vitest"

import { createAgentBridge } from "./createAgentBridge.ts"
import { createAgentRegistry } from "./createAgentRegistry.ts"
import { createCompositeDescriptor } from "./react/liveDescriptor.ts"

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

test("a composite's part in a closed root's hidden slot gives nothing once a region names the root", () => {
  const { button: hiddenPart, root } =
    mountSlotted("closed")

  const shownPart = document.body.appendChild(
    document.createElement("button"),
  )

  const registry = createAgentRegistry({
    generation: "test",
  })

  const region = registry.registerRegion({
    getShadowRoots: () => [root],
  })

  registry.register(
    createCompositeDescriptor(
      () => ({
        component: "Picker",
        getElement: () => shownPart,
        kind: "singlePicker",
        label: "Region",
        ownership: "component",
      }),
      () => [
        {
          component: "Listbox",
          getElement: () => hiddenPart,
          kind: "singlePicker",
          ownership: "component",
          read: () => "hidden-part-token",
        },
        {
          component: "Listbox",
          getElement: () => shownPart,
          kind: "singlePicker",
          ownership: "component",
          read: () => "eu",
        },
      ],
    ),
    { parent: region.node },
  )

  const output = JSON.stringify(
    createAgentBridge(registry).snapshot(),
  )

  expect(output).toContain('"value":"eu"')

  expect(output).not.toMatch(/hidden-part-token/)
})

test("a region's roots are read first in a read, before any other callback, and once more at its end, and a throw withholds what is under it", () => {
  const { button, root } = mountSlotted("closed")

  root.innerHTML = "<slot></slot>"

  const calls: string[] = []

  let isFailing = false

  const registry = createAgentRegistry({
    generation: "test",
  })

  const region = registry.registerRegion({
    getShadowRoots: () => {
      calls.push("roots")

      if (isFailing) {
        throw new Error("unknown")
      }

      return [root]
    },
  })

  registry.register({
    component: "Field",
    kind: "text",
    label: "Outside",
    ownership: "dom",
    read: () => {
      calls.push("outside.read")

      return "kept"
    },
  })

  registry.register(
    {
      component: "Field",
      getElement: () => button,
      kind: "text",
      label: "Inside",
      ownership: "dom",
      read: () => {
        calls.push("inside.read")

        return "kept"
      },
    },
    { parent: region.node },
  )

  const bridge = createAgentBridge(registry)

  expect(bridge.snapshot()).toMatchObject([
    { label: "Outside" },
    { label: "Inside" },
  ])

  // The last asks whether the region's roots changed during the read.
  expect(calls).toEqual([
    "roots",
    "outside.read",
    "inside.read",
    "roots",
  ])

  isFailing = true

  expect(bridge.snapshot()).toMatchObject([
    { label: "Outside" },
  ])

  expect(bridge.snapshot()).toHaveLength(1)
})

test("roots that hold anything but a shadow root withhold what is under the region", () => {
  const { button } = mountSlotted("open")

  button
    .closest("div")
    ?.shadowRoot?.replaceChildren(
      document.createElement("slot"),
    )

  const registry = createAgentRegistry({
    generation: "test",
  })

  const region = registry.registerRegion({
    getShadowRoots: () =>
      [
        document.createElement("div"),
      ] as unknown as ShadowRoot[],
  })

  registerTabs(registry, button, { parent: region.node })

  expect(createAgentBridge(registry).snapshot()).toEqual([])
})

test("an element no slot renders is hidden, with what its entry owns", () => {
  const host = document.body.appendChild(
    document.createElement("div"),
  )

  host.attachShadow({
    mode: "open",
  }).innerHTML = `<slot name="other"></slot>`

  const button = host.appendChild(
    document.createElement("button"),
  )

  const registry = createAgentRegistry({
    generation: "test",
  })

  registerTabs(registry, button)

  expect(createAgentBridge(registry).snapshot()).toEqual([])
})

test("a DOM element's hiding is decided by the composed tree alone, not by its own closest()", () => {
  // A custom element whose own `closest` claims a hidden mark it does
  // not have. Only a structural adapter, which has no composed tree,
  // is judged by `closest`.
  class ClaimsHidden extends HTMLElement {
    override closest(selectors: string): Element | null {
      return selectors.includes("data-agent-hidden")
        ? this
        : super.closest(selectors)
    }
  }

  if (!customElements.get("x-claims-hidden")) {
    customElements.define("x-claims-hidden", ClaimsHidden)
  }

  const button = document.body.appendChild(
    document.createElement("x-claims-hidden"),
  )

  button.textContent = "Billing"

  const registry = createAgentRegistry({
    generation: "test",
  })

  registerTabs(registry, button)

  expect(
    createAgentBridge(registry).snapshot(),
  ).toMatchObject([
    { label: "Card number" },
    { label: "Sections" },
  ])
})
