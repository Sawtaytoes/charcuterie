/**
 * Outside a provider, `Tabs` and `Accordion` do the work they did
 * before the agent bridge, plus the seam's own hooks: one context
 * read, one ref, and two layout effects. No place wrapper, no ref
 * callback, no element map or capture written, and no closure or
 * prop made for each item. No component builds its descriptor
 * either: each passes a function, which only a provider calls.
 *
 * A component's hooks are recorded by name as it calls them: React's
 * own, and each `@charcuterie/logic` hook as one, with its own calls
 * left out. The logic suite's `optOutEffects.browser.test.ts` pins
 * what `useAgentEntryNode` calls inside, without a provider.
 */

import { AgentRegistryProvider } from "@charcuterie/logic/agent/react"
import type { ComponentProps, ReactNode } from "react"
import { act, createElement } from "react"
import { createRoot } from "react-dom/client"
import { afterEach, expect, test, vi } from "vitest"

import { Accordion } from "./Accordion/Accordion.tsx"
import { RadioGroup } from "./RadioGroup/RadioGroup.tsx"
import { SegmentedControl } from "./SegmentedControl/SegmentedControl.tsx"
import { Tabs } from "./Tabs/Tabs.tsx"

;(
  globalThis as unknown as Record<string, boolean>
).IS_REACT_ACT_ENVIRONMENT = true

/** How many times a place wrapper rendered. */
const places = vi.hoisted(() => ({ renders: 0 }))

/**
 * What each component passed the seam's entry hooks: whether it was a
 * function, and how many times the seam called one.
 */
const descriptors = vi.hoisted(() => ({
  builds: 0,
  kinds: [] as string[],
}))

/** The argument an entry hook got, with each call of a builder counted. */
const countBuilds = vi.hoisted(
  () =>
    <Input,>(input: Input): Input => {
      descriptors.kinds.push(typeof input)

      if (typeof input !== "function") {
        return input
      }

      const build = input as unknown as () => unknown

      return (() => {
        descriptors.builds += 1

        return build()
      }) as Input
    },
)

/**
 * The hooks called while recording is on, by name, outside a
 * section's own render; and each section's props.
 */
const recording = vi.hoisted(() => ({
  /** Inside a logic hook: its own React hooks are its, not the caller's. */
  hookDepth: 0,
  hooks: [] as string[],
  isOn: false,
  sectionDepth: 0,
  sectionProps: [] as Record<string, unknown>[],
}))

/**
 * Records a hook by name, outside a section's own render and outside
 * a logic hook's own calls.
 */
const recordHook = vi.hoisted(() => (name: string) => {
  if (
    recording.isOn &&
    recording.sectionDepth === 0 &&
    recording.hookDepth === 0
  ) {
    recording.hooks.push(name)
  }
})

/** Calls a logic hook, recorded as one, with its own calls left out. */
const callLogicHook = vi.hoisted(
  () =>
    <Result,>(name: string, call: () => Result): Result => {
      recordHook(name)

      recording.hookDepth += 1

      try {
        return call()
      } finally {
        recording.hookDepth -= 1
      }
    },
)

vi.mock("react", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("react")>()

  const named =
    <Hook extends (...args: never[]) => unknown>(
      name: string,
      hook: Hook,
    ) =>
    (...args: Parameters<Hook>) => {
      recordHook(name)

      return hook(...args)
    }

  return {
    ...actual,
    use: named("use", actual.use),
    useActionState: named(
      "useActionState",
      actual.useActionState,
    ),
    useCallback: named("useCallback", actual.useCallback),
    useContext: named("useContext", actual.useContext),
    useDeferredValue: named(
      "useDeferredValue",
      actual.useDeferredValue,
    ),
    useEffect: named("useEffect", actual.useEffect),
    useId: named("useId", actual.useId),
    useImperativeHandle: named(
      "useImperativeHandle",
      actual.useImperativeHandle,
    ),
    useInsertionEffect: named(
      "useInsertionEffect",
      actual.useInsertionEffect,
    ),
    useLayoutEffect: named(
      "useLayoutEffect",
      actual.useLayoutEffect,
    ),
    useMemo: named("useMemo", actual.useMemo),
    useOptimistic: named(
      "useOptimistic",
      actual.useOptimistic,
    ),
    useReducer: named("useReducer", actual.useReducer),
    useRef: named("useRef", actual.useRef),
    useState: named("useState", actual.useState),
    useSyncExternalStore: named(
      "useSyncExternalStore",
      actual.useSyncExternalStore,
    ),
    useTransition: named(
      "useTransition",
      actual.useTransition,
    ),
  }
})

vi.mock("@charcuterie/logic", async (importOriginal) => {
  const original =
    await importOriginal<
      typeof import("@charcuterie/logic")
    >()

  return {
    ...original,
    useMultiplePicker: ((...args) =>
      callLogicHook("useMultiplePicker", () =>
        original.useMultiplePicker(...args),
      )) as typeof original.useMultiplePicker,
    useUniqueId: (() =>
      callLogicHook("useUniqueId", () =>
        original.useUniqueId(),
      )) as typeof original.useUniqueId,
    useVisibilityGroup: ((...args) =>
      callLogicHook("useVisibilityGroup", () =>
        original.useVisibilityGroup(...args),
      )) as typeof original.useVisibilityGroup,
  }
})

