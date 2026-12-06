/**
 * The functions `@charcuterie/ui` 4.32.0 exported from
 * `src/agentNames.ts` and the stock controls share one element store,
 * as they did in 4.32.0: the old `requireAgentElement` finds the panel
 * a stock `Tabs` attaches, and the seam finds an element the old
 * `trackAgentElement` attaches. An app that deep-imports the controls
 * from `./src/*` may use both.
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
import { expect, test, vi } from "vitest"

import {
  requireAgentElement as requireLegacyElement,
  trackAgentElement as trackLegacyElement,
} from "./agentNames.ts"
import { Tabs } from "./Tabs/Tabs.tsx"

;(
  globalThis as unknown as Record<string, boolean>
).IS_REACT_ACT_ENVIRONMENT = true

/** Each node a stock control's entry hook returned. */
const nodes = vi.hoisted(() => [] as unknown[])

vi.mock(
  "@charcuterie/logic/agent/react",
  async (importOriginal) => {
    const original =
      await importOriginal<
        typeof import("@charcuterie/logic/agent/react")
      >()

    return {
      ...original,
      useBuiltAgentEntryNode: ((build) => {
        const node = original.useBuiltAgentEntryNode(build)

        nodes.push(node)

        return node
      }) as typeof original.useBuiltAgentEntryNode,
    }
  },
)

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
  nodes.length = 0

  const view = await render(
    <AgentRegistryProvider>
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

  const node = nodes.at(-1) as AgentNode | null

  expect(node).not.toBeNull()

  const panel = view.container.querySelector(
    '[role="tabpanel"]',
  )

  // The panel's id is the instance's id, then its index.
  const instanceId =
    panel?.id.replace(/-panel-0$/, "") ?? ""

  expect(
    requireLegacyElement(
      node as AgentNode,
      instanceId,
      "settings",
    ),
  ).toBe(panel)

  await view.unmount()

  expect(() =>
    requireLegacyElement(
      node as AgentNode,
      instanceId,
      "settings",
    ),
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
