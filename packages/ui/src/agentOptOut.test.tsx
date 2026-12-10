/**
 * Outside a provider, `Tabs`, `Accordion`, `RadioGroup`, and
 * `SegmentedControl`, and phase 5b's DOM-owned controls, `Button`,
 * `IconButton`, `Checkbox`, `Switch`, `Slider`, `Field`, `TextLink`,
 * `ButtonLink`, `UnstyledLink`, a routed `Tabs`' links, and phase
 * 5c's `Picker` and `CatalogPicker`, and phase 5e's `BadgeButton`, do
 * the work they did before the agent bridge
 * (`afbd7f6`), plus the seam's own hooks: one context read, one ref,
 * and two layout effects. Phase 5d's lists, `DataTable`,
 * `GroupedList`, `Board`, and `ReorderList`, add one context read,
 * and render no row scope. No agent work beyond that: no place
 * wrapper, no ref callback, no element map or capture written, and no
 * closure or prop made for each item. No component builds its
 * descriptor either: each passes a function, which only a provider
 * calls.
 *
 * **Baseline exemptions.** Work that predates the bridge is allowed,
 * and is listed in `PRE_BRIDGE_BASELINE`: a tab list, a radio group,
 * and a segmented control each track their tabs' or options' elements
 * to move focus. Each item's `trackElement` closure, the ref callback
 * on its element that calls it, and the exact writes it makes into
 * the one focus map, each the item's own element under its key, are
 * that focus tracking. Any other write, of an element or of a record
 * holding one, fails the bar. The tab
 * list's own ref callback, which keeps the list for revealing the
 * current tab, predates the bridge too. Each is unchanged since
 * `afbd7f6`.
 *
 * A component's hooks are recorded by name as it calls them: React's
 * own, and each `@charcuterie/logic` hook as one, with its own calls
 * left out. The logic suite's `optOutEffects.browser.test.ts` pins
 * what `useAgentEntryNode` calls inside, without a provider.
 */

import { AgentRegistryProvider } from "@charcuterie/logic/agent/react"
import type { ComponentProps, ReactNode, Ref } from "react"
import {
  act,
  createElement,
  createRef,
  StrictMode,
} from "react"
import { createRoot } from "react-dom/client"
import { afterEach, expect, test, vi } from "vitest"

import { Accordion } from "./Accordion/Accordion.tsx"
import { BadgeButton } from "./BadgeButton/BadgeButton.tsx"
import { Board } from "./Board/Board.tsx"
import { Button } from "./Button/Button.tsx"
import { ButtonLink } from "./ButtonLink/ButtonLink.tsx"
import { CatalogPicker } from "./CatalogPicker/CatalogPicker.tsx"
import { Checkbox } from "./Checkbox/Checkbox.tsx"
import { DataTable } from "./DataTable/DataTable.tsx"
import { Field } from "./Field/Field.tsx"
import { GroupedList } from "./GroupedList/GroupedList.tsx"
import { IconButton } from "./IconButton/IconButton.tsx"
import { Listbox } from "./Listbox/Listbox.tsx"
import { NavLink } from "./Nav/NavLink.tsx"
import { Picker } from "./Picker/Picker.tsx"
import { RadioGroup } from "./RadioGroup/RadioGroup.tsx"
import { ReorderList } from "./ReorderList/ReorderList.tsx"
import { RouterLinkProvider } from "./RouterLink/RouterLinkProvider.tsx"
import { UnstyledLink } from "./RouterLink/UnstyledLink.tsx"
import { SegmentedControl } from "./SegmentedControl/SegmentedControl.tsx"
import { Slider } from "./Slider/Slider.tsx"
import { Switch } from "./Switch/Switch.tsx"
import { Tabs } from "./Tabs/Tabs.tsx"
import { TextLink } from "./TextLink/TextLink.tsx"

;(
  globalThis as unknown as Record<string, boolean>
).IS_REACT_ACT_ENVIRONMENT = true

/**
 * What predates the agent bridge (`afbd7f6`), so the bar allows it:
 * `trackElement`, the closure each tab or option is given for the
 * focus tracking, made for each item before the bridge too. The focus
 * map's writes and the ref callbacks are checked for each component,
 * against what it did before the bridge.
 */
const PRE_BRIDGE_BASELINE = {
  itemClosures: ["trackElement"],
}

/** How many times a place wrapper rendered. */
const places = vi.hoisted(() => ({ renders: 0 }))

/** How many times a row scope rendered. */
const rows = vi.hoisted(() => ({ renders: 0 }))

/** The real `Component`, with each render counted on `counter`. */
const countRenders = vi.hoisted(
  () =>
    <Props extends object>(
      Component: (props: Props) => ReactNode,
      counter: { renders: number },
    ) =>
    (props: Props) => {
      counter.renders += 1

      return createElement(Component, props)
    },
)

