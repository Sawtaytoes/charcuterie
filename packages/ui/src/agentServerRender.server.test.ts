/**
 * The components that register for the agent bridge, rendered on the
 * server inside a provider, by React's development server renderer.
 * That renderer seals the objects `useRef` returns, so the seam must
 * add no field to one. A server render runs no layout effect, so
 * nothing registers.
 *
 * `createElement` rather than JSX: this node project runs `.ts` tests.
 */

import { createAgentBridge } from "@charcuterie/logic/agent"
import {
  AgentRegistryProvider,
  createAgentRegistry,
} from "@charcuterie/logic/agent/react"
import { createElement } from "react"
import { renderToString } from "react-dom/server"
import { expect, test } from "vitest"

import { Accordion } from "./Accordion/Accordion.tsx"
import { RadioGroup } from "./RadioGroup/RadioGroup.tsx"
import { SegmentedControl } from "./SegmentedControl/SegmentedControl.tsx"
import { Tabs } from "./Tabs/Tabs.tsx"

test("inside a provider, the development server renderer renders Tabs, Accordion, RadioGroup, and SegmentedControl, and nothing registers", () => {
  // The development build is the one that seals a ref.
  expect(process.env.NODE_ENV).not.toBe("production")

  const registry = createAgentRegistry()

  const html = renderToString(
    createElement(
      AgentRegistryProvider,
      { registry },
      createElement(Tabs, {
        label: "Bay 3",
        tabs: [
          {
            content: "Open items",
            key: "open",
            label: "Open",
          },
          {
            content: "Closed items",
            key: "closed",
            label: "Closed",
          },
        ],
      }),
      createElement(Accordion, {
        expandedKeys: ["push"],
        items: [
          {
            content: "Email settings",
            key: "email",
            label: "Email",
          },
          {
            content: "Push settings",
            key: "push",
            label: "Push",
          },
        ],
        label: "Notifications",
      }),
      createElement(RadioGroup, {
        items: [
          { label: "Daily", value: "daily" },
          { label: "Weekly", value: "weekly" },
        ],
        label: "Digest",
      }),
      createElement(SegmentedControl, {
        items: [
          { label: "List", value: "list" },
          { label: "Grid", value: "grid" },
        ],
        label: "View",
      }),
    ),
  )

  expect(html).toContain("Push settings")

  expect(createAgentBridge(registry).snapshot()).toEqual([])
})