// The real section, with its props recorded and its own hooks left
// out of the accordion's.
vi.mock(
  "./Accordion/AccordionSection.tsx",
  async (importOriginal) => {
    const original =
      await importOriginal<
        typeof import("./Accordion/AccordionSection.tsx")
      >()

    return {
      ...original,
      AccordionSection: (
        props: ComponentProps<
          typeof original.AccordionSection
        >,
      ) => {
        if (recording.isOn) {
          recording.sectionProps.push({ ...props })
        }

        recording.sectionDepth += 1

        try {
          return original.AccordionSection(props)
        } finally {
          recording.sectionDepth -= 1
        }
      },
    }
  },
)

// The real wrapper, counted: a page with no provider renders none.
vi.mock(
  "@charcuterie/logic/agent/react",
  async (importOriginal) => {
    const original =
      await importOriginal<
        typeof import("@charcuterie/logic/agent/react")
      >()

    return {
      ...original,
      useAgentEntry: ((descriptor) =>
        callLogicHook("useAgentEntry", () =>
          original.useAgentEntry(countBuilds(descriptor)),
        )) as typeof original.useAgentEntry,
      useAgentEntryNode: ((descriptor) =>
        callLogicHook("useAgentEntryNode", () =>
          original.useAgentEntryNode(
            countBuilds(descriptor),
          ),
        )) as typeof original.useAgentEntryNode,
      AgentOwnedPlaceScope: (
        props: ComponentProps<
          typeof original.AgentOwnedPlaceScope
        >,
      ) => {
        places.renders += 1

        return createElement(
          original.AgentOwnedPlaceScope,
          props,
        )
      },
    }
  },
)

afterEach(() => {
  vi.restoreAllMocks()
})

/**
 * The elements a render wrote into a map or removed from one, other
 * than tabs: a tab list tracks its tabs to move focus, as it did
 * before the agent bridge.
 */
const watchElementMaps = () => {
  const elements: Element[] = []

  const { delete: remove, get, set } = Map.prototype

  const note = (value: unknown) => {
    if (
      value instanceof Element &&
      value.getAttribute("role") !== "tab"
    ) {
      elements.push(value)
    }
  }

  vi.spyOn(Map.prototype, "set").mockImplementation(
    function (
      this: Map<unknown, unknown>,
      key: unknown,
      value: unknown,
    ) {
      note(value)

      return set.call(this, key, value)
    },
  )

  vi.spyOn(Map.prototype, "delete").mockImplementation(
    function (this: Map<unknown, unknown>, key: unknown) {
      note(get.call(this, key))

      return remove.call(this, key)
    },
  )

  return elements
}

/** Renders with no provider, then renders again, as an app does. */
const renderTwice = async (
  render: (
    count: number,
  ) => ReturnType<typeof createElement>,
) => {
  const container = document.createElement("div")

  document.body.append(container)

  const root = createRoot(container)

  places.renders = 0

  const elements = watchElementMaps()

  await act(async () => {
    root.render(render(1))
  })

  await act(async () => {
    root.render(render(2))
  })

  vi.restoreAllMocks()

  const placeRenders = places.renders

  await act(async () => {
    root.unmount()
  })

  container.remove()

  return { elements, placeRenders }
}

test("without a provider, tabs write no panel into a map and render no place", async () => {
  const { elements, placeRenders } = await renderTwice(
    (count) => (
      <Tabs
        label="Bay 3"
        tabs={[
          {
            content: <p>Settings {count}</p>,
            key: "settings",
            label: "Settings",
          },
          {
            content: <p>Log {count}</p>,
            key: "log",
            label: "Log",
          },
        ]}
      />
    ),
  )

  expect(placeRenders).toBe(0)

  expect(elements).toEqual([])
})

test("without a provider, an accordion writes no header into a map and renders no place", async () => {
  const { elements, placeRenders } = await renderTwice(
    (count) => (
      <Accordion
        expandedKeys={["disc"]}
        items={[
          {
            content: <p>Disc {count}</p>,
            key: "disc",
            label: "Disc",
          },
          {
            content: <p>Audio {count}</p>,
            key: "audio",
            label: "Audio",
          },
        ]}
        label="Job steps"
      />
    ),
  )

  expect(placeRenders).toBe(0)

  expect(elements).toEqual([])
})

/** Renders `element` with no provider, recording hooks and section props. */
const recordRender = async (element: ReactNode) => {
  const container = document.createElement("div")

  document.body.append(container)

  const root = createRoot(container)

  recording.hooks = []

  recording.sectionProps = []

  recording.isOn = true

  try {
    await act(async () => {
      root.render(element)
    })
  } finally {
    recording.isOn = false
  }

  const { hooks, sectionProps } = recording

  // React keeps each element's ref on its fiber.
  const functionRefs = [
    ...container.querySelectorAll("*"),
  ].filter((one) => {
    const fiberKey = Object.keys(one).find((key) =>
      key.startsWith("__reactFiber$"),
    )

    const fiber = fiberKey
      ? (
          one as unknown as Record<
            string,
            { ref?: unknown }
          >
        )[fiberKey]
      : undefined

    return typeof fiber?.ref === "function"
  })

  await act(async () => {
    root.unmount()
  })

  container.remove()

  return { functionRefs, hooks: [...hooks], sectionProps }
}

