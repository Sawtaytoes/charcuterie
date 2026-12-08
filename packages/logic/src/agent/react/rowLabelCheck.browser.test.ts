/**
 * A row that checks its name: `AgentRowScope`'s `isLabelChecked`
 * holds `rowLabel` to a place label's rules. A name that spells
 * private text a control's name left out in the same read is left out
 * of `row` in every output, and the entry says `isRowWithheld: true`.
 * `canRead` still sees the page's own name, as it sees a withheld
 * place's. A row that does not check its name keeps 3.0.0's behavior.
 */

import type { ReactNode } from "react"
import { act, createElement } from "react"
import { createRoot } from "react-dom/client"
import { expect, test } from "vitest"

import { createAgentBridge } from "../createAgentBridge.ts"
import { createAgentRegistry } from "../createAgentRegistry.ts"
import type {
  AgentReadContext,
  AgentRegistry,
} from "../types.ts"
import {
  AgentRegistryProvider,
  AgentRowScope,
  useAgentControl,
} from "./index.ts"

;(
  globalThis as unknown as Record<string, boolean>
).IS_REACT_ACT_ENVIRONMENT = true

const mount = async (element: ReactNode) => {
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
        element,
      ),
    )
  })

  return {
    registry,
    unmount: async () => {
      await act(async () => {
        root.unmount()
      })

      container.remove()
    },
  }
}

/** A "Remove" button whose name hides who it removes. */
const RemoveButton = ({ who }: { who: string }) =>
  createElement(
    "button",
    {
      ref: useAgentControl(undefined, "Own", "button"),
      type: "button",
    },
    "Remove ",
    createElement("span", { "data-agent-secret": "" }, who),
  )

const row = (
  rowLabel: string,
  isLabelChecked: boolean | undefined,
) =>
  createElement(
    AgentRowScope,
    {
      ...(isLabelChecked === undefined
        ? {}
        : { isLabelChecked }),
      rowKey: "sam",
      rowLabel,
    },
    createElement(RemoveButton, { who: "Sam Rivera" }),
  )

const readRemove = (registry: AgentRegistry) => {
  const contexts: AgentReadContext[] = []

  const bridge = createAgentBridge(registry, {
    canRead: (context) => {
      contexts.push(context)

      return true
    },
  })

  const snapshot = bridge.snapshot()

  return {
    // The policy reads the page's own name, "Remove Sam Rivera".
    context: contexts.find(
      (context) => context.rowKey === "sam",
    ),
    entry: snapshot.find(
      (entry) =>
        "label" in entry && entry.label === "Remove",
    ),
    json: JSON.stringify(snapshot),
  }
}

test("a row that checks its name withholds a name a control's name left out as private, and says so", async () => {
  const page = await mount(row("Sam Rivera", true))

  const { context, entry, json } = readRemove(page.registry)

  expect(entry).toMatchObject({
    isRowWithheld: true,
    label: "Remove",
  })

  expect(entry).not.toHaveProperty("row")

  expect(json).not.toMatch(/Sam Rivera/)

  // The policy decides from the page's own names, as for a place.
  expect(context).toMatchObject({
    row: "Sam Rivera",
    rowKey: "sam",
  })

  await page.unmount()
})

test("a row that checks its name keeps a name the page does not hide", async () => {
  const page = await mount(row("Member one", true))

  const { context, entry } = readRemove(page.registry)

  expect(entry).toMatchObject({
    label: "Remove",
    row: "Member one",
  })

  expect(entry).not.toHaveProperty("isRowWithheld")

  expect(context).toMatchObject({
    row: "Member one",
    rowKey: "sam",
  })

  await page.unmount()
})

test.each([
  { isLabelChecked: undefined, name: "unset" },
  { isLabelChecked: false, name: "false" },
])(
  "with isLabelChecked $name, a row keeps 3.0.0's behavior: its name is shown as given",
  async ({ isLabelChecked }) => {
    const page = await mount(
      row("Sam Rivera", isLabelChecked),
    )

    const { entry } = readRemove(page.registry)

    // The gap the next major closes: the author's name is trusted.
    expect(entry).toMatchObject({
      label: "Remove",
      row: "Sam Rivera",
    })

    expect(entry).not.toHaveProperty("isRowWithheld")

    await page.unmount()
  },
)
