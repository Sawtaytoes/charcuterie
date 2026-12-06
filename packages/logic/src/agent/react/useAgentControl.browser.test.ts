/**
 * `useAgentControl` and `useBuiltAgentControl`: a DOM-owned control
 * registers one entry, read from its own element, and outside a
 * provider the hook hands back the caller's ref itself and builds
 * nothing.
 */

import type { ReactNode, Ref } from "react"
import { act, createElement, useState } from "react"
import { createRoot } from "react-dom/client"
import { expect, test, vi } from "vitest"

import { createAgentBridge } from "../createAgentBridge.ts"
import { createAgentRegistry } from "../createAgentRegistry.ts"
import type {
  AgentRegistry,
  AgentSnapshotEntry,
} from "../types.ts"
import type {
  AgentControl,
  AgentControlKind,
} from "./index.ts"
import {
  AgentRegistryProvider,
  toNativeAgentControlKind,
  trackAgentControlPart,
  useAgentControl,
  useBuiltAgentControl,
} from "./index.ts"

;(
  globalThis as unknown as Record<string, boolean>
).IS_REACT_ACT_ENVIRONMENT = true

const mount = async (
  element: ReactNode,
  registry?: AgentRegistry,
) => {
  const container = document.createElement("div")

  document.body.append(container)

  const root = createRoot(container)

  const render = async (next: ReactNode) => {
    await act(async () => {
      root.render(
        registry
          ? createElement(
              AgentRegistryProvider,
              { registry },
              next,
            )
          : next,
      )
    })
  }

  await render(element)

  return {
    container,
    render,
    unmount: async () => {
      await act(async () => {
        root.unmount()
      })

      container.remove()
    },
  }
}

const readEntries = (registry: AgentRegistry) =>
  createAgentBridge(registry)
    .snapshot()
    .filter(
      (entry): entry is AgentSnapshotEntry =>
        entry.ref !== "more",
    )

const findEntry = (
  registry: AgentRegistry,
  label: string,
) =>
  readEntries(registry).find((one) => one.label === label)

type ControlProps = {
  controlRef?: Ref<Element>
  kind: AgentControlKind
  props?: Record<string, unknown>
  step?: number
  tag: string
  text?: ReactNode
}

/** One control on one element, with the hook's ref. */
const Control = ({
  controlRef,
  kind,
  props,
  step,
  tag,
  text,
}: ControlProps) =>
  createElement(
    tag,
    {
      ...props,
      ref: useAgentControl(controlRef, "Fake", kind, step),
    },
    text,
  )

// First in this file, so it runs before any provider has rendered.
test("before any provider renders, the native kind is null, as its code is not loaded", () => {
  expect(
    toNativeAgentControlKind(createElement("input")),
  ).toBeNull()

  expect(
    toNativeAgentControlKind(createElement("textarea")),
  ).toBeNull()
})

test("without a provider, the hook returns the caller's ref itself and builds nothing", async () => {
  const objectRef = { current: null }

  const callbackRef = vi.fn()

  const build = vi.fn(
    (): AgentControl => ({
      component: "Fake",
      kind: "text",
    }),
  )

  const returned: unknown[] = []

  const Probe = () => {
    returned.push(
      useAgentControl(objectRef, "Fake", "button"),
      useAgentControl(callbackRef, "Fake", "link"),
      useAgentControl(undefined, "Fake", "checkbox"),
      useBuiltAgentControl(objectRef, build),
    )

    return null
  }

  const page = await mount(createElement(Probe))

  await page.render(createElement(Probe))

  expect(returned.length).toBe(8)

  for (let index = 0; index < returned.length; index += 4) {
    expect(returned[index]).toBe(objectRef)

    expect(returned[index + 1]).toBe(callbackRef)

    expect(returned[index + 2]).toBeUndefined()

    expect(returned[index + 3]).toBe(objectRef)
  }

  expect(build).not.toHaveBeenCalled()

  expect(trackAgentControlPart(objectRef, "error")).toBe(
    undefined,
  )

  expect(trackAgentControlPart(undefined, "error")).toBe(
    undefined,
  )

  await page.unmount()
})

