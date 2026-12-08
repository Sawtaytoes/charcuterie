/**
 * `useAgentControl` and `useBuiltAgentControl`: a DOM-owned control
 * registers one entry, read from its own element, and outside a
 * provider the hook hands back the caller's ref itself and builds
 * nothing.
 */

import type { ReactElement, ReactNode, Ref } from "react"
import {
  act,
  cloneElement,
  createElement,
  useImperativeHandle,
  useRef,
  useState,
} from "react"
import { createPortal } from "react-dom"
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
  AgentControlParts,
} from "./index.ts"
import {
  AgentOwnedPlaceScope,
  AgentRegion,
  AgentRegistryProvider,
  readAgentControlParts,
  readAgentName,
  trackAgentControlPart,
  useAgentControl,
  useAgentEntryNode,
  useBuiltAgentControl,
  useBuiltAgentEntry,
  useNativeAgentControl,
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
    isNative ? { component: "Field", kind: "text" } : null,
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

  // The name is the element's own, read from the page.
  expect(readEntries(registry)).toMatchObject([
    {
      component: "Field",
      kind: "text",
      label: "Ignored 1",
    },
  ])

  isNative = false

  await page.render(createElement(Probe, { count: 2 }))

  expect(build.mock.calls.length).toBe(buildsAfterFirst + 1)

  expect(returned.at(-1)).toBe(objectRef)

  expect(readEntries(registry)).toEqual([])

  expect(objectRef.current).toBeInstanceOf(HTMLInputElement)

  await page.unmount()
})

/** Clones `control` with `slotProps` over it, as `Field` does. */
const Clone = ({
  control,
  slotProps,
}: {
  control: ReactElement<Record<string, unknown>>
  slotProps: Record<string, unknown>
}) =>
  cloneElement(control, {
    ...slotProps,
    ref: useNativeAgentControl(
      undefined,
      "Clone",
      control,
      slotProps,
    ),
  })

test("inside a provider, a native control registers by the type its clone renders: a type key the spread copies wins, even an undefined one, and an unknown type is text", async () => {
  const Fake = () => null

  // A `type` the spread does not copy: inherited, or not enumerable.
  const inherited: Record<string, unknown> = Object.create({
    type: "number",
  })

  const unlisted: Record<string, unknown> = {}

  Object.defineProperty(unlisted, "type", {
    enumerable: false,
    value: "number",
  })

  // The tag, its own props, the slot props over them, and the kind.
  const cases: [
    string | typeof Fake,
    Record<string, unknown>,
    Record<string, unknown>,
    "number" | "text" | null,
  ][] = [
    ["textarea", {}, {}, "text"],
    ["input", {}, {}, "text"],
    ["input", { type: "Email" }, {}, "text"],
    ["input", { type: "password" }, {}, "text"],
    ["input", { type: "search" }, {}, "text"],
    ["input", { type: "tel" }, {}, "text"],
    ["input", { type: "url" }, {}, "text"],
    ["input", { type: "number" }, {}, "number"],
    ["input", { type: "checkbox" }, {}, null],
    ["input", { type: "date" }, {}, null],
    // As the browser reads a type: any case, and one HTML does not
    // know, empty included, is text.
    ["input", { type: "NUMBER" }, {}, "number"],
    ["input", { type: "Checkbox" }, {}, null],
    ["input", { type: "" }, {}, "text"],
    ["input", { type: "invalid" }, {}, "text"],
    ["input", { type: "constructor" }, {}, "text"],
    ["input", { type: " number " }, {}, "text"],
    // HTML folds ASCII letters only: a Kelvin sign is no `k`.
    ["input", { type: "chec\u212Abox" }, {}, "text"],
    ["input", { type: "wee\u212A" }, {}, "text"],
    // A defined type in the slot props wins.
    [
      "input",
      { type: "text" },
      { type: "number" },
      "number",
    ],
    [
      "input",
      { type: "number" },
      { type: "checkbox" },
      null,
    ],
    // An undefined one wins too: the clone renders a text input.
    [
      "input",
      { type: "number" },
      { type: undefined },
      "text",
    ],
    [
      "input",
      { type: "checkbox" },
      { type: undefined },
      "text",
    ],
    ["input", { type: "number" }, { type: "" }, "text"],
    [
      "input",
      { type: "checkbox" },
      { type: "invalid" },
      "text",
    ],
    [
      "input",
      { type: "text" },
      { type: "NUMBER" },
      "number",
    ],
    // One the spread does not copy loses: the child's own renders.
    ["input", { type: "text" }, inherited, "text"],
    ["input", { type: "text" }, unlisted, "text"],
    ["input", { type: "checkbox" }, inherited, null],
    ["select", {}, {}, null],
    [Fake, {}, {}, null],
  ]

  for (const [tag, ownProps, slotProps, kind] of cases) {
    const registry = createAgentRegistry({
      generation: "test",
    })

    const page = await mount(
      createElement(Clone, {
        control: createElement(tag, {
          ...ownProps,
          "aria-label": "Probe",
          defaultValue: "7",
        }),
        slotProps,
      }),
      registry,
    )

    const description = `${String(tag)} ${JSON.stringify(ownProps)} ${JSON.stringify(slotProps)}`

    expect(
      readEntries(registry).map((entry) => entry.kind),
      description,
    ).toEqual(kind === null ? [] : [kind])

    // The kind is the element's: a number entry only on a number
    // input, and a text entry with the value the input shows.
    const input = page.container.querySelector("input")

    if (kind === null && input) {
      expect(
        [
          "email",
          "number",
          "password",
          "search",
          "tel",
          "text",
          "url",
        ],
        description,
      ).not.toContain(input.type)
    }

    if (kind === "number") {
      expect(input?.type, description).toBe("number")

      expect(findEntry(registry, "Probe")?.value).toBe(7)
    }

    if (kind === "text" && input) {
      expect(input.type, description).not.toBe("number")

      // A password's value is redacted.
      expect(findEntry(registry, "Probe")?.value).toBe(
        input.type === "password" ? "[redacted]" : "7",
      )
    }

    await page.unmount()
  }
})

