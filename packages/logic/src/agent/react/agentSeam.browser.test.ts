/**
 * The React seam in a real render, in the same Chromium the
 * conformance suite runs in. What only a render can show: effects
 * register and release, a child's effects run before its parent's, a
 * portal keeps its logical parent, and a hook's `getState` answers
 * before React re-renders.
 *
 * `createElement` rather than JSX, because this project has no JSX
 * plugin in its browser config.
 */

import type { ReactNode } from "react"
import {
  act,
  createElement,
  StrictMode,
  Suspense,
  use,
  useRef,
  useState,
} from "react"
import { createPortal } from "react-dom"
import { createRoot } from "react-dom/client"
import { expect, test, vi } from "vitest"

import { useMultiplePicker } from "../../react/useMultiplePicker.ts"
import { useRovingFocus } from "../../react/useRovingFocus.ts"
import { useSinglePicker } from "../../react/useSinglePicker.ts"
import { useStatus } from "../../react/useStatus.ts"
import { useVisibility } from "../../react/useVisibility.ts"
import { useVisibilityGroup } from "../../react/useVisibilityGroup.ts"
import { runAsAgentChange } from "../agentChange.ts"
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
  AgentPlaceScope,
  AgentRegion,
  AgentRegistryProvider,
  AgentRowScope,
  getIsAgentChange,
  useAgentEntry,
  useAgentRegistry,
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

const Entry = (
  props: Partial<AgentEntryDescriptor> & { label: string },
) => {
  // A composite's part counts as hidden without an element.
  const elementRef = useRef<HTMLSpanElement>(null)

  useAgentEntry({
    component: "Fake",
    getElement: () => elementRef.current,
    kind: "button",
    ownership: "dom",
    ...props,
  })

  return createElement(
    "span",
    { ref: elementRef },
    props.label,
  )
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

test("an entry registers on mount, keeps its ref while props change, and releases on unmount", async () => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  const view = await render(
    withProvider(
      registry,
      createElement(Entry, { label: "Save" }),
    ),
  )

  expect(getEntries(registry)).toMatchObject([
    { label: "Save", ref: "testc1" },
  ])

  await view.rerender(
    withProvider(
      registry,
      createElement(Entry, { label: "Save changes" }),
    ),
  )

  // Read through the latest-ref: the label follows, the ref stays.
  expect(getEntries(registry)).toMatchObject([
    { label: "Save changes", ref: "testc1" },
  ])

  await view.unmount()

  expect(getEntries(registry)).toEqual([])
})

test("under StrictMode's double effects, a control is still one entry", async () => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  const view = await render(
    createElement(
      StrictMode,
      null,
      withProvider(
        registry,
        createElement(
          AgentPlaceScope,
          { label: "Settings" },
          createElement(Entry, { label: "Save" }),
        ),
      ),
    ),
  )

  expect(
    getEntries(registry).map(({ label, place }) => ({
      label,
      place,
    })),
  ).toEqual([{ label: "Save", place: undefined }])

  await view.unmount()
})

test("nested places chain outermost first, though children's effects run first", async () => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  const view = await render(
    withProvider(
      registry,
      createElement(
        AgentPlaceScope,
        { getIsShown: () => false, label: "Notifications" },
        createElement(
          AgentPlaceScope,
          { label: "Email" },
          createElement(Entry, {
            label: "Deploy failures",
          }),
        ),
      ),
    ),
  )

  expect(getEntries(registry)).toMatchObject([
    {
      isShown: false,
      label: "Deploy failures",
      place: "Notifications > Email",
    },
  ])

  await view.unmount()
})

test("a portal keeps its logical place and its region's marks, and a mark can be lifted", async () => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  const page = (isHidden: boolean) =>
    withProvider(
      registry,
      createElement(
        AgentPlaceScope,
        // Closed, so the snapshot prints `place`.
        { getIsShown: () => false, label: "Members" },
        createElement(
          AgentRegion,
          { isHidden },
          createPortal(
            createElement(Entry, {
              label: "Confirm removal",
            }),
            document.body,
          ),
        ),
      ),
    )

  const view = await render(page(true))

  expect(
    view.container.querySelector("[data-agent-hidden]"),
  ).not.toBeNull()

  expect(getEntries(registry)).toEqual([])

  await view.rerender(page(false))

  expect(
    view.container.querySelector("[data-agent-hidden]"),
  ).toBeNull()

  // Same identity for the region, so the entry keeps its ref.
  expect(getEntries(registry)).toMatchObject([
    {
      label: "Confirm removal",
      place: "Members",
      ref: "testc1",
    },
  ])

  await view.unmount()
})