test("inside a provider, each kind reads its value from the element", async () => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  const page = await mount(
    createElement(
      "div",
      null,
      createElement(Control, {
        text: "Save",
        kind: "button",
        props: { type: "button" },
        tag: "button",
      }),
      createElement(Control, {
        text: "Read the help",
        kind: "link",
        props: { href: "/help" },
        tag: "a",
      }),
      createElement(Control, {
        kind: "checkbox",
        props: {
          "aria-label": "Email me",
          type: "checkbox",
        },
        tag: "input",
      }),
      createElement(Control, {
        text: "Pause",
        kind: "checkbox",
        props: {
          "aria-checked": "true",
          role: "switch",
          type: "button",
        },
        tag: "button",
      }),
      createElement(Control, {
        kind: "text",
        props: {
          "aria-label": "Project name",
          defaultValue: "Atlas",
        },
        tag: "input",
      }),
      createElement(Control, {
        kind: "text",
        props: {
          "aria-label": "Notes",
          defaultValue: "Bring snacks",
        },
        tag: "textarea",
      }),
      createElement(Control, {
        kind: "number",
        props: {
          "aria-label": "Retention days",
          defaultValue: 30,
          max: 90,
          min: 1,
          step: 1,
          type: "number",
        },
        tag: "input",
      }),
      createElement(Control, {
        kind: "number",
        props: {
          "aria-label": "Empty number",
          type: "number",
        },
        tag: "input",
      }),
      createElement(Control, {
        kind: "number",
        props: {
          "aria-label": "Volume",
          "aria-valuemax": 100,
          "aria-valuemin": 0,
          "aria-valuenow": 40,
          role: "slider",
          tabIndex: 0,
        },
        step: 5,
        tag: "div",
      }),
    ),
    registry,
  )

  expect(readEntries(registry)).toEqual([
    {
      actions: ["press"],
      component: "Fake",
      kind: "button",
      label: "Save",
      ref: expect.any(String),
    },
    {
      actions: ["press"],
      component: "Fake",
      kind: "link",
      label: "Read the help",
      ref: expect.any(String),
      value: "/help",
    },
    {
      actions: ["setChecked", "toggle"],
      component: "Fake",
      kind: "checkbox",
      label: "Email me",
      ref: expect.any(String),
      value: false,
    },
    {
      actions: ["setChecked", "toggle"],
      component: "Fake",
      kind: "checkbox",
      label: "Pause",
      ref: expect.any(String),
      value: true,
    },
    {
      actions: ["setValue", "clear"],
      component: "Fake",
      kind: "text",
      label: "Project name",
      ref: expect.any(String),
      value: "Atlas",
    },
    {
      actions: ["setValue", "clear"],
      component: "Fake",
      kind: "text",
      label: "Notes",
      ref: expect.any(String),
      value: "Bring snacks",
    },
    {
      actions: ["setValue"],
      component: "Fake",
      kind: "number",
      label: "Retention days",
      max: 90,
      min: 1,
      ref: expect.any(String),
      step: 1,
      value: 30,
    },
    {
      actions: ["setValue"],
      component: "Fake",
      kind: "number",
      label: "Empty number",
      ref: expect.any(String),
    },
    {
      actions: ["setValue"],
      component: "Fake",
      kind: "number",
      label: "Volume",
      max: 100,
      min: 0,
      ref: expect.any(String),
      step: 5,
      value: 40,
    },
  ])

  // The element is the store: a person's change is the next read.
  await act(async () => {
    page.container
      .querySelector<HTMLInputElement>('[type="checkbox"]')
      ?.click()
  })

  expect(findEntry(registry, "Email me")?.value).toBe(true)

  await page.unmount()

  expect(readEntries(registry)).toEqual([])
})