/** Each `useAgentControl` call: its kind, and whether it returned its own `ref`. */
const controlCalls = vi.hoisted(() => ({
  /** How many times a component asked the seam for a part's ref. */
  parts: 0,
  calls: [] as {
    isRefReturned: boolean
    kind: unknown
    ref: unknown
  }[],
}))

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

      const build = input as unknown as (
        ...args: unknown[]
      ) => unknown

      // Passes on exactly the arguments it is given, so a builder
      // sees the composite only where the hook gives it one.
      return ((...args: unknown[]) => {
        descriptors.builds += 1

        return build(...args)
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

/** Calls a hook, recorded as one, with its own calls left out. */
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
    useClonedChild: ((...args) =>
      callLogicHook("useClonedChild", () =>
        original.useClonedChild(...args),
      )) as typeof original.useClonedChild,
    useSinglePicker: ((...args) =>
      callLogicHook("useSinglePicker", () =>
        original.useSinglePicker(...args),
      )) as typeof original.useSinglePicker,
    useUniqueId: (() =>
      callLogicHook("useUniqueId", () =>
        original.useUniqueId(),
      )) as typeof original.useUniqueId,
    useVisibility: ((...args) =>
      callLogicHook("useVisibility", () =>
        original.useVisibility(...args),
      )) as typeof original.useVisibility,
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

// `Tabs`' own hook, recorded as one.
vi.mock(
  "./Tabs/useRevealCurrentTab.ts",
  async (importOriginal) => {
    const original =
      await importOriginal<
        typeof import("./Tabs/useRevealCurrentTab.ts")
      >()

    return {
      ...original,
      useRevealCurrentTab: ((...args) =>
        callLogicHook("useRevealCurrentTab", () =>
          original.useRevealCurrentTab(...args),
        )) as typeof original.useRevealCurrentTab,
    }
  },
)

vi.mock("./Tabs/TabTrigger.tsx", async (importOriginal) => {
  const original =
    await importOriginal<
      typeof import("./Tabs/TabTrigger.tsx")
    >()

  return {
    ...original,
    TabTrigger: (
      props: ComponentProps<typeof original.TabTrigger>,
    ) => renderItem(original.TabTrigger, props),
  }
})

// A routed tab, with its props recorded and its own hooks left out of
// its bar's. Its own hooks are checked on the real one, below.
vi.mock("./Tabs/TabLink.tsx", async (importOriginal) => {
  const original =
    await importOriginal<
      typeof import("./Tabs/TabLink.tsx")
    >()

  return {
    ...original,
    TabLink: (
      props: ComponentProps<typeof original.TabLink>,
    ) => renderItem(original.TabLink, props),
  }
})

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
      useAgentControl: ((...args) =>
        callLogicHook("useAgentControl", () => {
          const returned = original.useAgentControl(...args)

          controlCalls.calls.push({
            isRefReturned: returned === args[0],
            kind: args[2],
            ref: args[0],
          })

          return returned
        })) as typeof original.useAgentControl,
      useNativeAgentControl: ((...args) =>
        callLogicHook("useNativeAgentControl", () =>
          original.useNativeAgentControl(...args),
        )) as typeof original.useNativeAgentControl,
      trackAgentControlPart: ((...args) => {
        controlCalls.parts += 1

        return original.trackAgentControlPart(...args)
      }) as typeof original.trackAgentControlPart,
      useBuiltAgentControl: ((ref, build) =>
        callLogicHook("useBuiltAgentControl", () =>
          original.useBuiltAgentControl(
            ref,
            countBuilds(build),
          ),
        )) as typeof original.useBuiltAgentControl,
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
      useBuiltAgentEntryInComposite: ((build) =>
        callLogicHook("useBuiltAgentEntryInComposite", () =>
          original.useBuiltAgentEntryInComposite(
            countBuilds(build),
          ),
        )) as typeof original.useBuiltAgentEntryInComposite,
      useBuiltAgentEntryNodeInComposite: ((build) =>
        callLogicHook(
          "useBuiltAgentEntryNodeInComposite",
          () =>
            original.useBuiltAgentEntryNodeInComposite(
              countBuilds(build),
            ),
        )) as typeof original.useBuiltAgentEntryNodeInComposite,
      AgentOwnedPlaceScope: countRenders(
        original.AgentOwnedPlaceScope,
        places,
      ),
      AgentRowScope: countRenders(
        original.AgentRowScope,
        rows,
      ),
    }
  },
)

afterEach(() => {
  vi.restoreAllMocks()
})

/**
 * A map operation on an element, or on a record holding one as its
 * `element`, as an attachment store keeps it.
 */
type ElementWrite = {
  element: Element
  isRecord: boolean
  key: unknown
  map: Map<unknown, unknown>
  operation: "delete" | "set"
}

/** The element `value` is, or holds as its `element`. */
const toWrittenElement = (value: unknown) => {
  if (value instanceof Element) {
    return { element: value, isRecord: false }
  }

  const element = (value as { element?: unknown } | null)
    ?.element

  return element instanceof Element
    ? { element, isRecord: true }
    : null
}

/** Every element a render wrote into a map or removed from one. */
const watchElementMaps = () => {
  const writes: ElementWrite[] = []

  const { delete: remove, get, set } = Map.prototype

  const note = (
    map: Map<unknown, unknown>,
    key: unknown,
    value: unknown,
    operation: ElementWrite["operation"],
  ) => {
    const written = toWrittenElement(value)

    if (written) {
      writes.push({ ...written, key, map, operation })
    }
  }

  vi.spyOn(Map.prototype, "set").mockImplementation(
    function (
      this: Map<unknown, unknown>,
      key: unknown,
      value: unknown,
    ) {
      note(this, key, value, "set")

      return set.call(this, key, value)
    },
  )

  vi.spyOn(Map.prototype, "delete").mockImplementation(
    function (this: Map<unknown, unknown>, key: unknown) {
      note(this, key, get.call(this, key), "delete")

      return remove.call(this, key)
    },
  )

  return writes
}