test("a null kind registers nothing inside a provider and returns the caller's ref, while a control beside it registers", async () => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  const objectRef = { current: null as Element | null }

  const returned: unknown[] = []

  const Trigger = () => {
    const ref = useAgentControl(objectRef, "Picker", null)

    returned.push(ref)

    return createElement(
      "button",
      { ref, type: "button" },
      "Region: Atlas",
    )
  }

  const page = await mount(
    createElement(
      "div",
      null,
      createElement(Trigger),
      createElement(Control, {
        kind: "button",
        props: { type: "button" },
        tag: "button",
        text: "Save",
      }),
    ),
    registry,
  )

  expect(readEntries(registry)).toMatchObject([
    { kind: "button", label: "Save" },
  ])

  for (const ref of returned) {
    expect(ref).toBe(objectRef)
  }

  expect(objectRef.current?.textContent).toBe(
    "Region: Atlas",
  )

  await page.unmount()
})

test("inert on a shadow host disables a control inside its shadow root, and a control under a host that is not inert keeps its verbs", async () => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  const inertHost = document.createElement("div")

  inertHost.inert = true

  const openHost = document.createElement("div")

  document.body.append(inertHost, openHost)

  const inertRoot = inertHost.attachShadow({ mode: "open" })

  const openRoot = openHost.attachShadow({ mode: "open" })

  const page = await mount(
    createElement(
      "div",
      null,
      createPortal(
        createElement(Control, {
          kind: "button",
          props: { type: "button" },
          tag: "button",
          text: "Behind a shadow host",
        }),
        inertRoot,
      ),
      createPortal(
        createElement(Control, {
          kind: "button",
          props: { type: "button" },
          tag: "button",
          text: "In the open",
        }),
        openRoot,
      ),
    ),
    registry,
  )

  expect(
    readEntries(registry).map(
      ({ actions, isDisabled, label }) => ({
        actions,
        isDisabled,
        label,
      }),
    ),
  ).toEqual([
    {
      actions: [],
      isDisabled: true,
      label: "Behind a shadow host",
    },
    {
      actions: ["press"],
      isDisabled: undefined,
      label: "In the open",
    },
  ])

  await page.unmount()

  inertHost.remove()

  openHost.remove()
})

/**
 * A text input named by `aria-labelledby`, with its own `<label>` to
 * fall back to, and a description and an error with ids.
 */
const LabelledProbe = ({
  id,
  label,
  labelledBy,
  type = "text",
}: {
  id: string
  label: string
  labelledBy: string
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
    createElement("label", { htmlFor: id }, label),
    createElement("input", {
      "aria-labelledby": labelledBy,
      defaultValue: "typed",
      id,
      ref,
      type,
    }),
    createElement(
      "p",
      {
        id: `${id}-description`,
        ref: trackAgentControlPart(ref, "description"),
      },
      `Ends in 5150 for ${label}`,
    ),
    createElement(
      "p",
      {
        id: `${id}-error`,
        ref: trackAgentControlPart(ref, "error"),
      },
      `Code 5150 expired for ${label}`,
    ),
  )
}