/**
 * The hooks master's `Accordion` called, in its order, each from
 * `@charcuterie/logic`, then the seam's one. It calls no React hook of
 * its own.
 */
const MASTER_ACCORDION_HOOKS = [
  "useUniqueId",
  "useVisibilityGroup",
  "useMultiplePicker",
  "useAgentEntryNode",
]

/** The props `AccordionSection` took before the bridge. */
const MASTER_SECTION_PROPS = [
  "headingLevel",
  "id",
  "isExpanded",
  "item",
  "onToggle",
  "panelId",
  "register",
]

test("without a provider, an accordion calls master's hooks and the seam's, passes master's props, and sets no ref callback", async () => {
  const expected = MASTER_ACCORDION_HOOKS

  const accordion = await recordRender(
    <Accordion
      expandedKeys={["disc"]}
      items={[
        {
          content: <p>Disc</p>,
          key: "disc",
          label: "Disc",
        },
        {
          content: <p>Audio</p>,
          key: "audio",
          label: "Audio",
        },
      ]}
      label="Job steps"
    />,
  )

  // Each render of the accordion calls exactly those hooks, in order.
  expect(accordion.hooks.length).toBeGreaterThan(0)

  expect(accordion.hooks.length % expected.length).toBe(0)

  for (
    let start = 0;
    start < accordion.hooks.length;
    start += expected.length
  ) {
    expect(
      accordion.hooks.slice(start, start + expected.length),
    ).toEqual(expected)
  }

  expect(accordion.sectionProps.length).toBeGreaterThan(0)

  for (const props of accordion.sectionProps) {
    expect(Object.keys(props).sort()).toEqual(
      MASTER_SECTION_PROPS,
    )
  }

  // No closure made per section: every section shares each callback.
  const [first, ...rest] = accordion.sectionProps

  for (const props of rest) {
    for (const [name, value] of Object.entries(props)) {
      if (typeof value === "function") {
        expect(value).toBe(first?.[name])
      }
    }
  }

  expect(accordion.functionRefs).toEqual([])
})

/** Renders `element` with no provider, twice, counting descriptor builds. */
const countDescriptorBuilds = async (
  render: (count: number) => ReactNode,
) => {
  const container = document.createElement("div")

  document.body.append(container)

  const root = createRoot(container)

  descriptors.builds = 0

  descriptors.kinds = []

  await act(async () => {
    root.render(render(1))
  })

  await act(async () => {
    root.render(render(2))
  })

  const result = {
    builds: descriptors.builds,
    kinds: [...new Set(descriptors.kinds)],
  }

  await act(async () => {
    root.unmount()
  })

  container.remove()

  return result
}

test("without a provider, no component builds its descriptor or its callbacks", async () => {
  const subjects: ((count: number) => ReactNode)[] = [
    (count) => (
      <Tabs
        label="Bay 3"
        tabs={[
          {
            content: <p>Settings {count}</p>,
            key: "settings",
            label: "Settings",
          },
        ]}
      />
    ),
    (count) => (
      <Accordion
        items={[
          {
            content: <p>Disc {count}</p>,
            key: "disc",
            label: "Disc",
          },
        ]}
        label="Job steps"
      />
    ),
    (count) => (
      <RadioGroup
        items={[
          { label: `Fast ${count}`, value: "fast" },
          { label: "Slow", value: "slow" },
        ]}
        label="Speed"
      />
    ),
    (count) => (
      <SegmentedControl
        items={[
          { label: `Day ${count}`, value: "day" },
          { label: "Week", value: "week" },
        ]}
        label="Range"
      />
    ),
  ]

  for (const render of subjects) {
    const { builds, kinds } =
      await countDescriptorBuilds(render)

    // Each passed a function, and the seam never called it.
    expect(kinds).toEqual(["function"])

    expect(builds).toBe(0)
  }
})

test("inside a provider, a component builds its descriptor once a render", async () => {
  const container = document.createElement("div")

  document.body.append(container)

  const root = createRoot(container)

  descriptors.builds = 0

  const render = (count: number) => (
    <AgentRegistryProvider>
      <Accordion
        items={[
          {
            content: <p>Disc {count}</p>,
            key: "disc",
            label: "Disc",
          },
        ]}
        label="Job steps"
      />
    </AgentRegistryProvider>
  )

  await act(async () => {
    root.render(render(1))
  })

  const afterFirst = descriptors.builds

  await act(async () => {
    root.render(render(2))
  })

  expect(afterFirst).toBeGreaterThan(0)

  expect(descriptors.builds).toBeGreaterThan(afterFirst)

  await act(async () => {
    root.unmount()
  })

  container.remove()
})
