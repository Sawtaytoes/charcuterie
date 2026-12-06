/**
 * Outside a provider, `Tabs`, `Accordion`, `RadioGroup`, and
 * `SegmentedControl` do the work they did before the agent bridge
 * (`afbd7f6`), plus the seam's own hooks: one context read, one ref,
 * and two layout effects. No agent work beyond that: no place
 * wrapper, no ref callback, no element map or capture written, and no
 * closure or prop made for each item. No component builds its
 * descriptor either: each passes a function, which only a provider
 * calls.
 *
 * **Baseline exemptions.** Work that predates the bridge is allowed,
 * and is listed in `FOCUS_BASELINE`: a tab list, a radio group, and a
 * segmented control each track their tabs' or options' elements to
 * move focus. Each option's `trackElement` closure, the ref callback
 * on its element that calls it, and the map writes it makes are that
 * focus tracking, unchanged since before the bridge.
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

/**
 * What predates the agent bridge, so the bar allows it: the focus
 * tracking of `Tabs`, `RadioGroup`, and `SegmentedControl`. Elements
 * with these roles are the ones it writes into a map and sets a ref
 * callback on; `trackElement` is the closure each option is given for
 * it, made for each item before the bridge too.
 */
const FOCUS_BASELINE = {
  itemClosures: ["trackElement"],
  roles: ["radio", "tab"],
}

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
 * The hooks called while recording is on, by name, outside an item's
 * own render, such as an accordion section's or an option's; and each
 * item's props.
 */
const recording = vi.hoisted(() => ({
  /** Inside a logic hook: its own React hooks are its, not the caller's. */
  hookDepth: 0,
  hooks: [] as string[],
  isOn: false,
  itemDepth: 0,
  itemProps: [] as Record<string, unknown>[],
}))

/**
 * Records a hook by name, outside an item's own render and outside a
 * logic hook's own calls.
 */
const recordHook = vi.hoisted(() => (name: string) => {
  if (
    recording.isOn &&
    recording.itemDepth === 0 &&
    recording.hookDepth === 0
  ) {
    recording.hooks.push(name)
  }
})

/**
 * Renders an item component, its props recorded and its own hooks
 * left out of its group's.
 */
const renderItem = vi.hoisted(
  () =>
    <Props extends object>(
      render: (props: Props) => unknown,
      props: Props,
    ) => {
      if (recording.isOn) {
        recording.itemProps.push({
          ...(props as Record<string, unknown>),
        })
      }

      recording.itemDepth += 1

      try {
        return render(props)
      } finally {
        recording.itemDepth -= 1
      }
    },
)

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
    useRovingFocus: ((...args) =>
      callLogicHook("useRovingFocus", () =>
        original.useRovingFocus(...args),
      )) as typeof original.useRovingFocus,
    useSinglePicker: ((...args) =>
      callLogicHook("useSinglePicker", () =>
        original.useSinglePicker(...args),
      )) as typeof original.useSinglePicker,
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
      ) => renderItem(original.AccordionSection, props),
    }
  },
)

vi.mock(
  "./RadioGroup/RadioGroupOption.tsx",
  async (importOriginal) => {
    const original =
      await importOriginal<
        typeof import("./RadioGroup/RadioGroupOption.tsx")
      >()

    return {
      ...original,
      RadioGroupOption: (
        props: ComponentProps<
          typeof original.RadioGroupOption
        >,
      ) => renderItem(original.RadioGroupOption, props),
    }
  },
)