test("a row binds its entries to its key: a new key is a new row, with new refs", async () => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  const row = (rowKey: string, rowLabel: string) =>
    withProvider(
      registry,
      createElement(
        AgentRowScope,
        { rowKey, rowLabel },
        createElement(Entry, { label: "Remove" }),
      ),
    )

  const view = await render(row("sam", "Sam Rivera"))

  expect(getEntries(registry)).toMatchObject([
    { label: "Remove", ref: "testc1", row: "Sam Rivera" },
  ])

  await view.rerender(row("sam", "Sam R."))

  expect(getEntries(registry)).toMatchObject([
    { ref: "testc1", row: "Sam R." },
  ])

  await view.rerender(row("alex", "Alex Kim"))

  const [entry] = getEntries(registry)

  expect(entry).toMatchObject({ row: "Alex Kim" })

  expect(entry?.ref).not.toBe("testc1")

  await view.unmount()
})

test("a composite is one entry: its own fields win, and its parts fill the rest", async () => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  // Picker, Listbox, and the Button that Listbox clones.
  const view = await render(
    withProvider(
      registry,
      createElement(
        AgentCompositeScope,
        {
          descriptor: {
            component: "Picker",
            getElement: () => document.body,
            kind: "singlePicker",
            label: "Region",
            ownership: "caller",
            read: () => "eu",
          },
        },
        createElement(Entry, {
          component: "Button",
          getIsDisabled: () => true,
          label: "Region: Europe",
        }),
        createElement(Entry, {
          component: "Listbox",
          getChoices: () => [
            { label: "Europe", value: "eu" },
            { label: "Asia", value: "asia" },
          ],
          label: "Regions",
        }),
      ),
    ),
  )

  expect(getEntries(registry)).toEqual([
    {
      actions: [],
      choices: [
        { label: "Europe", value: "eu" },
        { label: "Asia", value: "asia" },
      ],
      component: "Picker",
      isDisabled: true,
      kind: "singlePicker",
      label: "Region",
      ref: "testc1",
      value: "eu",
    },
  ])

  await view.unmount()
})

test("without a provider, every piece renders and nothing registers", async () => {
  let seenRegistry: AgentRegistry | null | undefined

  const Probe = () => {
    seenRegistry = useAgentRegistry()

    return null
  }

  const view = await render(
    createElement(
      AgentPlaceScope,
      { label: "Settings" },
      createElement(
        AgentRegion,
        { isSecret: true },
        createElement(Entry, { label: "Token" }),
      ),
      createElement(Probe),
    ),
  )

  expect(seenRegistry).toBeNull()

  expect(
    view.container.querySelector("[data-agent-secret]"),
  ).not.toBeNull()

  await view.unmount()
})

test("a provider with no registry makes one, and useAgentRegistry returns it", async () => {
  let seenRegistry: AgentRegistry | null = null

  const Probe = () => {
    seenRegistry = useAgentRegistry()

    return createElement(Entry, { label: "Save" })
  }

  const view = await render(
    createElement(
      AgentRegistryProvider,
      null,
      createElement(Probe),
    ),
  )

  expect(seenRegistry).not.toBeNull()

  if (seenRegistry) {
    expect(getEntries(seenRegistry)).toMatchObject([
      { label: "Save" },
    ])
  }

  await view.unmount()
})

test("each React kind hook's getState answers before React re-renders", async () => {
  const results: Record<string, unknown> = {}

  const Hooks = () => {
    results.visibility = useVisibility()

    results.group = useVisibilityGroup()

    results.single = useSinglePicker()

    results.multiple = useMultiplePicker()

    results.roving = useRovingFocus()

    results.status = useStatus({
      initialState: "idle",
      transitions: { idle: ["saving"], saving: ["idle"] },
    })

    return null
  }

  const view = await render(createElement(Hooks))

  const visibility = results.visibility as ReturnType<
    typeof useVisibility
  >

  const status = results.status as ReturnType<
    typeof useStatus<"idle" | "saving">
  >

  const single = results.single as ReturnType<
    typeof useSinglePicker
  >

  const errors = vi
    .spyOn(console, "error")
    .mockImplementation(() => {})

  // Inside one `act`, so React re-renders only when it ends: until
  // then, only `getState` can see the result.
  act(() => {
    visibility.show()

    status.transitionTo("saving")

    single.register("eu")

    single.select("eu")

    expect(visibility.isVisible).toBe(false)

    expect(visibility.getState().isVisible).toBe(true)

    expect(status.getState().status).toBe("saving")

    expect(single.getState().selectedValue).toBe("eu")

    for (const name of ["group", "multiple", "roving"]) {
      const { getState } = results[name] as {
        getState: () => unknown
      }

      expect(typeof getState()).toBe("object")
    }
  })

  const actWarnings = errors.mock.calls.filter((call) =>
    String(call[0]).includes("act("),
  )

  errors.mockRestore()

  // React warns when a state update runs outside `act`.
  expect(actWarnings).toEqual([])

  expect(visibility.isVisible).toBe(false)

  expect(
    (results.visibility as typeof visibility).isVisible,
  ).toBe(true)

  await view.unmount()
})