/**
 * The tabs or options a component rendered, by key: each item's label
 * is its key, capitalized. A plain object, not a `Map`, whose
 * constructor would call the watched `set`.
 */
const readFocusElements = (
  container: Element,
): Readonly<Record<string, Element>> =>
  Object.fromEntries(
    [
      ...container.querySelectorAll(
        '[role="tab"], [role="radio"]',
      ),
    ].map((element) => [
      element.textContent?.trim().toLowerCase() ?? "",
      element,
    ]),
  )

/**
 * Exactly the map operations a component made before the bridge, and
 * no other: its focus tracking writes each tab or option, by its key,
 * as the raw element, into one map, in `expected`'s order. `[]` for a
 * component that wrote none.
 */
const expectFocusWrites = (
  writes: readonly ElementWrite[],
  elements: Readonly<Record<string, Element>>,
  expected: readonly (readonly [
    ElementWrite["operation"],
    string,
  ])[],
) => {
  expect(
    writes.map(({ element, isRecord, key, operation }) => ({
      element,
      isRecord,
      key,
      operation,
    })),
  ).toEqual(
    expected.map(([operation, key]) => ({
      element: elements[key],
      isRecord: false,
      key,
      operation,
    })),
  )

  // `toEqual` compares DOM nodes with `isEqualNode`, so a clone of the
  // rendered element would pass it. Each write must hold the rendered
  // element itself.
  writes.forEach(({ element }, index) => {
    const [, key] = expected[index] ?? []

    expect(element).toBe(elements[key ?? ""])
  })

  expect(new Set(writes.map(({ map }) => map)).size).toBe(
    expected.length === 0 ? 0 : 1,
  )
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

  const writes = watchElementMaps()

  await act(async () => {
    root.render(render(1))
  })

  await act(async () => {
    root.render(render(2))
  })

  vi.restoreAllMocks()

  const placeRenders = places.renders

  const elements = readFocusElements(container)

  await act(async () => {
    root.unmount()
  })

  container.remove()

  return { elements, placeRenders, writes }
}

test("without a provider, tabs write only their pre-bridge focus map, no panel, and render no place", async () => {
  const { elements, placeRenders, writes } =
    await renderTwice((count) => (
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
    ))

  expect(placeRenders).toBe(0)

  // Each tab's ref callback is a new closure each render, so React
  // detaches the old one and attaches the new one, as it did before
  // the bridge. Every operation is a tab's own element, raw.
  expectFocusWrites(writes, elements, [
    ["set", "settings"],
    ["set", "log"],
    ["delete", "settings"],
    ["delete", "log"],
    ["set", "settings"],
    ["set", "log"],
    ["delete", "settings"],
    ["delete", "log"],
    ["set", "settings"],
    ["set", "log"],
  ])
})