test("disabled, aria-disabled, inert, and read-only controls offer no verbs", async () => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  const page = await mount(
    createElement(
      "div",
      null,
      createElement(Control, {
        text: "Disabled",
        kind: "button",
        props: { disabled: true },
        tag: "button",
      }),
      createElement(Control, {
        text: "Dead link",
        kind: "link",
        props: { "aria-disabled": "true", role: "link" },
        tag: "a",
      }),
      createElement(
        "div",
        { inert: true },
        createElement(Control, {
          text: "Behind a dialog",
          kind: "button",
          tag: "button",
        }),
      ),
      createElement(
        "fieldset",
        { disabled: true },
        createElement(Control, {
          kind: "text",
          props: { "aria-label": "In a fieldset" },
          tag: "input",
        }),
      ),
      createElement(Control, {
        kind: "text",
        props: {
          "aria-label": "Read only",
          readOnly: true,
        },
        tag: "input",
      }),
      createElement(Control, {
        kind: "checkbox",
        props: {
          "aria-label": "Aria read only",
          "aria-readonly": "true",
          type: "checkbox",
        },
        tag: "input",
      }),
    ),
    registry,
  )

  expect(
    readEntries(registry).map(
      ({ actions, isDisabled, isReadOnly, label }) => ({
        actions,
        isDisabled,
        isReadOnly,
        label,
      }),
    ),
  ).toEqual([
    {
      actions: [],
      isDisabled: true,
      isReadOnly: undefined,
      label: "Disabled",
    },
    {
      actions: [],
      isDisabled: true,
      isReadOnly: undefined,
      label: "Dead link",
    },
    {
      actions: [],
      isDisabled: true,
      isReadOnly: undefined,
      label: "Behind a dialog",
    },
    {
      actions: [],
      isDisabled: true,
      isReadOnly: undefined,
      label: "In a fieldset",
    },
    {
      actions: [],
      isDisabled: undefined,
      isReadOnly: true,
      label: "Read only",
    },
    {
      actions: [],
      isDisabled: undefined,
      isReadOnly: true,
      label: "Aria read only",
    },
  ])

  await page.unmount()
})

test("a password field and a secret autocomplete are secret, and their value is redacted", async () => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  const page = await mount(
    createElement(
      "div",
      null,
      createElement(Control, {
        kind: "text",
        props: {
          "aria-label": "Password",
          defaultValue: "hunter2-secret",
          type: "password",
        },
        tag: "input",
      }),
      createElement(Control, {
        kind: "text",
        props: {
          "aria-label": "Code",
          autoComplete: "one-time-code",
          defaultValue: "482913",
        },
        tag: "input",
      }),
    ),
    registry,
  )

  expect(readEntries(registry)).toMatchObject([
    {
      isSecret: true,
      label: "Password",
      value: "[redacted]",
    },
    { isSecret: true, label: "Code", value: "[redacted]" },
  ])

  expect(
    JSON.stringify(createAgentBridge(registry).snapshot()),
  ).not.toMatch(/hunter2|482913/)

  await page.unmount()
})

/** A text field with a description and an error, each a tracked part. */
const FieldProbe = ({
  error,
  type = "text",
}: {
  error: ReactNode
  type?: string
}) => {
  const ref = useAgentControl<HTMLInputElement>(
    undefined,
    "Fake",
    "text",
  )

  return createElement(
    "div",
    null,
    createElement("input", {
      "aria-label": "Pin",
      defaultValue: "1234",
      ref,
      type,
    }),
    createElement(
      "p",
      { ref: trackAgentControlPart(ref, "description") },
      "Four digits",
    ),
    createElement(
      "p",
      { ref: trackAgentControlPart(ref, "error") },
      error,
    ),
  )
}

test("a control's description and error are its parts' text, with hidden text removed", async () => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  const page = await mount(
    createElement(FieldProbe, {
      error: createElement(
        "span",
        null,
        "Too short ",
        createElement(
          "span",
          { "data-agent-hidden": "" },
          "private-hint",
        ),
      ),
    }),
    registry,
  )

  expect(findEntry(registry, "Pin")).toMatchObject({
    description: "Four digits",
    error: "Too short",
    value: "1234",
  })

  expect(
    JSON.stringify(createAgentBridge(registry).snapshot()),
  ).not.toMatch(/private-hint/)

  await page.unmount()
})

