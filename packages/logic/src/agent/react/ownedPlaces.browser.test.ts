/**
 * A place a component renders and owns, through the seam:
 * `useAgentEntryNode` returns the entry's node, and `AgentOwnedPlaceScope`
 * takes it as `owner` and reads its name with `getLabel`, from the DOM,
 * inside the read. A `Tabs`-like bar with two panels shows it.
 *
 * `createElement` rather than JSX: this project's browser config has
 * no JSX plugin.
 */

import type { ReactNode } from "react"
import {
  act,
  createElement,
  Suspense,
  startTransition,
  useRef,
  useState,
} from "react"
import { createRoot } from "react-dom/client"
import { afterEach, expect, test } from "vitest"

import { createAgentBridge } from "../createAgentBridge.ts"
import { createAgentRegistry } from "../createAgentRegistry.ts"
import type {
  AgentBridgeOptions,
  AgentRegistry,
} from "../types.ts"
import {
  AgentCompositeScope,
  AgentOwnedPlaceScope,
  AgentPlaceScope,
  AgentRegion,
  AgentRegistryProvider,
  readAgentName,
  useAgentEntry,
  useAgentEntryNode,
} from "./index.ts"

;(
  globalThis as unknown as Record<string, boolean>
).IS_REACT_ACT_ENVIRONMENT = true

afterEach(() => {
  document.body.replaceChildren()
})

const TABS = ["billing", "payroll"] as const

const Field = ({ label }: { label: string }) => {
  useAgentEntry({
    component: "Field",
    kind: "text",
    label,
    ownership: "dom",
    read: () => "",
  })

  return null
}

/** A bar showing "payroll", whose tab text holds hidden digits. */
const Bar = () => {
  const tabs = useRef(new Map<string, HTMLElement>())

  const node = useAgentEntryNode({
    component: "Tabs",
    getChoices: () =>
      TABS.map((key) => {
        const tab = tabs.current.get(key)

        if (!tab) {
          throw new Error("no tab")
        }

        return {
          label: readAgentName(tab).text,
          value: key,
        }
      }),
    getElement: () => tabs.current.get("billing") ?? null,
    kind: "singlePicker",
    label: "Sections",
    ownership: "component",
    read: () => "payroll",
  })

  return createElement(
    "div",
    null,
    ...TABS.map((key) =>
      createElement(
        "button",
        {
          key: `tab-${key}`,
          ref: (element: HTMLElement | null) => {
            if (element) {
              tabs.current.set(key, element)
            }
          },
          type: "button",
        },
        key === "billing" ? "Billing" : "Payroll",
        createElement("span", { hidden: true }, " 4242"),
      ),
    ),
    ...TABS.map((key) =>
      createElement(
        AgentOwnedPlaceScope,
        {
          getIsShown: () => key === "payroll",
          getLabel: () => {
            const tab = tabs.current.get(key)

            if (!tab) {
              throw new Error("no tab")
            }

            return readAgentName(tab).text
          },
          key: `panel-${key}`,
          owner: node,
        },
        createElement(Field, {
          label:
            key === "billing" ? "Card number" : "Pay day",
        }),
      ),
    ),
  )
}

const renderBar = async (
  registry: AgentRegistry,
  wrap: (child: ReactNode) => ReactNode = (child) => child,
) => {
  const container = document.createElement("div")

  document.body.append(container)

  await act(async () => {
    createRoot(container).render(
      createElement(
        AgentRegistryProvider,
        { registry },
        wrap(createElement(Bar)),
      ),
    )
  })
}

const read = async (
  registry: AgentRegistry,
  options?: AgentBridgeOptions,
) => {
  const bridge = createAgentBridge(registry, options)

  return {
    field: await bridge.query({ within: "Card number" }),
    snapshot: bridge.snapshot(),
  }
}

test("an owned place is named from the DOM, with hidden text removed", async () => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  await renderBar(registry)

  const { field, snapshot } = await read(registry)

  // Shown entries first, in mount order: React mounts the panels'
  // fields before the bar.
  expect(snapshot).toMatchObject([
    { label: "Pay day" },
    {
      choices: [
        { label: "Billing", value: "billing" },
        { label: "Payroll", value: "payroll" },
      ],
      label: "Sections",
      value: "payroll",
    },
    {
      isShown: false,
      label: "Card number",
      place: "Billing",
    },
  ])

  expect(field).toMatchObject([{ place: "Billing" }])

  expect(JSON.stringify([field, snapshot])).not.toMatch(
    /4242/,
  )
})

test("inside a secret region, the owned places and which one is shown are withheld", async () => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  await renderBar(registry, (child) =>
    createElement(AgentRegion, { isSecret: true }, child),
  )

  const { field, snapshot } = await read(registry)

  const text = JSON.stringify([field, snapshot])

  expect(text).not.toMatch(
    /"isShown"|"place"|Billing|payroll/i,
  )

  expect(field).toMatchObject([
    { isPlaceWithheld: true, label: "Card number" },
  ])
})

test("a read-denied owner takes its places' entries along", async () => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  await renderBar(registry)

  const { field, snapshot } = await read(registry, {
    canRead: ({ component }) => component !== "Tabs",
  })

  expect(snapshot).toEqual([])

  expect(field).toEqual({
    error: "Nothing on this page has that name.",
  })
})

