/**
 * The phase 5a size pass moved the seam's provider work behind the
 * provider. These pin what each moved path still does, in a render:
 *
 * - `useBuiltAgentEntry` and `useBuiltAgentEntryNode` take a function
 *   that builds the descriptor. A provider calls it once a render;
 *   with no provider, nothing calls it.
 * - `useAgentEntry` never calls its descriptor, even one that is a
 *   function with the descriptor's fields.
 * - `AgentOwnedPlaceScope` with no provider renders its children and
 *   registers nothing, and inside one registers its place.
 * - `trackAgentElement` and `requireAgentElement` hold an element by
 *   ref, under its node, its instance, and its key.
 *
 * `createElement` rather than JSX, because this project has no JSX
 * plugin in its browser config.
 */

import type { ReactNode } from "react"
import { act, createElement, useRef } from "react"
import { createRoot } from "react-dom/client"
import { expect, test } from "vitest"

import { createAgentBridge } from "../createAgentBridge.ts"
import { createAgentRegistry } from "../createAgentRegistry.ts"
import type {
  AgentEntryDescriptor,
  AgentNode,
  AgentOutputEntry,
  AgentRegistry,
  AgentSnapshotEntry,
} from "../types.ts"
import {
  AgentCompositeScope,
  AgentOwnedPlaceScope,
  AgentRegistryProvider,
  requireAgentElement,
  trackAgentElement,
  useAgentEntry,
  useBuiltAgentEntry,
  useBuiltAgentEntryInComposite,
  useBuiltAgentEntryNode,
  useBuiltAgentEntryNodeInComposite,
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

/** How many times each probe's builder ran. */
const builds = { count: 0 }

const BuiltProbe = ({ label }: { label: string }) => {
  useBuiltAgentEntry(() => {
    builds.count += 1

    return {
      component: "Fake",
      kind: "button",
      label,
      ownership: "dom",
    } satisfies AgentEntryDescriptor
  })

  return createElement("span", null, label)
}

test("a builder is never called without a provider", async () => {
  builds.count = 0

  const view = await render(
    createElement(BuiltProbe, { label: "First" }),
  )

  await view.rerender(
    createElement(BuiltProbe, { label: "Second" }),
  )

  expect(builds.count).toBe(0)

  await view.unmount()
})

test("inside a provider, a builder registers the latest render's descriptor, under one ref", async () => {
  builds.count = 0

  const registry = createAgentRegistry()

  const view = await render(
    createElement(
      AgentRegistryProvider,
      { registry },
      createElement(BuiltProbe, { label: "First" }),
    ),
  )

  const [first] = getEntries(registry)

  expect(first?.label).toBe("First")

  const afterFirst = builds.count

  expect(afterFirst).toBeGreaterThan(0)

  await view.rerender(
    createElement(
      AgentRegistryProvider,
      { registry },
      createElement(BuiltProbe, { label: "Second" }),
    ),
  )

  const [second] = getEntries(registry)

  expect(second?.label).toBe("Second")

  expect(second?.ref).toBe(first?.ref)

  expect(builds.count).toBe(afterFirst + 1)

  await view.unmount()
})

/** Each builder's `arguments.length`, by the hook that called it. */
const argumentCounts: Record<string, number[]> = {}

const recordArguments = (hook: string, count: number) => {
  argumentCounts[hook] = [
    ...(argumentCounts[hook] ?? []),
    count,
  ]
}

/** A descriptor for a probe named `label`. */
const toProbe = (label: string): AgentEntryDescriptor => ({
  component: "Fake",
  kind: "button",
  label,
  ownership: "dom",
})

/**
 * Builders written as `function`s, as 2.17.0 allowed, each recording
 * how many arguments it was given, and the composite's kind, when an
 * `InComposite` builder is given one.
 */
const ArgumentProbe = () => {
  useBuiltAgentEntry(function build() {
    // biome-ignore lint/complexity/noArguments: the test reads them.
    recordArguments("entry", arguments.length)

    return toProbe("Entry")
  })

  useBuiltAgentEntryNode(function build() {
    // biome-ignore lint/complexity/noArguments: the test reads them.
    recordArguments("node", arguments.length)

    return toProbe("Node")
  })

  useBuiltAgentEntryInComposite((composite) => {
    recordArguments(
      "inComposite",
      composite === null ? -1 : 1,
    )

    return toProbe("In composite")
  })

  useBuiltAgentEntryNodeInComposite((composite) => {
    recordArguments(
      "nodeInComposite",
      composite === null ? -1 : 1,
    )

    return toProbe("Node in composite")
  })

  return null
}

test.each([
  { case: "on its own", isInComposite: false },
  { case: "inside a composite", isInComposite: true },
])(
  "$case, useBuiltAgentEntry and useBuiltAgentEntryNode call a builder with no argument, as in 2.17.0, and the InComposite hooks give it the composite, or null",
  async ({ isInComposite }) => {
    for (const key of Object.keys(argumentCounts)) {
      delete argumentCounts[key]
    }

    const anchor = document.body.appendChild(
      document.createElement("span"),
    )

    anchor.textContent = "Composite"

    const probe = createElement(ArgumentProbe)

    const view = await render(
      createElement(
        AgentRegistryProvider,
        { registry: createAgentRegistry() },
        isInComposite
          ? createElement(
              AgentCompositeScope,
              {
                descriptor: {
                  ...toProbe("Composite"),
                  getElement: () => anchor,
                },
              },
              probe,
            )
          : probe,
      ),
    )

    const composite = isInComposite ? 1 : -1

    expect(argumentCounts).toEqual({
      entry: [0],
      inComposite: [composite],
      node: [0],
      nodeInComposite: [composite],
    })

    await view.unmount()

    anchor.remove()
  },
)

/** How many times the callable descriptor below was called. */
const calls = { count: 0 }

/**
 * A descriptor that is also a function, such as a handler with the
 * descriptor's fields assigned to it. Called, it returns nothing.
 */
const callableDescriptor = Object.assign(
  () => {
    calls.count += 1
  },
  {
    component: "Fake",
    kind: "button",
    label: "Callable",
    ownership: "dom",
  } as const,
) satisfies AgentEntryDescriptor

const CallableProbe = () => {
  useAgentEntry(callableDescriptor)

  return null
}

test("a descriptor that is a function registers as a descriptor, and is never called", async () => {
  calls.count = 0

  const registry = createAgentRegistry()

  const view = await render(
    createElement(
      AgentRegistryProvider,
      { registry },
      createElement(CallableProbe),
    ),
  )

  expect(getEntries(registry)).toMatchObject([
    { label: "Callable" },
  ])

  expect(calls.count).toBe(0)

  await view.unmount()
})

const NodeProbe = ({
  onNode,
}: {
  onNode: (node: AgentNode | null) => void
}) => {
  const panelRef = useRef<HTMLDivElement>(null)

  const node = useBuiltAgentEntryNode(() => ({
    component: "Fake",
    getChoices: () => [
      { label: "Billing", value: "billing" },
    ],
    getElement: () => panelRef.current,
    kind: "singlePicker",
    label: "Sections",
    ownership: "component",
    read: () => "billing",
  }))

  onNode(node)

  return createElement(
    "div",
    { ref: panelRef },
    createElement(
      AgentOwnedPlaceScope,
      {
        getElement: () => panelRef.current,
        getLabel: () => "Billing",
        owner: node,
      },
      createElement(BuiltProbe, { label: "Card number" }),
    ),
  )
}

test("an owned place renders its children and registers nothing without a provider", async () => {
  const nodes: (AgentNode | null)[] = []

  const view = await render(
    createElement(NodeProbe, {
      onNode: (node) => nodes.push(node),
    }),
  )

  expect(nodes.every((node) => node === null)).toBe(true)

  expect(view.container.textContent).toBe("Card number")

  await view.unmount()
})

test("inside a provider, a builder's node owns the place, which names what it holds", async () => {
  const registry = createAgentRegistry()

  const view = await render(
    createElement(
      AgentRegistryProvider,
      { registry },
      createElement(NodeProbe, { onNode: () => undefined }),
    ),
  )

  // A query names each entry's place.
  const found = await createAgentBridge(registry).query({
    within: "Card number",
  })

  expect(found).toMatchObject([
    { label: "Card number", place: "Billing" },
  ])

  await view.unmount()
})

/** One instance's tracked elements, by key, while each is mounted. */
const Tracked = ({
  instanceId,
  keys,
  onNode,
}: {
  instanceId: string
  keys: readonly string[]
  onNode: (node: AgentNode | null) => void
}) => {
  const node = useBuiltAgentEntryNode(() => ({
    component: "Fake",
    kind: "button",
    label: "Tracked",
    ownership: "dom",
  }))

  onNode(node)

  return createElement(
    "div",
    null,
    keys.map((key) =>
      createElement("span", {
        id: "repeated",
        key,
        ref:
          node && trackAgentElement(node, instanceId, key),
      }),
    ),
  )
}

test("a tracked element is held by its node, its instance, and its key, and leaves when it unmounts", async () => {
  let node: AgentNode | null = null

  const view = await render(
    createElement(
      AgentRegistryProvider,
      null,
      createElement(Tracked, {
        instanceId: "one",
        keys: ["a", "b"],
        onNode: (next) => {
          node = next
        },
      }),
    ),
  )

  const [first, second] =
    view.container.querySelectorAll("span")

  expect(requireAgentElement(node, "one", "a")).toBe(first)

  expect(requireAgentElement(node, "one", "b")).toBe(second)

  // Another instance, a null node, and an unknown key find nothing.
  expect(() =>
    requireAgentElement(node, "two", "a"),
  ).toThrow()

  expect(() =>
    requireAgentElement(null, "one", "a"),
  ).toThrow()

  expect(() =>
    requireAgentElement(node, "one", "c"),
  ).toThrow()

  await view.rerender(
    createElement(
      AgentRegistryProvider,
      null,
      createElement(Tracked, {
        instanceId: "one",
        keys: ["b"],
        onNode: (next) => {
          node = next
        },
      }),
    ),
  )

  // An element that unmounted is gone; one that stayed is kept.
  expect(() =>
    requireAgentElement(node, "one", "a"),
  ).toThrow()

  expect(requireAgentElement(node, "one", "b")).toBe(
    view.container.querySelector("span"),
  )

  await view.unmount()
})