vi.mock(
  "./SegmentedControl/SegmentedOption.tsx",
  async (importOriginal) => {
    const original =
      await importOriginal<
        typeof import("./SegmentedControl/SegmentedOption.tsx")
      >()

    return {
      ...original,
      SegmentedOption: (
        props: ComponentProps<
          typeof original.SegmentedOption
        >,
      ) => renderItem(original.SegmentedOption, props),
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
      useBuiltAgentEntry: ((build) =>
        callLogicHook("useBuiltAgentEntry", () =>
          original.useBuiltAgentEntry(countBuilds(build)),
        )) as typeof original.useBuiltAgentEntry,
      useBuiltAgentEntryNode: ((build) =>
        callLogicHook("useBuiltAgentEntryNode", () =>
          original.useBuiltAgentEntryNode(
            countBuilds(build),
          ),
        )) as typeof original.useBuiltAgentEntryNode,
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
 * than the focus tracking's: see `FOCUS_BASELINE`.
 */
const watchElementMaps = () => {
  const elements: Element[] = []

  const { delete: remove, get, set } = Map.prototype

  const note = (value: unknown) => {
    if (
      value instanceof Element &&
      !FOCUS_BASELINE.roles.includes(
        value.getAttribute("role") ?? "",
      )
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

/** Renders `element` with no provider, recording hooks and item props. */
const recordRender = async (element: ReactNode) => {
  const container = document.createElement("div")

  document.body.append(container)

  const root = createRoot(container)

  recording.hooks = []

  recording.itemProps = []

  recording.isOn = true

  try {
    await act(async () => {
      root.render(element)
    })
  } finally {
    recording.isOn = false
  }

  const { hooks, itemProps } = recording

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

  return { functionRefs, hooks: [...hooks], itemProps }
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
  "useBuiltAgentEntryNode",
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

  expect(accordion.itemProps.length).toBeGreaterThan(0)

  for (const props of accordion.itemProps) {
    expect(Object.keys(props).sort()).toEqual(
      MASTER_SECTION_PROPS,
    )
  }

  // No closure made per section: every section shares each callback.
  const [first, ...rest] = accordion.itemProps

  for (const props of rest) {
    for (const [name, value] of Object.entries(props)) {
      if (typeof value === "function") {
        expect(value).toBe(first?.[name])
      }
    }
  }

  expect(accordion.functionRefs).toEqual([])
})

/**
 * A radio group's and a segmented control's hooks before the bridge
 * (`afbd7f6`), in their order, each from `@charcuterie/logic` or
 * React, with the seam's one where it now sits. Both called the same.
 */
const PRE_BRIDGE_PICKER_HOOKS = {
  after: ["useCallback", "useEffect", "useEffect"],
  before: [
    "useRef",
    "useRef",
    "useSinglePicker",
    "useRovingFocus",
  ],
  seam: "useBuiltAgentEntry",
}

const PICKERS = [
  {
    // Each option's props before the bridge.
    optionProps: [
      "isChecked",
      "isReadOnly",
      "item",
      "itemShape",
      "onChoose",
      "registerFocus",
      "registerSelection",
      "size",
      "tabIndex",
      "trackElement",
    ],
    render: () => (
      <RadioGroup
        items={[
          { label: "Fast", value: "fast" },
          { label: "Slow", value: "slow" },
        ]}
        label="Speed"
      />
    ),
  },
  {
    optionProps: [
      "isChecked",
      "isFullWidth",
      "item",
      "onChoose",
      "registerFocus",
      "registerSelection",
      "size",
      "tabIndex",
      "trackElement",
    ],
    render: () => (
      <SegmentedControl
        items={[
          { label: "Day", value: "day" },
          { label: "Week", value: "week" },
        ]}
        label="Range"
      />
    ),
  },
]

test("without a provider, a radio group and a segmented control call their pre-bridge hooks and the seam's, pass their pre-bridge props, and do no agent work beyond them", async () => {
  const expected = [
    ...PRE_BRIDGE_PICKER_HOOKS.before,
    PRE_BRIDGE_PICKER_HOOKS.seam,
    ...PRE_BRIDGE_PICKER_HOOKS.after,
  ]

  for (const { optionProps, render } of PICKERS) {
    const elements = watchElementMaps()

    const picker = await recordRender(render())

    vi.restoreAllMocks()

    // Each render calls exactly those hooks, in order.
    expect(picker.hooks.length).toBeGreaterThan(0)

    expect(picker.hooks.length % expected.length).toBe(0)

    for (
      let start = 0;
      start < picker.hooks.length;
      start += expected.length
    ) {
      expect(
        picker.hooks.slice(start, start + expected.length),
      ).toEqual(expected)
    }

    expect(picker.itemProps.length).toBeGreaterThan(0)

    for (const props of picker.itemProps) {
      expect(Object.keys(props).sort()).toEqual(optionProps)
    }

    // No closure made per option, but the focus tracking's.
    const [first, ...rest] = picker.itemProps

    for (const props of rest) {
      for (const [name, value] of Object.entries(props)) {
        if (
          typeof value === "function" &&
          !FOCUS_BASELINE.itemClosures.includes(name)
        ) {
          expect(value).toBe(first?.[name])
        }
      }
    }

    // A ref callback only on each option, for the focus tracking.
    expect(picker.functionRefs.length).toBe(2)

    for (const element of picker.functionRefs) {
      expect(
        FOCUS_BASELINE.roles.includes(
          element.getAttribute("role") ?? "",
        ),
      ).toBe(true)
    }

    // No element written into a map but the focus tracking's.
    expect(elements).toEqual([])
  }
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
