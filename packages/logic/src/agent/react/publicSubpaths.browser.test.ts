/**
 * The two public subpaths, as an app imports them: the registry comes
 * from `@charcuterie/logic/agent/react`, and the bridge that reads it
 * from `@charcuterie/logic/agent`. They resolve through the package's
 * `exports` to the built files, so this proves the shipped bundles
 * share one registry, which the source-path tests cannot show.
 */

import { createAgentBridge } from "@charcuterie/logic/agent"
import {
  AgentPlaceScope,
  AgentRegistryProvider,
  createAgentRegistry,
  useAgentEntry,
} from "@charcuterie/logic/agent/react"
import { act, createElement } from "react"
import { createRoot } from "react-dom/client"
import { expect, test } from "vitest"

;(
  globalThis as unknown as Record<string, boolean>
).IS_REACT_ACT_ENVIRONMENT = true

const Save = () => {
  useAgentEntry({
    component: "Button",
    kind: "button",
    label: "Save",
    ownership: "dom",
  })

  return createElement("button", { type: "button" }, "Save")
}

test("a registry from agent/react is read by a bridge from agent", async () => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  const container = document.createElement("div")

  document.body.append(container)

  const root = createRoot(container)

  await act(async () => {
    root.render(
      createElement(
        AgentRegistryProvider,
        { registry },
        createElement(
          AgentPlaceScope,
          { getIsShown: () => false, label: "Settings" },
          createElement(Save),
        ),
      ),
    )
  })

  expect(createAgentBridge(registry).snapshot()).toEqual([
    {
      actions: ["press"],
      component: "Button",
      isShown: false,
      kind: "button",
      label: "Save",
      place: "Settings",
      ref: "testc1",
    },
  ])

  await act(async () => {
    root.unmount()
  })

  container.remove()

  expect(createAgentBridge(registry).snapshot()).toEqual([])
})
