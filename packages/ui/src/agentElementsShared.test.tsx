/**
 * The functions `@charcuterie/ui` 4.32.0 exported from
 * `src/agentNames.ts` and the stock controls share one element store,
 * as they did in 4.32.0: the old `requireAgentElement` finds the panel
 * a stock `Tabs` attaches, and the seam finds an element the old
 * `trackAgentElement` attaches. An app that deep-imports the controls
 * from `./src/*` may use both.
 *
 * Neither test mocks a module. The `Tabs` node is the one the provider's
 * registry registers it with: a `vi.mock` of the seam did not always
 * apply on a cold Vite cache, which left the node `undefined`.
 */

import type { AgentNode } from "@charcuterie/logic/agent/react"
import {
  AgentRegistryProvider,
  createAgentRegistry,
  requireAgentElement as requireSeamElement,
} from "@charcuterie/logic/agent/react"
import type { ReactNode } from "react"
import { act } from "react"
import { createRoot } from "react-dom/client"
import { expect, test } from "vitest"

import {
  requireAgentElement as requireLegacyElement,
  trackAgentElement as trackLegacyElement,
} from "./agentNames.ts"
import { Tabs } from "./Tabs/Tabs.tsx"

;(
  globalThis as unknown as Record<string, boolean>
).IS_REACT_ACT_ENVIRONMENT = true

/**
 * A registry that keeps the node each `Tabs` entry registers with, as
 * the provider hands it over: the entry's own node, made in render.
 */
const createTabsRegistry = () => {
  const registry = createAgentRegistry()

  const nodes: AgentNode[] = []

  const register = registry.register

  registry.register = (
    descriptor,
    options,
  ): ReturnType<typeof register> => {
    if (descriptor.component === "Tabs" && options?.node) {
      nodes.push(options.node)
    }

    return register(descriptor, options)
  }

  return { nodes, registry }
}

const render = async (element: ReactNode) => {
  const container = document.createElement("div")

  document.body.append(container)

  const root = createRoot(container)

  await act(async () => {
    root.render(element)
  })

  return {
    container,
    unmount: async () => {
      await act(async () => {
        root.unmount()
      })

      container.remove()
    },
  }
}

test("the old requireAgentElement finds the panel a stock Tabs attaches", async () => {
  const { nodes, registry } = createTabsRegistry()

  const view = await render(
    <AgentRegistryProvider registry={registry}>
      <Tabs
        label="Bay 3"
        tabs={[
          {
            content: <p>Settings</p>,
            key: "settings",
            label: "Settings",
          },
          { content: <p>Log</p>, key: "log", label: "Log" },
        ]}
      />
    </AgentRegistryProvider>,
  )

  // One `Tabs`, registered once.
  expect(nodes).toHaveLength(1)

  const [node] = nodes

  if (!node) {
    throw new Error("The Tabs registered no node")
  }

  const panel = view.container.querySelector(
    '[role="tabpanel"]',
  )

  // The panel's id is the instance's id, then its index.
  const instanceId =
    panel?.id.replace(/-panel-0$/, "") ?? ""

  expect(
    requireLegacyElement(node, instanceId, "settings"),
  ).toBe(panel)

  await view.unmount()

  expect(() =>
    requireLegacyElement(node, instanceId, "settings"),
  ).toThrow("A tracked element is missing.")
})

test("the seam finds an element the old trackAgentElement attaches", async () => {
  // A provider has rendered, so the seam's tracking is installed.
  const view = await render(<AgentRegistryProvider />)

  const node = createAgentRegistry().createNode()

  const element = document.createElement("section")

  const release = trackLegacyElement(
    node,
    "one",
    "panel",
  )(element)

  expect(requireSeamElement(node, "one", "panel")).toBe(
    element,
  )

  release?.()

  expect(() =>
    requireSeamElement(node, "one", "panel"),
  ).toThrow()

  await view.unmount()
})