test("without a provider, an accordion writes no header into a map and renders no place", async () => {
  const { elements, placeRenders, writes } =
    await renderTwice((count) => (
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
    ))

  expect(placeRenders).toBe(0)

  expectFocusWrites(writes, elements, [])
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

  const elements = readFocusElements(container)

  await act(async () => {
    root.unmount()
  })

  container.remove()

  return {
    elements,
    functionRefs,
    hooks: [...hooks],
    itemProps,
  }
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
 * Each component's hooks before the bridge (`afbd7f6`), in their
 * order, each from React, `@charcuterie/logic`, or its own module,
 * then the seam's one where it now sits; its items' props before the
 * bridge; the roles of the elements it set a ref callback on before
 * the bridge; and its focus map's exact operations.
 */
/**
 * A focus map's exact operations over one render and its unmount, as
 * the code before the bridge makes them: each item's ref callback is a
 * new closure each render, so React detaches and attaches it again
 * when the component renders once more as it settles, then detaches
 * it on unmount. Every operation is the item's own element, raw.
 */
const focusWritesFor = (first: string, second: string) =>
  [
    ["set", first],
    ["set", second],
    ["delete", first],
    ["delete", second],
    ["set", first],
    ["set", second],
    ["delete", first],
    ["delete", second],
  ] as const

const PRE_BRIDGE_GROUPS = [
  {
    focusWrites: focusWritesFor("settings", "log"),
    hooks: [
      "useUniqueId",
      "useRef",
      "useRef",
      "useSinglePicker",
      "useRovingFocus",
      "useRevealCurrentTab",
      "useCallback",
      "useEffect",
      "useEffect",
      "useBuiltAgentEntryNode",
    ],
    itemProps: [
      "id",
      "isSelected",
      "onSelect",
      "orientation",
      "panelId",
      "registerFocus",
      "registerSelection",
      "tab",
      "tabIndex",
      "trackElement",
    ],
    name: "Tabs",
    // The tab list keeps itself for revealing the current tab, and
    // each tab is tracked for focus.
    refRoles: ["tab", "tab", "tablist"],
    render: () => (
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
    ),
  },
  {
    focusWrites: focusWritesFor("fast", "slow"),
    hooks: [
      "useRef",
      "useRef",
      "useSinglePicker",
      "useRovingFocus",
      "useBuiltAgentEntry",
      "useCallback",
      "useEffect",
      "useEffect",
    ],
    itemProps: [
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
    name: "RadioGroup",
    refRoles: ["radio", "radio"],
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
    focusWrites: focusWritesFor("day", "week"),
    hooks: [
      "useRef",
      "useRef",
      "useSinglePicker",
      "useRovingFocus",
      "useBuiltAgentEntry",
      "useCallback",
      "useEffect",
      "useEffect",
    ],
    itemProps: [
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
    name: "SegmentedControl",
    refRoles: ["radio", "radio"],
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

test.each(PRE_BRIDGE_GROUPS)(
  "without a provider, $name calls its pre-bridge hooks and the seam's, passes its pre-bridge item props, sets its pre-bridge ref callbacks, and makes exactly its pre-bridge focus map's operations",
  async ({
    focusWrites,
    hooks,
    itemProps,
    refRoles,
    render,
  }) => {
    const writes = watchElementMaps()

    const group = await recordRender(render())

    vi.restoreAllMocks()

    // Each render calls exactly those hooks, in order.
    expect(group.hooks.length).toBeGreaterThan(0)

    expect(group.hooks.length % hooks.length).toBe(0)

    for (
      let start = 0;
      start < group.hooks.length;
      start += hooks.length
    ) {
      expect(
        group.hooks.slice(start, start + hooks.length),
      ).toEqual(hooks)
    }

    expect(group.itemProps.length).toBeGreaterThan(0)

    for (const props of group.itemProps) {
      expect(Object.keys(props).sort()).toEqual(itemProps)
    }

    // No closure made per item, but the focus tracking's.
    const [first, ...rest] = group.itemProps

    for (const props of rest) {
      for (const [name, value] of Object.entries(props)) {
        if (
          typeof value === "function" &&
          !PRE_BRIDGE_BASELINE.itemClosures.includes(name)
        ) {
          expect(value).toBe(first?.[name])
        }
      }
    }

    // A ref callback only where one was before the bridge.
    expect(
      group.functionRefs
        .map((element) => element.getAttribute("role"))
        .sort(),
    ).toEqual(refRoles)

    expectFocusWrites(writes, group.elements, focusWrites)
  },
)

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

/*
 * Phase 5b: the DOM-owned controls. Each one's code before the bridge
 * (`afbd7f6`) is the code on `master` before phase 5b, so its hooks,
 * its refs, and its element writes are pinned against that.
 */

/** The ref React keeps on `element`'s fiber, or `undefined`. */
const readFiberRef = (element: Element | null) => {
  if (!element) {
    return undefined
  }

  const fiberKey = Object.keys(element).find((key) =>
    key.startsWith("__reactFiber$"),
  )

  return fiberKey
    ? (
        element as unknown as Record<
          string,
          { ref?: unknown }
        >
      )[fiberKey]?.ref
    : undefined
}

type CallerRef =
  | ((element: Element | null) => void)
  | { current: Element | null }
  | undefined

/**
 * Renders `render(ref)` twice with no provider, as an app does,
 * recording the component's hooks, every element written into a map,
 * and the ref each element of `selectors` carried.
 */
const recordControl = async (
  render: (ref: CallerRef, count: number) => ReactNode,
  ref: CallerRef,
  selectors: readonly string[],
) => {
  const container = document.createElement("div")

  document.body.append(container)

  const root = createRoot(container)

  recording.hooks = []

  recording.itemProps = []

  descriptors.builds = 0

  descriptors.kinds = []

  controlCalls.parts = 0

  const writes = watchElementMaps()

  recording.isOn = true

  try {
    await act(async () => {
      root.render(render(ref, 1))
    })

    await act(async () => {
      root.render(render(ref, 2))
    })
  } finally {
    recording.isOn = false
  }

  const elements = selectors.map((selector) =>
    container.querySelector(selector),
  )

  const result = {
    builds: descriptors.builds,
    elements,
    parts: controlCalls.parts,
    functionRefs: [
      ...container.querySelectorAll("*"),
    ].filter(
      (one) => typeof readFiberRef(one) === "function",
    ),
    hooks: [...recording.hooks],
    itemProps: [...recording.itemProps],
    kinds: [...new Set(descriptors.kinds)],
    refs: elements.map(readFiberRef),
    /** Each object ref's target, read before the unmount clears it. */
    refTargets: elements.map((element) => {
      const ref = readFiberRef(element)

      return typeof ref === "object" && ref !== null
        ? (ref as { current?: unknown }).current
        : undefined
    }),
    writes: [...writes],
  }

  // The map spies stay on through the unmount, so a write a release
  // makes is seen too.
  try {
    await act(async () => {
      root.unmount()
    })
  } finally {
    vi.restoreAllMocks()
  }

  container.remove()

  return {
    ...result,
    unmountWrites: writes.slice(result.writes.length),
  }
}

/** The same elements, in order, each compared by identity. */
const expectSameElements = (
  actual: readonly unknown[],
  expected: readonly unknown[],
) => {
  expect(actual.length).toBe(expected.length)

  actual.forEach((element, index) => {
    expect(element).toBe(expected[index])
  })
}

/** Each control: its hooks before the bridge, then the seam's one. */
const DOM_CONTROLS: {
  /** Before the bridge, the control's element kept a ref of the component's own. */
  hasOwnRef?: boolean
  hooks: readonly string[]
  /** It passes a caller's `ref` on to its control. */
  isRefForwarded: boolean
  name: string
  render: (ref: CallerRef, count: number) => ReactNode
  /** The control, then each other element it rendered. */
  selectors: readonly string[]
}[] = [
  {
    hooks: ["useAgentControl"],
    isRefForwarded: true,
    name: "Button",
    render: (ref, count) => (
      <Button
        ref={ref as Ref<HTMLButtonElement>}
      >{`Save ${count}`}</Button>
    ),
    selectors: ["button"],
  },
  {
    hooks: ["useAgentControl"],
    isRefForwarded: true,
    name: "IconButton",
    render: (ref, count) => (
      <IconButton
        label={`Refresh ${count}`}
        ref={ref as Ref<HTMLButtonElement>}
      >
        R
      </IconButton>
    ),
    selectors: ["button"],
  },
  {
    // `useBadgeShape`'s own hooks, which predate the bridge.
    hooks: [
      "useRef",
      "useState",
      "useEffect",
      "useEffect",
      "useAgentControl",
    ],
    isRefForwarded: true,
    name: "BadgeButton",
    render: (ref, count) => (
      <BadgeButton
        onClick={() => undefined}
        ref={ref as Ref<HTMLButtonElement>}
      >{`Start ${count}`}</BadgeButton>
    ),
    selectors: ["button"],
  },
  {
    hooks: ["useUniqueId", "useAgentControl"],
    isRefForwarded: false,
    name: "Checkbox",
    render: (_ref, count) => (
      <Checkbox
        description={`Hint ${count}`}
        label="Email me"
      />
    ),
    selectors: ['input[type="checkbox"]', "p"],
  },
  {
    hooks: ["useState", "useUniqueId", "useAgentControl"],
    isRefForwarded: false,
    name: "Switch",
    render: (_ref, count) => (
      <Switch label={`Pause ${count}`} />
    ),
    selectors: ['[role="switch"]'],
  },
  {
    hasOwnRef: true,
    hooks: [
      "useUniqueId",
      "useRef",
      "useState",
      "useAgentControl",
    ],
    isRefForwarded: false,
    name: "Slider",
    render: (_ref, count) => (
      <Slider label="Volume" value={count} />
    ),
    selectors: ['[role="slider"]'],
  },
  {
    hooks: [
      "useUniqueId",
      "useNativeAgentControl",
      "useClonedChild",
    ],
    isRefForwarded: true,
    name: "Field",
    render: (ref, count) => (
      <Field
        description="Shown on invoices"
        error={`Required ${count}`}
        label="Name"
        ref={ref as Ref<HTMLElement>}
      >
        <input />
      </Field>
    ),
    selectors: ["input", "p", "p:last-of-type"],
  },
  {
    hooks: ["useContext", "useAgentControl"],
    isRefForwarded: true,
    name: "TextLink",
    render: (ref, count) => (
      <TextLink
        href="/help"
        ref={ref as Ref<HTMLAnchorElement>}
      >{`Help ${count}`}</TextLink>
    ),
    selectors: ["a"],
  },
  {
    hooks: ["useContext", "useAgentControl"],
    isRefForwarded: true,
    name: "ButtonLink",
    render: (ref, count) => (
      <ButtonLink
        href="/billing"
        ref={ref as Ref<HTMLAnchorElement>}
      >{`Billing ${count}`}</ButtonLink>
    ),
    selectors: ["a"],
  },
  {
    hooks: ["useContext", "useAgentControl"],
    isRefForwarded: true,
    name: "UnstyledLink",
    render: (ref, count) => (
      <UnstyledLink
        href="/docs"
        ref={ref as Ref<HTMLAnchorElement>}
      >{`Docs ${count}`}</UnstyledLink>
    ),
    selectors: ["a"],
  },
]

/** A caller's callback ref, the same function for every render. */
const callerCallback = (_element: Element | null) =>
  undefined

test.each(DOM_CONTROLS)(
  "without a provider, $name calls its pre-bridge hooks and the seam's, writes no element into a map, sets no ref callback, and builds nothing",
  async ({ hasOwnRef, hooks, render, selectors }) => {
    const control = await recordControl(
      render,
      undefined,
      selectors,
    )

    expect(control.hooks.length).toBe(hooks.length * 2)

    expect(control.hooks).toEqual([...hooks, ...hooks])

    // Every element the control rendered is still there.
    for (const element of control.elements) {
      expect(element).not.toBeNull()
    }

    expectFocusWrites(control.writes, {}, [])

    expectFocusWrites(control.unmountWrites, {}, [])

    expectSameElements(control.functionRefs, [])

    expect(control.builds).toBe(0)

    // A description or an error asks the seam for nothing.
    expect(control.parts).toBe(0)

    expect(control.kinds).not.toContain("object")

    const [own, ...parts] = control.refs

    if (hasOwnRef) {
      // The track's own ref object, as before the bridge.
      expect(own).toBeTypeOf("object")

      expect(control.refTargets[0]).toBe(
        control.elements[0],
      )
    } else {
      expect(own ?? null).toBeNull()
    }

    // A description or an error gets no ref.
    for (const part of parts) {
      expect(part ?? null).toBeNull()
    }
  },
)

test.each(
  DOM_CONTROLS.filter(
    ({ isRefForwarded }) => isRefForwarded,
  ),
)(
  "without a provider, $name passes the caller's own ref to its control, the same object",
  async ({ render, selectors }) => {
    const objectRef: { current: Element | null } = {
      current: null,
    }

    for (const ref of [objectRef, callerCallback]) {
      const control = await recordControl(
        render,
        ref,
        selectors,
      )

      expect(control.refs[0]).toBe(ref)

      // Only the caller's own callback is a function ref.
      expectSameElements(
        control.functionRefs,
        ref === callerCallback ? [control.elements[0]] : [],
      )

      expectFocusWrites(control.writes, {}, [])

      expectFocusWrites(control.unmountWrites, {}, [])
    }
  },
)

/**
 * `NavLink` is not in `DOM_CONTROLS`: before the bridge, its anchor
 * already took a ref callback of its own, which hands the bar's
 * measuring hook the element, so "sets no ref callback" does not hold
 * for it. Outside a provider, the seam passes that callback on, and
 * the anchor holds it, as before.
 */
test("without a provider, NavLink calls its pre-bridge hook and the seam's, writes no element into a map, keeps its own measuring ref callback, and builds nothing", async () => {
  const tracked: (Element | null)[] = []

  const control = await recordControl(
    (_ref, count) => (
      <NavLink
        isCurrent={false}
        item={{
          href: "/tonight",
          label: `Tonight ${count}`,
        }}
        placement="bar"
        size="sm"
        trackElement={(element) => {
          tracked.push(element)
        }}
      />
    ),
    undefined,
    ["a"],
  )

  expect(control.hooks).toEqual([
    "useContext",
    "useAgentControl",
    "useContext",
    "useAgentControl",
  ])

  expectFocusWrites(control.writes, {}, [])

  expectFocusWrites(control.unmountWrites, {}, [])

  expectSameElements(control.functionRefs, control.elements)

  expect(control.builds).toBe(0)

  expect(control.parts).toBe(0)

  // The measuring callback got the anchor, and `null` at the unmount.
  expect(tracked.at(0)).toBe(control.elements[0])
  expect(tracked.at(-1)).toBeNull()
})

test("without a provider, a routed Tabs calls its pre-bridge hooks, passes its pre-bridge tab props, and each tab calls its pre-bridge hook and the seam's, with no ref", async () => {
  const tabs = [
    { href: "/settings/general", label: "General" },
    { href: "/settings/members", label: "Members" },
    {
      href: "/settings/billing",
      isDisabled: true,
      label: "Billing",
    },
  ]

  const bar = await recordControl(
    (_ref, count) => (
      <Tabs
        activeHref="/settings/general"
        label={`Sections ${count}`}
        tabs={tabs}
      />
    ),
    undefined,
    ["nav", "a", "[aria-disabled]"],
  )

  expect(bar.hooks).toEqual([
    "useRevealCurrentTab",
    "useRevealCurrentTab",
  ])

  expect(bar.itemProps.length).toBe(tabs.length * 2)

  for (const props of bar.itemProps) {
    expect(Object.keys(props).sort()).toEqual([
      "isCurrent",
      "item",
      "orientation",
    ])
  }

  expectSameElements(bar.functionRefs, [])

  // The bar keeps its own ref object, as before; each tab has none.
  expect(bar.refs[0]).toBeTypeOf("object")

  expect(bar.refTargets[0]).toBe(bar.elements[0])

  expect(bar.refs[1] ?? null).toBeNull()

  expect(bar.refs[2] ?? null).toBeNull()

  expectFocusWrites(bar.writes, {}, [])

  expectFocusWrites(bar.unmountWrites, {}, [])

  // The tab itself, unrecorded above as an item.
  const { TabLink } = await vi.importActual<
    typeof import("./Tabs/TabLink.tsx")
  >("./Tabs/TabLink.tsx")

  const tab = await recordControl(
    (_ref, count) => (
      <TabLink
        isCurrent={count === 1}
        item={tabs[0] ?? { href: "/", label: "" }}
        orientation="horizontal"
      />
    ),
    undefined,
    ["a"],
  )

  expect(tab.hooks).toEqual([
    "useContext",
    "useAgentControl",
    "useContext",
    "useAgentControl",
  ])

  expectSameElements(tab.functionRefs, [])

  expect(tab.refs[0] ?? null).toBeNull()

  expectFocusWrites(tab.writes, {}, [])

  expectFocusWrites(tab.unmountWrites, {}, [])
})

const PICKERS = [
  {
    entryHook: "useBuiltAgentEntryInComposite",
    name: "Picker",
    render: (ref: CallerRef, count: number) => (
      <Picker
        label="Region"
        onChange={() => undefined}
        options={[
          { label: `Alpha ${count}`, value: "alpha" },
          { label: "Beta", value: "beta" },
        ]}
        ref={ref as Ref<HTMLButtonElement>}
        value="alpha"
      />
    ),
  },
  {
    // Its node owns the search field's clear button.
    entryHook: "useBuiltAgentEntryNodeInComposite",
    name: "CatalogPicker",
    render: (ref: CallerRef, count: number) => (
      <CatalogPicker
        groups={[{ id: "one", label: "One" }]}
        items={[
          {
            groupId: "one",
            label: `Alpha ${count}`,
            value: "alpha",
          },
        ]}
        label="Model"
        onChange={() => undefined}
        placeholder="Pick one"
        ref={ref as Ref<HTMLButtonElement>}
        value="alpha"
      />
    ),
  },
]

test.each(PICKERS)(
  "without a provider, $name calls the seam's entry hook once a render with a builder it never calls, sets no ref callback of its own, passes the caller's ref to the trigger, and writes nothing",
  async ({ entryHook, render }) => {
    for (const isCallerRef of [false, true]) {
      const attached: (Element | null)[] = []

      const ref: CallerRef = isCallerRef
        ? (element) => {
            attached.push(element)
          }
        : undefined

      controlCalls.calls = []

      const control = await recordControl(render, ref, [
        "button",
      ])

      const seamHooks = control.hooks.filter(
        (hook) =>
          hook.startsWith("useBuilt") ||
          hook.startsWith("useAgent") ||
          hook === "useNativeAgentControl",
      )

      // Each render of the picker calls its visibility core once, and
      // nothing else in a closed picker calls it, so it counts them.
      const renders = control.hooks.filter(
        (hook) => hook === "useVisibility",
      ).length

      expect(renders).toBeGreaterThanOrEqual(2)

      // Exactly one entry hook a render, for the whole picker: no
      // control hook for its trigger, and no other seam hook.
      expect(seamHooks).toEqual(
        Array.from({ length: renders }, () => entryHook),
      )

      expect(controlCalls.calls).toEqual([])

      expect(control.kinds).toEqual(["function"])

      expect(control.builds).toBe(0)

      // The trigger keeps the one ref callback it had before the
      // bridge, the overlay's, and no other element has one.
      expectSameElements(control.functionRefs, [
        control.elements[0],
      ])

      expect(control.parts).toBe(0)

      expectFocusWrites(control.writes, {}, [])

      expectFocusWrites(control.unmountWrites, {}, [])

      // The caller's ref reaches the trigger, and is released with it.
      expect(attached).toEqual(
        isCallerRef ? [control.elements[0], null] : [],
      )
    }
  },
)

test("without a provider, an open standalone Listbox calls no seam hook, reads no context, and writes nothing, as before the bridge", async () => {
  const control = await recordControl(
    (ref, count) => (
      <Listbox
        isVisible
        onDismiss={() => undefined}
        onSelect={() => undefined}
        options={[
          { label: `Alpha ${count}`, value: "alpha" },
          { label: "Beta", value: "beta" },
        ]}
        selectedValue="beta"
        trigger={
          <button
            ref={ref as Ref<HTMLButtonElement>}
            type="button"
          >
            Open
          </button>
        }
      />
    ),
    undefined,
    ["button"],
  )

  // No seam hook, and no context read of the bridge's: the six reads
  // over these renders are floating-ui's, as on master. A copy of
  // master's `Listbox`, recorded the same way, called the very same
  // hooks in the same order.
  expect(
    control.hooks.filter(
      (hook) =>
        hook.startsWith("useBuilt") ||
        hook.startsWith("useAgent") ||
        hook === "useNativeAgentControl",
    ),
  ).toEqual([])

  expect(
    control.hooks.filter((hook) => hook === "useContext"),
  ).toHaveLength(6)

  expect(control.builds).toBe(0)

  expect(control.parts).toBe(0)

  // Its only writes are its own focus map's, which predates the
  // bridge: each option's own element, under its value, in one map.
  const writes = [
    ...control.writes,
    ...control.unmountWrites,
  ]

  expect(writes.length).toBeGreaterThan(0)

  expect(new Set(writes.map(({ map }) => map)).size).toBe(1)

  for (const { element, isRecord, key } of writes) {
    expect(isRecord).toBe(false)

    expect((element as Element).getAttribute("role")).toBe(
      "option",
    )

    expect(
      (element as Element).textContent?.startsWith(
        key === "alpha" ? "Alpha" : "Beta",
      ),
    ).toBe(true)
  }
})

/** Renders `element` and unmounts it, and returns nothing. */
const renderOnce = async (element: ReactNode) => {
  const container = document.createElement("div")

  document.body.append(container)

  const root = createRoot(container)

  await act(async () => {
    root.render(element)
  })

  await act(async () => {
    root.unmount()
  })

  container.remove()
}

const ROUTED_LINKS = [
  {
    keys: [
      "children",
      "className",
      "href",
      "rel",
      "target",
    ],
    name: "TextLink",
    render: (ref?: Ref<HTMLAnchorElement>) => (
      <TextLink href="/help" {...(ref ? { ref } : {})}>
        Help
      </TextLink>
    ),
  },
  {
    keys: [
      "children",
      "className",
      "href",
      "rel",
      "target",
    ],
    name: "ButtonLink",
    render: (ref?: Ref<HTMLAnchorElement>) => (
      <ButtonLink href="/billing" {...(ref ? { ref } : {})}>
        Billing
      </ButtonLink>
    ),
  },
  {
    keys: ["children", "href"],
    name: "UnstyledLink",
    render: (ref?: Ref<HTMLAnchorElement>) => (
      <UnstyledLink href="/docs" {...(ref ? { ref } : {})}>
        Docs
      </UnstyledLink>
    ),
  },
]

test.each(ROUTED_LINKS)(
  "without a provider, $name passes an injected router link exactly the props it passed before the bridge: a ref only when the caller gave one",
  async ({ keys, render }) => {
    const received: Record<string, unknown>[] = []

    const link = (props: Record<string, unknown>) => {
      received.push(props)

      return createElement("a", props)
    }

    const objectRef = createRef<HTMLAnchorElement>()

    for (const ref of [undefined, objectRef]) {
      received.length = 0

      await renderOnce(
        <RouterLinkProvider link={link}>
          {render(ref)}
        </RouterLinkProvider>,
      )

      expect(received.length).toBeGreaterThan(0)

      for (const props of received) {
        expect(Object.keys(props).sort()).toEqual(
          ref ? [...keys, "ref"].sort() : keys,
        )

        expect(Object.hasOwn(props, "ref")).toBe(
          Boolean(ref),
        )

        if (ref) {
          expect(props.ref).toBe(ref)
        }
      }
    }
  },
)

test("without a provider, a routed Tabs passes an injected router link exactly the props it passed before the bridge, with no ref", async () => {
  const received: Record<string, unknown>[] = []

  const link = (props: Record<string, unknown>) => {
    received.push(props)

    return createElement("a", props)
  }

  await renderOnce(
    <RouterLinkProvider link={link}>
      <Tabs
        activeHref="/settings/general"
        label="Sections"
        tabs={[
          { href: "/settings/general", label: "General" },
          { href: "/settings/members", label: "Members" },
        ]}
      />
    </RouterLinkProvider>,
  )

  expect(received.length).toBeGreaterThan(0)

  for (const props of received) {
    expect(Object.keys(props).sort()).toEqual([
      "aria-current",
      "children",
      "className",
      "href",
      "rel",
      "target",
    ])

    expect(Object.hasOwn(props, "ref")).toBe(false)
  }
})

test.each(
  DOM_CONTROLS.filter(
    ({ isRefForwarded }) => isRefForwarded,
  ),
)(
  "without a provider, in StrictMode, $name calls the caller's callback ref as a plain element does",
  async ({ render, selectors }) => {
    const readSequence = async (
      element: (ref: CallerRef) => ReactNode,
    ) => {
      const calls: (Element | null)[] = []

      const ref = (one: Element | null) => {
        calls.push(one)
      }

      const container = document.createElement("div")

      document.body.append(container)

      const root = createRoot(container)

      await act(async () => {
        root.render(<StrictMode>{element(ref)}</StrictMode>)
      })

      const rendered = container.querySelector(
        selectors[0] ?? "*",
      )

      await act(async () => {
        root.render(<StrictMode>{element(ref)}</StrictMode>)
      })

      await act(async () => {
        root.unmount()
      })

      container.remove()

      // Each element call holds the control itself.
      for (const call of calls) {
        if (call !== null) {
          expect(call).toBe(rendered)
        }
      }

      return calls.map((call) =>
        call === null ? null : "element",
      )
    }

    const control = await readSequence((ref) =>
      render(ref, 1),
    )

    // The same tag, with the same callback, and nothing in between.
    const plain = await readSequence((ref) =>
      createElement(
        selectors[0] === "a"
          ? "a"
          : selectors[0] === "input"
            ? "input"
            : "button",
        {
          ref,
        },
      ),
    )

    expect(control).toEqual(plain)
  },
)

/**
 * The four lists whose rows are agent row scopes (phase 5d), each
 * with a label getter that counts its calls. `DataTable` takes its
 * label from `getRowLabel`, which only the agent bridge reads.
 */
const renderRowLists = (getRowLabel: () => string) => (
  <>
    <DataTable
      columns={[
        {
          header: "Name",
          key: "name",
          renderCell: (row: { id: string }) => row.id,
        },
      ]}
      getRowKey={(row) => row.id}
      getRowLabel={getRowLabel}
      label="Members"
      rows={[{ id: "sam" }, { id: "ada" }]}
    />
    <GroupedList
      groups={[
        {
          heading: "Screens",
          items: [{ key: "lobby", label: "Lobby" }],
          key: "screens",
        },
      ]}
    />
    <Board
      label="Work"
      laneLayout="rows"
      lanes={[
        {
          items: [{ key: "t1", title: "Fix the login" }],
          key: "todo",
          label: "Todo",
        },
      ]}
    />
    <ReorderList
      items={[{ key: "a", label: "Alpha" }]}
      label="Queue"
      onReorder={() => undefined}
      renderItem={({ item }) => item.label}
    />
  </>
)

/** How many row scopes rendered, and label calls, for one mount. */
const countRowWork = async (
  wrap: (child: ReactNode) => ReactNode,
) => {
  const container = document.createElement("div")

  document.body.append(container)

  const root = createRoot(container)

  const getRowLabel = vi.fn(() => "Row")

  rows.renders = 0

  await act(async () => {
    root.render(wrap(renderRowLists(getRowLabel)))
  })

  const result = {
    labelCalls: getRowLabel.mock.calls.length,
    renders: rows.renders,
  }

  await act(async () => {
    root.unmount()
  })

  container.remove()

  return result
}

test("without a provider, DataTable, GroupedList, Board, and ReorderList render no row scope and never call getRowLabel", async () => {
  expect(await countRowWork((child) => child)).toEqual({
    labelCalls: 0,
    renders: 0,
  })
})

// A positive control: inside a provider, the same lists render one
// row scope for each of their five rows, and the table asks for its
// two rows' names.
test("inside a provider, the same lists render a row scope for each row", async () => {
  const counts = await countRowWork((child) => (
    <AgentRegistryProvider>{child}</AgentRegistryProvider>
  ))

  expect(counts.renders).toBeGreaterThanOrEqual(5)

  expect(counts.labelCalls).toBeGreaterThanOrEqual(2)
})