/**
 * A slider-like control and the label beside it that it points
 * `aria-labelledby` at, passed as its label part unless
 * `isLabelPassed` is `false`.
 */
const PartSlider = ({
  id,
  isLabelPassed = true,
  label,
}: {
  id: string
  isLabelPassed?: boolean
  label: string
}) => {
  const ref = useAgentControl(undefined, "Fake", "number")

  return createElement(
    "div",
    null,
    createElement(
      "span",
      {
        id: `${id}-label`,
        ref: isLabelPassed
          ? trackAgentControlPart(ref, "label")
          : undefined,
      },
      label,
    ),
    createElement("div", {
      "aria-labelledby": `${id}-label`,
      "aria-valuenow": "4",
      ref,
      role: "slider",
    }),
  )
}

/** A secret owner and the place it owns, whose panel holds text. */
const SecretOwner = ({
  children,
}: {
  children?: ReactNode
}) => {
  const panel = useRef<HTMLDivElement>(null)

  const owner = useAgentEntryNode({
    component: "Tabs",
    getChoices: () => [{ label: "One", value: "one" }],
    isSecret: true,
    kind: "singlePicker",
    label: "Sections",
    ownership: "component",
    read: () => "one",
  })

  return createElement(
    AgentOwnedPlaceScope,
    {
      getElement: () => panel.current,
      getLabel: () => "One",
      owner,
    },
    createElement(
      "div",
      { id: "masked-panel", ref: panel },
      "Panel 2718",
      children,
    ),
  )
}

test("a name that points at text outside the control is withheld whole, from a secret region, a secret control's error or description, a masked place, or plain sight, while its own label still names a control", async () => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  const page = await mount(
    createElement(
      "div",
      null,
      // Before the secret control: its name is read before the read
      // knows that control is secret.
      createElement(LabelledProbe, {
        id: "before",
        label: "Before label",
        labelledBy: "pin-error",
      }),
      createElement(LabelledProbe, {
        id: "pin",
        label: "Access code",
        labelledBy: "pin-error pin-description",
        type: "password",
      }),
      createElement(
        AgentRegion,
        { isSecret: true },
        createElement(
          "span",
          { id: "vault" },
          "Vault 7731",
        ),
      ),
      createElement(LabelledProbe, {
        id: "region",
        label: "Region label",
        labelledBy: "vault",
      }),
      createElement(SecretOwner),
      createElement(LabelledProbe, {
        id: "masked",
        label: "Masked label",
        labelledBy: "masked-panel",
      }),
      createElement("span", { id: "shown" }, "Shown 3141"),
      createElement(LabelledProbe, {
        id: "plain",
        label: "Plain label",
        labelledBy: "shown",
      }),
      // Pointed at itself, it falls to its own label.
      createElement(LabelledProbe, {
        id: "own",
        label: "Own 3141",
        labelledBy: "own",
      }),
    ),
    registry,
  )

  const bridge = createAgentBridge(registry)

  // Each name that points outside its control is withheld whole,
  // even at text in plain sight: it never falls to a source the page
  // does not name it by. One that points at itself keeps its label.
  expect(
    readEntries(registry)
      .filter((entry) => entry.component === "Fake")
      .map(({ isNameWithheld, label }) => [
        label,
        isNameWithheld === true,
      ]),
  ).toEqual([
    ["", true],
    ["", true],
    ["", true],
    ["", true],
    ["", true],
    ["Own 3141", false],
  ])

  // The browser still names each from its references.
  expect(
    document
      .getElementById("before")
      ?.getAttribute("aria-labelledby"),
  ).toBe("pin-error")

  const outputs = JSON.stringify([
    bridge.snapshot(),
    ...(await Promise.all(
      [
        "Before label",
        "Access code",
        "Region label",
        "Masked label",
        "Vault",
        "Panel",
        "Code",
      ].flatMap((name) => [
        bridge.query({ text: name }),
        bridge.query({ within: name }),
      ]),
    )),
  ])

  // The text each borrows, and the secret control's parts, reach no
  // output.
  expect(outputs).not.toMatch(
    /7731|2718|for Access code|Shown 3141/,
  )

  // An own label does: the check can see a leak.
  expect(outputs).toMatch(/Own 3141/)

  // Repeated reads of a page that does not change agree.
  expect(bridge.snapshot()).toEqual(bridge.snapshot())

  await page.unmount()
})