test("a place whose owner cannot be found is withheld, never left to the enclosing scope", async () => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  const container = document.createElement("div")

  document.body.append(container)

  // `owner: null` inside a provider: owned, by nothing it can find.
  await act(async () => {
    createRoot(container).render(
      createElement(
        AgentRegistryProvider,
        { registry },
        createElement(
          AgentOwnedPlaceScope,
          { getLabel: () => "Billing", owner: null },
          createElement(Field, { label: "Card number" }),
        ),
        createElement(
          AgentPlaceScope,
          { label: "Payroll" },
          createElement(Field, { label: "Pay day" }),
        ),
      ),
    )
  })

  const { field, snapshot } = await read(registry)

  expect(snapshot).toMatchObject([{ label: "Pay day" }])

  expect(snapshot).toHaveLength(1)

  expect(JSON.stringify([field, snapshot])).not.toMatch(
    /Billing|Card number/,
  )
})

/**
 * The bar inside a composite nested in another, by anchor. `calls`
 * counts the inner anchor's reads.
 */
const nestBar =
  (
    innerAnchor: HTMLElement | null,
    calls: { count: number } = { count: 0 },
  ) =>
  (child: ReactNode) => {
    const outerAnchor = document.body.appendChild(
      document.createElement("span"),
    )

    return createElement(
      AgentCompositeScope,
      {
        descriptor: {
          component: "Workspace",
          getElement: () => outerAnchor,
          kind: "singlePicker",
          label: "Workspace",
          ownership: "component",
        },
      },
      createElement(
        AgentCompositeScope,
        {
          descriptor: {
            component: "Group",
            getElement: () => {
              calls.count += 1

              return innerAnchor
            },
            kind: "singlePicker",
            label: "Group",
            ownership: "component",
          },
        },
        child,
      ),
    )
  }

test("a nested composite with no anchor withholds its places, and the outer composite stays one entry", async () => {
  const shown = createAgentRegistry({ generation: "test" })

  await renderBar(
    shown,
    nestBar(
      document.body.appendChild(
        document.createElement("span"),
      ),
    ),
  )

  expect(
    JSON.stringify((await read(shown)).snapshot),
  ).toMatch(/Pay day/)

  document.body.replaceChildren()

  const registry = createAgentRegistry({
    generation: "test",
  })

  await renderBar(registry, nestBar(null))

  const { field, snapshot } = await read(registry)

  expect(snapshot).toMatchObject([{ label: "Workspace" }])

  expect(snapshot).toHaveLength(1)

  expect(JSON.stringify([field, snapshot])).not.toMatch(
    /Card number|Pay day|Billing|Payroll/,
  )
})

test("one read calls a nested composite's anchor once, for its capture and its places alike, and once when it fails", async () => {
  for (const innerAnchor of [
    document.body.appendChild(
      document.createElement("span"),
    ),
    null,
  ]) {
    const calls = { count: 0 }

    const registry = createAgentRegistry({
      generation: "test",
    })

    await renderBar(registry, nestBar(innerAnchor, calls))

    calls.count = 0

    const snapshot = createAgentBridge(registry).snapshot()

    // The owned places are read: shown, or withheld with the anchor.
    expect(JSON.stringify(snapshot)).toMatch(
      innerAnchor ? /Pay day/ : /Workspace/,
    )

    expect(calls.count).toBe(1)
  }
})

test("a render thrown away never replaces the node a committed entry holds, so its ref stays", async () => {
  const first = createAgentRegistry({ generation: "first" })

  const second = createAgentRegistry({
    generation: "second",
  })

  const never = new Promise<never>(() => undefined)

  type State = { count: number; registry: AgentRegistry }

  const controls: {
    set: (update: (state: State) => State) => void
  } = { set: () => undefined }

  const Owner = () => {
    useAgentEntryNode({
      component: "Tabs",
      kind: "button",
      label: "Owner",
      ownership: "dom",
    })

    return null
  }

  /** Suspends in the second registry, so a move there never commits. */
  const Gate = ({
    registry,
  }: {
    registry: AgentRegistry
  }) => {
    if (registry === second) {
      throw never
    }

    return null
  }

  const App = () => {
    const [state, setState] = useState<State>({
      count: 0,
      registry: first,
    })

    controls.set = setState

    return createElement(
      AgentRegistryProvider,
      { registry: state.registry },
      createElement(Owner),
      createElement(Gate, { registry: state.registry }),
      createElement("span", null, String(state.count)),
    )
  }

  const container = document.createElement("div")

  document.body.append(container)

  const root = createRoot(container)

  await act(async () => {
    root.render(
      createElement(
        Suspense,
        { fallback: null },
        createElement(App),
      ),
    )
  })

  const readRef = () =>
    createAgentBridge(first)
      .snapshot()
      .find(
        (entry) =>
          "label" in entry && entry.label === "Owner",
      )?.ref

  const before = readRef()

  expect(before).toBeDefined()

  // A transition to the second registry renders `Owner` there, then
  // suspends, and is never committed.
  await act(async () => {
    startTransition(() => {
      controls.set((state) => ({
        ...state,
        registry: second,
      }))
    })
  })

  // An urgent update commits in the first registry meanwhile.
  await act(async () => {
    controls.set((state) => ({
      ...state,
      count: state.count + 1,
    }))
  })

  expect(container.textContent).toBe("1")

  expect(readRef()).toBe(before)

  await act(async () => {
    root.unmount()
  })
})