test("a secret control reports only that it has an error, never its text or its description", async () => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  const page = await mount(
    createElement(FieldProbe, {
      error: "PIN 1234 is too short",
      type: "password",
    }),
    registry,
  )

  const entry = findEntry(registry, "Pin")

  expect(entry).toMatchObject({
    hasError: true,
    isSecret: true,
    value: "[redacted]",
  })

  expect(entry).not.toHaveProperty("error")

  expect(entry).not.toHaveProperty("description")

  expect(
    JSON.stringify(createAgentBridge(registry).snapshot()),
  ).not.toMatch(/1234|too short|Four digits/)

  await page.unmount()
})

test("a control whose element is not attached is left out", async () => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  const Detached = () => {
    useAgentControl(undefined, "Fake", "button")

    return createElement(
      "button",
      { type: "button" },
      "Never tracked",
    )
  }

  const page = await mount(
    createElement(
      "div",
      null,
      createElement(Detached),
      createElement(Control, {
        text: "Tracked",
        kind: "button",
        tag: "button",
      }),
    ),
    registry,
  )

  expect(
    readEntries(registry).map(({ label }) => label),
  ).toEqual(["Tracked"])

  await page.unmount()
})

test("inside a provider, the ref callback stays the same while the caller's ref does, and sets the caller's ref as React would", async () => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  const calls: unknown[] = []

  const cleanup = vi.fn()

  const withCleanup = (element: Element | null) => {
    calls.push(element)

    return cleanup
  }

  const withoutCleanup = vi.fn()

  const objectRef: { current: Element | null } = {
    current: null,
  }

  const returned: unknown[] = []

  const Probe = ({ count }: { count: number }) => {
    const first = useAgentControl(
      withCleanup,
      "Fake",
      "button",
    )

    const second = useAgentControl(
      withoutCleanup,
      "Fake",
      "button",
    )

    const third = useAgentControl(
      objectRef,
      "Fake",
      "button",
    )

    returned.push([first, second, third])

    return createElement(
      "div",
      null,
      createElement(
        "button",
        { ref: first, type: "button" },
        `A ${count}`,
      ),
      createElement(
        "button",
        { ref: second, type: "button" },
        `B ${count}`,
      ),
      createElement(
        "button",
        { ref: third, type: "button" },
        `C ${count}`,
      ),
    )
  }

  const page = await mount(
    createElement(Probe, { count: 1 }),
    registry,
  )

  await page.render(createElement(Probe, { count: 2 }))

  const [first, second] = returned as unknown[][]

  // The same callbacks each render, so React attaches them once.
  expect(second?.[0]).toBe(first?.[0])

  expect(second?.[1]).toBe(first?.[1])

  expect(second?.[2]).toBe(first?.[2])

  expect(typeof first?.[0]).toBe("function")

  expect(calls).toHaveLength(1)

  expect(calls[0]).toBeInstanceOf(HTMLButtonElement)

  expect(withoutCleanup).toHaveBeenCalledTimes(1)

  expect(objectRef.current).toBeInstanceOf(
    HTMLButtonElement,
  )

  expect(cleanup).not.toHaveBeenCalled()

  // The callback itself returns no cleanup, so React 18 logs nothing.
  const element = objectRef.current

  const tracker = first?.[2] as (
    one: Element | null,
  ) => unknown

  expect(tracker(null)).toBeUndefined()

  expect(objectRef.current).toBeNull()

  objectRef.current = element

  await page.unmount()

  // A caller's cleanup runs in place of `null`, as React 19 runs it.
  expect(cleanup).toHaveBeenCalledTimes(1)

  expect(calls).toEqual([expect.any(HTMLButtonElement)])

  // A caller's callback with no cleanup gets `null`.
  expect(withoutCleanup).toHaveBeenLastCalledWith(null)
})

