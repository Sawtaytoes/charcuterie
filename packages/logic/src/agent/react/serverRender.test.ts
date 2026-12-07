/**
 * A server render registers nothing: registration happens in effects,
 * which `renderToString` never runs. This is what keeps Satori and
 * server renders free of the bridge — the design's phase 3 test.
 */

import { createElement } from "react"
import { renderToString } from "react-dom/server"
import { expect, test } from "vitest"

import { createAgentBridge } from "../createAgentBridge.ts"
import { createAgentRegistry } from "../createAgentRegistry.ts"
import type { AgentNode } from "../types.ts"
import {
  AgentCompositeScope,
  AgentOwnedPlaceScope,
  AgentPlaceScope,
  AgentRegion,
  AgentRegistryProvider,
  AgentRowScope,
  trackAgentControlPart,
  useAgentControl,
  useAgentEntry,
  useAgentEntryNode,
  useBuiltAgentEntryNode,
} from "./index.ts"

const Field = ({ label }: { label: string }) => {
  useAgentEntry({
    component: "Field",
    kind: "text",
    label,
    ownership: "dom",
    read: () => "",
  })

  return createElement("input", { "aria-label": label })
}

/** A DOM-owned control with an error part, as `Field` renders one. */
const Control = ({ label }: { label: string }) => {
  const ref = useAgentControl<HTMLInputElement>(
    undefined,
    "Field",
    "text",
  )

  return createElement(
    "div",
    null,
    createElement("input", { "aria-label": label, ref }),
    createElement(
      "p",
      { ref: trackAgentControlPart(ref, "error") },
      "Required",
    ),
  )
}

const page = createElement(
  AgentPlaceScope,
  { label: "Settings" },
  createElement(Field, { label: "Name" }),
  createElement(
    AgentRegion,
    { isHidden: true },
    createElement(Field, { label: "Recovery code" }),
  ),
  createElement(
    AgentRowScope,
    { rowKey: "sam", rowLabel: "Sam Rivera" },
    createElement(Field, { label: "Role" }),
  ),
  createElement(
    AgentCompositeScope,
    {
      descriptor: {
        component: "Picker",
        // Never read: a server render registers nothing.
        getElement: () => null,
        kind: "singlePicker",
        label: "Region",
        ownership: "caller",
      },
    },
    createElement(Field, { label: "Region trigger" }),
  ),
  createElement(Control, { label: "Display name" }),
)

test("a server render with the provider registers nothing and issues no ref", () => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  const html = renderToString(
    createElement(
      AgentRegistryProvider,
      { registry },
      page,
    ),
  )

  // The region's marks still render, for the DOM route.
  expect(html).toContain('data-agent-hidden=""')

  expect(createAgentBridge(registry).snapshot()).toEqual([])

  // No ref was issued during the render: the first is still c1.
  expect(
    registry.register({
      component: "Probe",
      kind: "button",
      ownership: "dom",
    }).ref,
  ).toBe("testc1")
})

test("without the provider, the same tree renders, and nothing can register", () => {
  expect(renderToString(page)).toContain(
    'aria-label="Name"',
  )
})

const OWNER = {
  component: "Tabs",
  kind: "singlePicker",
  label: "Sections",
  ownership: "component",
} as const

/** A place its owner renders, as `Tabs` renders a panel. */
const renderOwnedPlace = (owner: AgentNode | null) =>
  createElement(
    AgentOwnedPlaceScope,
    { getLabel: () => "Billing", owner },
    createElement(Field, { label: "Card number" }),
  )

const NodeOwner = () =>
  renderOwnedPlace(useAgentEntryNode(OWNER))

const BuiltNodeOwner = () =>
  renderOwnedPlace(useBuiltAgentEntryNode(() => OWNER))

// React's development server renderer seals the objects `useRef`
// returns, so the seam must keep an entry's node off its ref.
test("inside a provider, the development server renderer renders an entry that keeps a node, and nothing registers", () => {
  expect(process.env.NODE_ENV).not.toBe("production")

  const registry = createAgentRegistry({
    generation: "test",
  })

  const html = renderToString(
    createElement(
      AgentRegistryProvider,
      { registry },
      createElement(NodeOwner),
      createElement(BuiltNodeOwner),
    ),
  )

  expect(html).toContain("Card number")

  expect(createAgentBridge(registry).snapshot()).toEqual([])
})