test("inert set on a host inside a shadow root after its control was read throws the read away, so the next read sees it", async () => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  const outer = document.createElement("div")

  document.body.append(outer)

  const shadow = outer.attachShadow({ mode: "open" })

  // A host inside the shadow root: the document's observer cannot see
  // a change to it.
  const inner = document.createElement("div")

  shadow.append(inner)

  const page = await mount(
    createElement(
      "div",
      null,
      createPortal(
        createElement(Control, {
          kind: "button",
          props: { type: "button" },
          tag: "button",
          text: "Inner",
        }),
        inner,
      ),
      createElement(Control, {
        kind: "button",
        props: { type: "button" },
        tag: "button",
        text: "Later",
      }),
    ),
    registry,
  )

  const bridge = createAgentBridge(registry, {
    canRead: ({ label }) => {
      // After "Inner" was read whole.
      if (label === "Later") {
        inner.inert = true
      }

      return true
    },
  })

  expect(
    bridge
      .snapshot()
      .filter(
        (entry): entry is AgentSnapshotEntry =>
          entry.ref !== "more",
      )
      .map(({ actions, label }) => [label, actions]),
  ).toEqual([
    ["Inner", []],
    ["Later", ["press"]],
  ])

  await page.unmount()

  outer.remove()
})

test("a name that borrows through aria-labelledby from its own secret region or masked place is withheld whole, while its own label, its own text, and a label part still name it", async () => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  const page = await mount(
    createElement(
      "div",
      null,
      createElement(
        AgentRegion,
        { isSecret: true },
        // A picker's trigger beside the field, saying its choice.
        createElement(
          "button",
          { id: "chosen", type: "button" },
          "Harbor Atlas 7731",
        ),
        createElement(LabelledProbe, {
          id: "in-region",
          label: "Region field",
          labelledBy: "chosen",
        }),
        createElement(Control, {
          kind: "button",
          props: { type: "button" },
          tag: "button",
          text: "Own text in the region",
        }),
        // A slider names itself by the label part its component
        // passes; one that only points at a label beside it borrows.
        createElement(PartSlider, {
          id: "region-slider",
          label: "Region slider",
        }),
        createElement(PartSlider, {
          id: "bare-slider",
          isLabelPassed: false,
          label: "Bare slider",
        }),
      ),
      createElement(
        SecretOwner,
        null,
        createElement(
          "h3",
          { id: "heading" },
          "Heading 6020",
        ),
        createElement(LabelledProbe, {
          id: "in-panel",
          label: "Panel field",
          labelledBy: "heading",
        }),
        createElement(PartSlider, {
          id: "panel-slider",
          label: "Panel slider",
        }),
      ),
    ),
    registry,
  )

  const bridge = createAgentBridge(registry)

  expect(
    readEntries(registry)
      .filter((entry) => entry.component === "Fake")
      .map(({ isSecret, label }) => [
        label,
        isSecret === true,
      ]),
  ).toEqual([
    ["", true],
    ["Own text in the region", true],
    ["Region slider", true],
    ["", true],
    ["", false],
    ["Panel slider", false],
  ])

  const outputs = JSON.stringify([
    bridge.snapshot(),
    ...(await Promise.all(
      [
        "Harbor",
        "Heading",
        "Region field",
        "Panel field",
      ].flatMap((name) => [
        bridge.query({ text: name }),
        bridge.query({ within: name }),
      ]),
    )),
  ])

  expect(outputs).not.toMatch(
    /7731|6020|Harbor|Heading|Bare slider/,
  )

  await page.unmount()
})

test("canRead decides from the page's own name, private text included, and repeated reads of a page that does not change agree", async () => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  const page = await mount(
    createElement(
      "div",
      null,
      createElement(
        AgentRegion,
        { isSecret: true },
        createElement(
          "span",
          { id: "vault" },
          "Vault 7731",
        ),
      ),
      createElement(LabelledProbe, {
        id: "denied",
        label: "Denied fallback",
        labelledBy: "vault",
      }),
      createElement(SecretOwner),
      createElement(LabelledProbe, {
        id: "masked",
        label: "Masked fallback",
        labelledBy: "masked-panel",
      }),
      createElement(LabelledProbe, {
        id: "plain",
        label: "Plain label",
        labelledBy: "plain",
      }),
    ),
    registry,
  )

  const seen: string[] = []

  const bridge = createAgentBridge(registry, {
    canRead: ({ label }) => {
      seen.push(label)

      // An exact-name policy, on the names the page gives, and one
      // that refuses the owner: neither may change what the other
      // reads.
      return label !== "Vault 7731" && label !== "Sections"
    },
  })

  const first = bridge.snapshot()

  expect(
    first
      .filter(
        (entry): entry is AgentSnapshotEntry =>
          entry.ref !== "more" && "component" in entry,
      )
      .filter((entry) => entry.component === "Fake")
      .map(({ label }) => label),
  ).toEqual(["", "Plain label"])

  // The policy saw the page's names, not the fallbacks.
  expect(seen).toContain("Vault 7731")

  expect(seen).toContain("Panel 2718")

  expect(seen).not.toContain("Denied fallback")

  expect(seen).not.toContain("Masked fallback")

  // The denied field's value reaches no output.
  expect(JSON.stringify(first)).not.toMatch(/7731|2718/)

  for (let index = 0; index < 3; index += 1) {
    expect(bridge.snapshot()).toEqual(first)
  }

  await page.unmount()
})