test("a new caller ref gets a new callback, and the old one detaches only its own element", async () => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  const firstRef = vi.fn()

  const secondRef = vi.fn()

  let setRef: (
    ref: (element: Element | null) => void,
  ) => void = () => undefined

  const Probe = () => {
    const [callerRef, setCallerRef] = useState<
      (element: Element | null) => void
    >(() => firstRef)

    setRef = (next) => setCallerRef(() => next)

    return createElement(
      "button",
      {
        ref: useAgentControl(callerRef, "Fake", "button"),
        type: "button",
      },
      "Swap",
    )
  }

  const page = await mount(createElement(Probe), registry)

  await act(async () => {
    setRef(secondRef)
  })

  expect(firstRef.mock.calls).toEqual([
    [expect.any(HTMLButtonElement)],
    [null],
  ])

  expect(secondRef.mock.calls).toEqual([
    [expect.any(HTMLButtonElement)],
  ])

  // The new attachment holds: the entry is still read.
  expect(findEntry(registry, "Swap")).toMatchObject({
    kind: "button",
  })

  await page.unmount()
})

test("a builder runs once a render inside a provider, and one that returns null registers nothing and returns the caller's ref", async () => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  const objectRef = { current: null }

  let isNative = true

  const build = vi.fn((): AgentControl | null =>
    isNative
      ? { component: "Field", kind: "text", label: "Name" }
      : null,
  )

  const returned: unknown[] = []

  const Probe = ({ count }: { count: number }) => {
    const ref = useBuiltAgentControl(objectRef, build)

    returned.push(ref)

    return createElement("input", {
      "aria-label": `Ignored ${count}`,
      ref,
    })
  }

  const page = await mount(
    createElement(Probe, { count: 1 }),
    registry,
  )

  const buildsAfterFirst = build.mock.calls.length

  expect(buildsAfterFirst).toBeGreaterThan(0)

  // The string label wins over the element's name.
  expect(readEntries(registry)).toMatchObject([
    { component: "Field", kind: "text", label: "Name" },
  ])

  isNative = false

  await page.render(createElement(Probe, { count: 2 }))

  expect(build.mock.calls.length).toBe(buildsAfterFirst + 1)

  expect(returned.at(-1)).toBe(objectRef)

  expect(readEntries(registry)).toEqual([])

  expect(objectRef.current).toBeInstanceOf(HTMLInputElement)

  await page.unmount()
})

test("inside a provider, a native control's kind comes from its element and the type it renders with", async () => {
  const page = await mount(
    null,
    createAgentRegistry({ generation: "test" }),
  )

  const Fake = () => null

  // The element's tag, its own `type`, the type it renders with, and
  // the kind.
  const cases: [
    string | typeof Fake,
    string | undefined,
    string | undefined,
    string | null,
  ][] = [
    ["textarea", undefined, undefined, "text"],
    ["input", undefined, undefined, "text"],
    ["input", "Email", undefined, "text"],
    ["input", "password", undefined, "text"],
    ["input", "search", undefined, "text"],
    ["input", "tel", undefined, "text"],
    ["input", "url", undefined, "text"],
    ["input", "number", undefined, "number"],
    ["input", "checkbox", undefined, null],
    ["input", "date", undefined, null],
    ["input", "constructor", undefined, null],
    // The type it renders with wins over its own.
    ["input", "text", "number", "number"],
    ["input", "number", "checkbox", null],
    ["select", undefined, undefined, null],
    [Fake, undefined, undefined, null],
  ]

  for (const [tag, ownType, type, kind] of cases) {
    expect(
      toNativeAgentControlKind(
        createElement(tag, { type: ownType }),
        type,
      ),
      `${String(tag)} ${ownType} ${type}`,
    ).toBe(kind)
  }

  expect(toNativeAgentControlKind("input")).toBeNull()

  expect(toNativeAgentControlKind(null)).toBeNull()

  await page.unmount()
})