test("an app's onChange can tell an agent's change from a person's", async () => {
  const seen: boolean[] = []

  let show: () => void = () => {}

  let hide: () => void = () => {}

  const Panel = () => {
    const visibility = useVisibility({
      onChange: () => {
        seen.push(getIsAgentChange())
      },
    })

    show = visibility.show

    hide = visibility.hide

    return null
  }

  const view = await render(createElement(Panel))

  await act(async () => {
    show()
  })

  await act(async () => {
    runAsAgentChange(() => {
      hide()
    })
  })

  expect(seen).toEqual([false, true])

  await view.unmount()
})

test("an entry mounted later under an existing place joins it", async () => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  let reveal: () => void = () => {}

  const Panel = () => {
    const [isOpen, setIsOpen] = useState(false)

    reveal = () => {
      setIsOpen(true)
    }

    return createElement(
      AgentPlaceScope,
      { label: "Advanced" },
      isOpen
        ? createElement(Entry, { label: "Reset" })
        : null,
    )
  }

  const view = await render(
    withProvider(registry, createElement(Panel)),
  )

  expect(getEntries(registry)).toEqual([])

  await act(async () => {
    reveal()
  })

  expect(getEntries(registry)).toMatchObject([
    { label: "Reset", ref: "testc1" },
  ])

  await view.unmount()
})

test("composite parts honor DOM and region privacy marks, and drop parts with no element", async () => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  const Part = ({
    hasElement = true,
    value,
  }: {
    hasElement?: boolean
    value: string
  }) => {
    const ref = useRef<HTMLSpanElement>(null)

    useAgentEntry({
      component: "Listbox",
      getElement: hasElement
        ? () => ref.current
        : undefined,
      kind: "singlePicker",
      ownership: "dom",
      read: () => value,
    })

    return createElement("span", { ref }, value)
  }

  const Host = ({
    isTriggerHidden = false,
    wrapperProps = {},
  }: {
    isTriggerHidden?: boolean
    wrapperProps?: Record<string, string>
  }) => {
    const triggerRef = useRef<HTMLButtonElement>(null)

    return createElement(
      AgentCompositeScope,
      {
        descriptor: {
          component: "Picker",
          getElement: () => triggerRef.current,
          kind: "singlePicker",
          label: "Region",
          ownership: "caller",
        },
      },
      createElement(
        "button",
        {
          ...(isTriggerHidden
            ? { "data-agent-hidden": "" }
            : {}),
          ref: triggerRef,
          type: "button",
        },
        "Region",
      ),
      createElement(
        "div",
        wrapperProps,
        createElement(Part, { value: "private-value" }),
      ),
      createElement(Part, {
        hasElement: false,
        value: "no-element",
      }),
    )
  }

  // Hidden wrapper drops the part; part without element is also dropped.
  const view = await render(
    withProvider(
      registry,
      createElement(Host, {
        wrapperProps: { "data-agent-hidden": "" },
      }),
    ),
  )

  expect(JSON.stringify(getEntries(registry))).not.toMatch(
    /private-value|no-element/,
  )

  expect(getEntries(registry)).toMatchObject([
    { component: "Picker", label: "Region" },
  ])

  // Secret wrapper redacts the composite.
  await view.rerender(
    withProvider(
      registry,
      createElement(Host, {
        wrapperProps: { "data-agent-secret": "" },
      }),
    ),
  )

  expect(getEntries(registry)).toMatchObject([
    {
      component: "Picker",
      isSecret: true,
      value: "[redacted]",
    },
  ])

  // Hidden trigger hides the whole composite.
  await view.rerender(
    withProvider(
      registry,
      createElement(Host, { isTriggerHidden: true }),
    ),
  )

  expect(getEntries(registry)).toEqual([])

  await view.unmount()
})

test("a Suspense fallback withdraws a mounted control and restores it on reveal", async () => {
  const registry = createAgentRegistry({
    generation: "test",
  })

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

  const page = (promise?: Promise<unknown>) =>
    withProvider(
      registry,
      createElement(
        Suspense,
        { fallback: createElement("p", null, "Loading") },
        createElement(Entry, { label: "Save" }),
        createElement(Gate, { promise }),
      ),
    )

  const view = await render(page())

  expect(getEntries(registry)).toMatchObject([
    { label: "Save" },
  ])

  let resolve: () => void = () => {}

  const later = new Promise<void>((done) => {
    resolve = done
  })

  await view.rerender(page(later))

  expect(getEntries(registry)).toEqual([])

  await act(async () => {
    resolve()

    await later
  })

  expect(getEntries(registry)).toMatchObject([
    { actions: ["press"], label: "Save" },
  ])

  await view.unmount()
})

test("a nested provider keeps an enclosing region's marks for a portal", async () => {
  const outer = createAgentRegistry({ generation: "test" })

  const inner = createAgentRegistry({ generation: "test" })

  const view = await render(
    createElement(
      AgentRegistryProvider,
      { registry: outer },
      createElement(
        AgentRegion,
        { isHidden: true },
        createElement(
          AgentRegistryProvider,
          { registry: inner },
          createPortal(
            createElement(Entry, {
              label: "Secret action",
            }),
            document.body,
          ),
        ),
      ),
    ),
  )

  expect(getEntries(inner)).toEqual([])

  await view.unmount()
})