test("a secret name source a callback registers during a read withholds the name when the read runs again, and the first answer is whole", async () => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  const vault = document.createElement("span")

  vault.id = "late-vault"

  vault.textContent = "Vault 7731"

  const label = document.createElement("label")

  label.htmlFor = "late-field"

  label.textContent = "Notes"

  const input = document.createElement("input")

  input.id = "late-field"

  input.setAttribute("aria-labelledby", "late-vault")

  document.body.append(vault, label, input)

  let isRegistered = false

  registry.register({
    component: "Fake",
    getElement: () => input,
    getLabel: () => readAgentName(input).text,
    kind: "text",
    ownership: "dom",
    read: () => {
      // Once: the read sees the registry change, and runs again.
      if (!isRegistered) {
        isRegistered = true

        registry.register({
          component: "Vault",
          getElement: () => vault,
          isSecret: true,
          kind: "text",
          label: "Vault",
          ownership: "dom",
          read: () => "",
        })
      }

      return input.value
    },
  })

  const bridge = createAgentBridge(registry)

  const snapshot = bridge.snapshot()

  expect(
    snapshot
      .filter(
        (entry): entry is AgentSnapshotEntry =>
          entry.ref !== "more",
      )
      .map(({ label }) => label),
  ).toEqual(["", "Vault"])

  const answer = await bridge.query({ text: "Notes" })

  expect(answer).not.toHaveProperty("error")

  expect(JSON.stringify([snapshot, answer])).not.toMatch(
    /7731/,
  )

  vault.remove()

  label.remove()

  input.remove()
})

test("text a descendant's aria-label adds to a control's own label is checked for every secret, while the label's own text is not", async () => {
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
          "aria-label": "PIN",
          defaultValue: "q",
          type: "password",
        },
        tag: "input",
      }),
      createElement(
        "label",
        { htmlFor: "echo" },
        "Code ",
        createElement("span", { "aria-label": "q" }),
      ),
      createElement(Control, {
        kind: "text",
        props: { defaultValue: "", id: "echo" },
        tag: "input",
      }),
      createElement(
        "label",
        { htmlFor: "plain-q" },
        "Quiet",
      ),
      createElement(Control, {
        kind: "text",
        props: { defaultValue: "", id: "plain-q" },
        tag: "input",
      }),
    ),
    registry,
  )

  // The secret is one character: the descendant's text is withheld
  // with it, and the label's own text stays.
  expect(
    readEntries(registry).map(({ label }) => label),
  ).toEqual(["PIN", "", "Quiet"])

  expect(
    JSON.stringify(createAgentBridge(registry).snapshot()),
  ).not.toMatch(/Code q/)

  await page.unmount()
})

test("a source a name both borrows and owns, or reads twice, gives the same answer each time, so a page that does not change reads whole every time", async () => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  const page = await mount(
    createElement(
      AgentRegion,
      { isSecret: true },
      // A card, and the picker trigger inside it, both named.
      createElement(
        "section",
        { id: "overlap-card" },
        createElement("h3", null, "Shipping"),
        createElement(
          "button",
          { id: "overlap-trigger", type: "button" },
          "Harbor Atlas 7731",
        ),
      ),
      createElement(LabelledProbe, {
        id: "overlap",
        label: "Overlap label",
        labelledBy: "overlap-card overlap-trigger",
      }),
      // A field's own `<label>` inside a heading, which it also
      // points `aria-labelledby` at.
      createElement(
        "h3",
        null,
        createElement(
          "label",
          { htmlFor: "in-heading", id: "in-heading-label" },
          "Heading name",
        ),
      ),
      createElement(Control, {
        kind: "text",
        props: {
          "aria-labelledby": "in-heading-label",
          defaultValue: "",
          id: "in-heading",
        },
        tag: "input",
      }),
    ),
    registry,
  )

  const bridge = createAgentBridge(registry)

  const first = bridge.snapshot()

  expect(
    first
      .filter(
        (entry): entry is AgentSnapshotEntry =>
          entry.ref !== "more" && "component" in entry,
      )
      .map(({ label }) => label),
  ).toEqual(["", "Heading name"])

  for (let index = 0; index < 3; index += 1) {
    expect(bridge.snapshot()).toEqual(first)
  }

  const answer = await createAgentBridge(registry).query({
    text: "Heading name",
  })

  expect(answer).not.toHaveProperty("error")

  expect(JSON.stringify([first, answer])).not.toMatch(
    /7731|Harbor|Shipping/,
  )

  await page.unmount()
})

