/**
 * Review round 3 of the React seam: one test for each defect, in a
 * real render. Each failed before its fix. The opt-out finding is
 * measured in `optOutEffects.browser.test.ts`.
 */

import type { ReactNode } from "react"
import { act, createElement, useRef } from "react"
import { createRoot } from "react-dom/client"
import { expect, test } from "vitest"

import { createAgentBridge } from "../createAgentBridge.ts"
import { createAgentRegistry } from "../createAgentRegistry.ts"
import type {
  AgentEntryDescriptor,
  AgentOutputEntry,
  AgentSnapshotEntry,
} from "../types.ts"
import {
  AgentCompositeScope,
  AgentRegistryProvider,
  useAgentEntry,
} from "./index.ts"

;(
  globalThis as unknown as Record<string, boolean>
).IS_REACT_ACT_ENVIRONMENT = true

/** A part whose list sits in the DOM, read with `getElement` as given. */
const PrivateList = ({
  getElement,
}: Pick<AgentEntryDescriptor, "getElement">) => {
  useAgentEntry({
    component: "Listbox",
    getChoices: () => [
      { label: "Private choice", value: "private-value" },
    ],
    ...(getElement ? { getElement } : {}),
    kind: "button",
    label: "Regions",
    ownership: "dom",
    read: () => "private-value",
  })

  return createElement("span", null, "Private choice")
}

/** A picker whose own element is visible, with its list in a hidden wrapper. */
const Picker = ({ part }: { part: ReactNode }) => {
  const outerRef = useRef<HTMLDivElement>(null)

  return createElement(
    "div",
    { ref: outerRef },
    createElement(
      AgentCompositeScope,
      {
        descriptor: {
          component: "Picker",
          getElement: () => outerRef.current,
          kind: "singlePicker",
          label: "Region",
          ownership: "caller",
        },
      },
      createElement(
        "div",
        { "data-agent-hidden": "" },
        part,
      ),
    ),
  )
}

const readPicker = async (part: ReactNode) => {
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
        createElement(Picker, { part }),
      ),
    )
  })

  const entries = createAgentBridge(registry)
    .snapshot()
    .filter(
      (
        entry: AgentOutputEntry,
      ): entry is AgentSnapshotEntry =>
        entry.ref !== "more",
    )

  await act(async () => {
    root.unmount()
  })

  container.remove()

  return entries
}

test("finding 1: a part with no getElement adds nothing to its composite", async () => {
  const entries = await readPicker(
    createElement(PrivateList, {}),
  )

  expect(JSON.stringify(entries)).not.toMatch(/private/i)

  expect(entries).toMatchObject([
    { component: "Picker", label: "Region" },
  ])
})

test("finding 1: a part whose getElement returns null adds nothing to its composite", async () => {
  const entries = await readPicker(
    createElement(PrivateList, { getElement: () => null }),
  )

  expect(JSON.stringify(entries)).not.toMatch(/private/i)

  expect(entries).toMatchObject([
    { component: "Picker", label: "Region" },
  ])
})
