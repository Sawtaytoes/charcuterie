/**
 * Review round 1 of the React seam: one test for each defect, in a
 * real render. Each failed before its fix. Finding 6, the opt-out
 * path, is measured in `optOutEffects.browser.test.ts`.
 */

import type { ReactNode } from "react"
import {
  act,
  createElement,
  Suspense,
  use,
  useLayoutEffect,
} from "react"
import { createPortal } from "react-dom"
import { createRoot } from "react-dom/client"
import { expect, test } from "vitest"

import { createAgentBridge } from "../createAgentBridge.ts"
import { createAgentRegistry } from "../createAgentRegistry.ts"
import type {
  AgentEntryDescriptor,
  AgentOutputEntry,
  AgentRegistry,
  AgentSnapshotEntry,
} from "../types.ts"
import {
  AgentCompositeScope,
  AgentRegion,
  AgentRegistryProvider,
  AgentRowScope,
  useAgentEntry,
} from "./index.ts"

;(
  globalThis as unknown as Record<string, boolean>
).IS_REACT_ACT_ENVIRONMENT = true

const render = async (element: ReactNode) => {
  const container = document.createElement("div")

  document.body.append(container)

  const root = createRoot(container)

  await act(async () => {
    root.render(element)
  })

  return {
    container,
    rerender: async (next: ReactNode) => {
      await act(async () => {
        root.render(next)
      })
    },
    root,
    unmount: async () => {
      await act(async () => {
        root.unmount()
      })

      container.remove()
    },
  }
}

const getEntries = (registry: AgentRegistry) =>
  createAgentBridge(registry)
    .snapshot()
    .filter(
      (
        entry: AgentOutputEntry,
      ): entry is AgentSnapshotEntry =>
        entry.ref !== "more",
    )

const Entry = (
  props: Partial<AgentEntryDescriptor> & { label: string },
) => {
  useAgentEntry({
    component: "Fake",
    kind: "button",
    ownership: "dom",
    ...props,
  })

  return createElement("span", null, props.label)
}

const withProvider = (
  registry: AgentRegistry,
  children: ReactNode,
) =>
  createElement(
    AgentRegistryProvider,
    { registry },
    children,
  )

const picker = (children: ReactNode) =>
  createElement(
    AgentCompositeScope,
    {
      descriptor: {
        component: "Picker",
        // An anchor outside every region, as a trigger's would be.
        getElement: () => document.body,
        kind: "singlePicker",
        label: "Region",
        ownership: "caller",
      },
    },
    children,
  )

const portaledList = () =>
  createPortal(
    createElement(Entry, {
      component: "Listbox",
      getChoices: () => [
        { label: "Public choice", value: "public-choice" },
        {
          label: "Private choice",
          value: "private-choice",
        },
      ],
      label: "Regions",
      read: () => "private-choice",
    }),
    document.body,
  )

test("finding 1: a portaled part inside a hidden region never merges into a composite outside it", async () => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  const view = await render(
    withProvider(
      registry,
      picker(
        createElement(
          AgentRegion,
          { isHidden: true },
          portaledList(),
        ),
      ),
    ),
  )

  const entries = getEntries(registry)

  expect(JSON.stringify(entries)).not.toContain("private")

  expect(entries).toMatchObject([
    { component: "Picker", label: "Region" },
  ])

  await view.unmount()
})

test("finding 1: a portaled part inside a secret region keeps its value secret", async () => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  const view = await render(
    withProvider(
      registry,
      picker(
        createElement(
          AgentRegion,
          { isSecret: true },
          portaledList(),
        ),
      ),
    ),
  )

  const entries = getEntries(registry)

  expect(
    entries.filter(
      ({ value }) => value === "private-choice",
    ),
  ).toEqual([])

  expect(
    entries.find(
      ({ component }) => component === "Listbox",
    ),
  ).toMatchObject({ isSecret: true, label: "Regions" })

  await view.unmount()
})

test("finding 1: an entry in a row inside a composite keeps its row", async () => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  const view = await render(
    withProvider(
      registry,
      picker(
        createElement(
          AgentRowScope,
          { rowKey: "row-1", rowLabel: "Quarterly report" },
          createElement(Entry, { label: "Remove" }),
        ),
      ),
    ),
  )

  expect(
    getEntries(registry).find(
      ({ label }) => label === "Remove",
    ),
  ).toMatchObject({ row: "Quarterly report" })

  await view.unmount()
})

const pending = new Promise<never>(() => {})

const Gate = ({
  promise,
}: {
  promise?: Promise<unknown>
}) => {
  if (promise) {
    use(promise)
  }

  return null
}

const suspensePage = (
  registry: AgentRegistry,
  promise?: Promise<unknown>,
) =>
  withProvider(
    registry,
    createElement(
      Suspense,
      { fallback: createElement("p", null, "Loading") },
      createElement(Entry, { label: "Save" }),
      createElement(Gate, { promise }),
    ),
  )

test("finding 2: a control that suspends on its first render never registers", async () => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  const view = await render(suspensePage(registry, pending))

  expect(view.container.textContent).toBe("Loading")

  expect(getEntries(registry)).toEqual([])

  await view.unmount()
})

test("finding 2: a fallback after mount withdraws the hidden control, and a reveal restores it", async () => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  const view = await render(suspensePage(registry))

  expect(getEntries(registry)).toMatchObject([
    { label: "Save" },
  ])

  let resolve: () => void = () => {}

  const later = new Promise<void>((done) => {
    resolve = done
  })

  await view.rerender(suspensePage(registry, later))

  // React keeps the button in the DOM, hidden, behind the fallback.
  expect(
    view.container.querySelector("span")?.style.display,
  ).toBe("none")

  expect(getEntries(registry)).toEqual([])

  await act(async () => {
    resolve()

    await later
  })

  expect(
    view.container.querySelector("span")?.style.display,
  ).toBe("")

  expect(getEntries(registry)).toMatchObject([
    { actions: ["press"], label: "Save" },
  ])

  await view.unmount()
})

test("finding 3: an ancestor's layout effect reads the label the DOM already shows", async () => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  const seen: string[] = []

  const Reader = ({
    children,
  }: {
    children: ReactNode
  }) => {
    useLayoutEffect(() => {
      seen.push(
        getEntries(registry)
          .map(({ label }) => label)
          .join(","),
      )
    })

    return children
  }

  const page = (label: string) =>
    withProvider(
      registry,
      createElement(
        Reader,
        null,
        createElement(Entry, { label }),
      ),
    )

  const view = await render(page("Old label"))

  await view.rerender(page("New label"))

  expect(view.container.textContent).toBe("New label")

  expect(seen).toEqual(["Old label", "New label"])

  await view.unmount()
})