test("an owner whose name points outside it is withheld whole, so a private source registered after it changes nothing, each of its callbacks runs once, and the first snapshot and query are whole", async () => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  const ownerElement = document.createElement("div")

  ownerElement.setAttribute("aria-label", "Shipping")

  ownerElement.setAttribute(
    "aria-labelledby",
    "late-owner-source",
  )

  const vault = document.createElement("span")

  vault.id = "late-owner-source"

  vault.textContent = "Vault 7731"

  document.body.append(ownerElement, vault)

  const calls = {
    canRead: 0,
    getLabel: 0,
    read: 0,
  }

  const owner = registry.createNode()

  // The entry under it, which makes it an owner, then the owner, and
  // the secret entry whose element the owner points at last.
  registry.register(
    {
      component: "Fake",
      kind: "text",
      label: "Carrier",
      ownership: "dom",
      read: () => "Post",
    },
    { parent: owner },
  )

  registry.register(
    {
      component: "Owner",
      getElement: () => ownerElement,
      getLabel: () => {
        calls.getLabel += 1

        return readAgentName(ownerElement).text
      },
      kind: "text",
      ownership: "dom",
      read: () => {
        calls.read += 1

        return "Ground"
      },
    },
    { node: owner },
  )

  registry.register({
    component: "Vault",
    getElement: () => vault,
    isSecret: true,
    kind: "text",
    label: "Vault",
    ownership: "dom",
    read: () => "",
  })

  const createBridge = () =>
    createAgentBridge(registry, {
      canRead: ({ component }) => {
        if (component === "Owner") {
          calls.canRead += 1
        }

        return true
      },
    })

  const snapshot = createBridge().snapshot()

  expect(calls).toEqual({
    canRead: 1,
    getLabel: 1,
    read: 1,
  })

  // It never falls to its own `aria-label`.
  expect(
    snapshot
      .filter(
        (entry): entry is AgentSnapshotEntry =>
          entry.ref !== "more" && "component" in entry,
      )
      .map(({ label }) => label),
  ).toEqual(["Carrier", "", "Vault"])

  const answer = await createBridge().query({
    text: "Carrier",
  })

  expect(answer).not.toHaveProperty("error")

  expect(calls).toEqual({
    canRead: 2,
    getLabel: 2,
    read: 2,
  })

  expect(JSON.stringify([snapshot, answer])).not.toMatch(
    /7731|Shipping/,
  )

  ownerElement.remove()

  vault.remove()
})

/**
 * A component that registers its own entry for its element, as a
 * `Picker` does for its trigger, and reads the parts a field around it
 * tracks for that element.
 */
const PartOwner = ({
  ref,
}: {
  ref?: Ref<HTMLButtonElement>
}) => {
  const own = useRef<HTMLButtonElement | null>(null)

  let parts: AgentControlParts | undefined

  useBuiltAgentEntry(() => ({
    component: "Owner",
    getDescription: () => parts?.getDescription(),
    getElement: () => {
      const element = own.current

      if (element) {
        parts = readAgentControlParts(element)
      }

      return element
    },
    getError: () => parts?.getError(),
    getHasError: () => parts?.getHasError() ?? false,
    kind: "button",
    label: "Owner",
    ownership: "dom",
  }))

  return createElement(
    "button",
    {
      ref: (element: HTMLButtonElement | null) => {
        own.current = element

        if (typeof ref === "function") {
          ref(element)
        } else if (ref) {
          ref.current = element
        }
      },
      type: "button",
    },
    "Owner",
  )
}

/**
 * A field around a child that is not a native control, as `Field` is,
 * with a description and an error, or, without `hasParts`, neither.
 */
const PartHost = ({
  callerRef,
  hasParts = true,
}: {
  callerRef?: Ref<HTMLButtonElement>
  hasParts?: boolean
}) => {
  const child = createElement(PartOwner)

  const ref = useNativeAgentControl(
    callerRef,
    "Field",
    child,
    {},
    hasParts,
  )

  hostRefs.push(ref)

  if (!hasParts) {
    return createElement(
      "div",
      null,
      cloneElement(child, { ref }),
    )
  }

  return createElement(
    "div",
    null,
    cloneElement(child, { ref }),
    createElement(
      "p",
      {
        ref:
          ref && trackAgentControlPart(ref, "description"),
      },
      "Shown on invoices",
    ),
    createElement(
      "p",
      { ref: ref && trackAgentControlPart(ref, "error") },
      "Required",
    ),
  )
}

const hostRefs: unknown[] = []

test("around a child that is not a native control, the hook registers nothing, and inside a provider the child's own entry reads the parts tracked for its element", async () => {
  const caller = {
    current: null as HTMLButtonElement | null,
  }

  // Without a provider: the caller's own ref, and nothing to read.
  hostRefs.length = 0

  const plain = await mount(
    createElement(PartHost, { callerRef: caller }),
  )

  expect(hostRefs.every((ref) => ref === caller)).toBe(true)

  await plain.unmount()

  for (const isSecret of [false, true]) {
    const registry = createAgentRegistry({
      generation: "test",
    })

    hostRefs.length = 0

    const page = await mount(
      createElement(
        AgentRegion,
        { isSecret },
        createElement(PartHost, { callerRef: caller }),
      ),
      registry,
    )

    // One entry, the child's own: the field registers nothing.
    expect(
      readEntries(registry).map(({ label }) => label),
    ).toEqual(["Owner"])

    expect(findEntry(registry, "Owner")).toMatchObject(
      isSecret
        ? { hasError: true, isSecret: true }
        : {
            description: "Shown on invoices",
            error: "Required",
          },
    )

    if (isSecret) {
      expect(
        JSON.stringify(
          createAgentBridge(registry).snapshot(),
        ),
      ).not.toMatch(/invoices|Required/)
    }

    // The caller's ref still gets the element.
    expect(caller.current?.textContent).toBe("Owner")

    await page.unmount()

    expect(caller.current).toBeNull()
  }
})

test("around a child that is not a native control, with no parts to track, the hook returns the caller's ref itself inside a provider too, as in 2.17.0", async () => {
  const object = {
    current: null as HTMLButtonElement | null,
  }

  const callback = (_element: HTMLButtonElement | null) =>
    undefined

  for (const callerRef of [object, callback, undefined]) {
    const registry = createAgentRegistry({
      generation: "test",
    })

    hostRefs.length = 0

    const page = await mount(
      createElement(PartHost, {
        callerRef,
        hasParts: false,
      }),
      registry,
    )

    expect(hostRefs.length).toBeGreaterThan(0)

    expect(hostRefs.every((ref) => ref === callerRef)).toBe(
      true,
    )

    // The child's own entry is there, with no parts.
    expect(findEntry(registry, "Owner")).not.toHaveProperty(
      "description",
    )

    await page.unmount()
  }
})

test("readAgentControlParts reads only inside an agent read: after a provider has rendered, a call outside one throws", async () => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  const page = await mount(
    createElement(PartHost),
    registry,
  )

  // Inside a read, the parts are the field's.
  expect(findEntry(registry, "Owner")).toMatchObject({
    description: "Shown on invoices",
    error: "Required",
  })

  const owner = [
    ...page.container.querySelectorAll("button"),
  ].find((button) => button.textContent === "Owner")

  if (!owner) {
    throw new Error("The owner rendered no button.")
  }

  // The provider has installed the seam, but no read is running.
  expect(() => readAgentControlParts(owner)).toThrow(
    /inside an agent read/,
  )

  await page.unmount()
})

/**
 * A custom child whose ref gets `handle`: an imperative handle, or, for
 * `OWN_ELEMENT`, its own input.
 */
const HandleChild = ({
  handle,
  ref,
}: {
  handle: unknown
  ref?: Ref<unknown>
}) => {
  const input = useRef<HTMLInputElement | null>(null)

  useImperativeHandle(
    ref,
    () => (handle === OWN_ELEMENT ? input.current : handle),
    [handle],
  )

  return createElement("input", {
    "aria-label": "Code",
    ref: input,
  })
}

/** A field around a custom child, with the caller's own ref, as `Field` is. */
const HandleHost = ({
  callerRef,
  handle,
}: {
  callerRef: Ref<unknown>
  handle: unknown
}) => {
  const child = createElement(HandleChild, { handle })

  const ref = useNativeAgentControl(
    callerRef as Ref<Element>,
    "Field",
    child,
    {},
  )

  return cloneElement(child, { ref })
}

const HANDLE_FUNCTION = () => "handle"

test("around a custom child whose imperative handle is zero, a number, an object, or a function, the hook holds no element and forwards the handle, and any cleanup, unchanged, with a provider or without", async () => {
  for (const handle of [
    0,
    7,
    { focus: () => undefined },
    HANDLE_FUNCTION,
  ]) {
    for (const registry of [
      undefined,
      createAgentRegistry({ generation: "test" }),
    ]) {
      // An object ref gets the handle, then `null`.
      const objectRef = { current: null as unknown }

      const objectPage = await mount(
        createElement(HandleHost, {
          callerRef: objectRef,
          handle,
        }),
        registry,
      )

      expect(objectRef.current).toBe(handle)

      if (registry) {
        // No element, no entry: a read finds nothing and fails nothing.
        expect(readEntries(registry)).toEqual([])
      }

      await objectPage.unmount()

      expect(objectRef.current).toBeNull()

      // A callback ref that returns a cleanup gets the handle, then
      // its cleanup, never `null`, as React 19 calls it.
      const calls: unknown[][] = []

      const callbackPage = await mount(
        createElement(HandleHost, {
          callerRef: (value: unknown) => {
            calls.push(["set", value])

            return () => {
              calls.push(["cleanup", value])
            }
          },
          handle,
        }),
        registry,
      )

      expect(calls).toEqual([["set", handle]])

      await callbackPage.unmount()

      expect(calls).toEqual([
        ["set", handle],
        ["cleanup", handle],
      ])
    }
  }
})

/** Stands for the child's own input, as its handle. */
const OWN_ELEMENT = Symbol("own element")

/** A handle whose own `nodeType` throws when anything reads it. */
const THROWING_NODE_TYPE = {
  get nodeType(): number {
    throw new Error("A handle's own nodeType was read.")
  },
}

/** The handles a child gives in turn, one render each. */
const HANDLE_SCENARIOS = [
  { handles: [null], name: "a null handle" },
  {
    handles: [THROWING_NODE_TYPE],
    name: "a handle whose own nodeType throws",
  },
  {
    handles: [null, OWN_ELEMENT, null],
    name: "a handle that turns from null to the element and back",
  },
]

/** A value as the log names it, never read through its own properties. */
const nameValue = (value: unknown) =>
  value === null
    ? "null"
    : value instanceof HTMLInputElement
      ? "element"
      : value === THROWING_NODE_TYPE
        ? "throwing"
        : "other"

/** What React itself does with a ref, with no hook between. */
const expectLog = (
  kind: "callback" | "object",
  handles: readonly unknown[],
) => {
  const names = handles.map((handle) =>
    handle === OWN_ELEMENT ? "element" : nameValue(handle),
  )

  return kind === "callback"
    ? names.flatMap((name) => [
        ["set", name],
        ["cleanup", name],
      ])
    : names.flatMap((name) => [
        ["current", name],
        ["current", "null"],
      ])
}

/** A ref of `kind` that logs every value it gets, and every cleanup run. */
const createLoggingRef = (
  kind: "callback" | "object",
  log: string[][],
): Ref<unknown> =>
  kind === "callback"
    ? (value: unknown) => {
        log.push(["set", nameValue(value)])

        return () => {
          log.push(["cleanup", nameValue(value)])
        }
      }
    : ({
        get current() {
          return null
        },
        set current(value: unknown) {
          log.push(["current", nameValue(value)])
        },
      } as Ref<unknown>)

test.each(HANDLE_SCENARIOS)(
  "through the public hook, $name reaches the caller's ref, an object or a callback, exactly as React gives it, with each cleanup, with a provider and without",
  async ({ handles }) => {
    for (const kind of ["callback", "object"] as const) {
      for (const registry of [
        undefined,
        createAgentRegistry({ generation: "test" }),
      ]) {
        const log: string[][] = []

        // Kept for the page's life, so React attaches it once a handle.
        const callerRef = createLoggingRef(kind, log)

        const [first, ...rest] = handles

        const page = await mount(
          createElement(HandleHost, {
            callerRef,
            handle: first,
          }),
          registry,
        )

        for (const handle of rest) {
          await page.render(
            createElement(HandleHost, {
              callerRef,
              handle,
            }),
          )
        }

        if (registry) {
          // A custom child is no entry: the read fails nothing.
          expect(readEntries(registry)).toEqual([])
        }

        await page.unmount()

        expect(log).toEqual(expectLog(kind, handles))
      }
    }
  },
)
