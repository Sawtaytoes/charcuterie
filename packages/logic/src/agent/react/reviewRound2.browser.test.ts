/**
 * Review round 2 of the React seam: one test for each defect, in a
 * real render. Each failed before its fix.
 */

import type { ReactNode } from "react"
import {
  act,
  createElement,
  Suspense,
  use,
  useRef,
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

/** A control whose element is its own `span`, as a real one's would be. */
const Control = (
  props: Partial<AgentEntryDescriptor> & { label: string },
) => {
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

const privateList = () =>
  createElement(Control, {
    component: "Listbox",
    getChoices: () => [
      { label: "Private choice", value: "private-value" },
    ],
    label: "Regions",
    read: () => "private-value",
  })

/** A picker whose own element is visible, with one part inside `wrapper`. */
const Picker = ({
  part,
  wrapper,
}: {
  part: ReactNode
  wrapper: Record<string, string>
}) => {
  const outerRef = useRef<HTMLDivElement>(null)

  return createElement(
    "div",
    { ref: outerRef },
    createElement(
      AgentCompositeScope,
      {
        descriptor: {
          component: "Picker",
          getElement: () => outerRef.current,
          kind: "singlePicker",
          label: "Region",
          ownership: "caller",
        },
      },
      createElement("div", wrapper, part),
    ),
  )
}

test("finding 1: a part inside a plain data-agent-hidden wrapper adds nothing to its composite", async () => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  const view = await render(
    createElement(
      AgentRegistryProvider,
      { registry },
      createElement(Picker, {
        part: privateList(),
        wrapper: { "data-agent-hidden": "" },
      }),
    ),
  )

  const entries = getEntries(registry)

  expect(JSON.stringify(entries)).not.toMatch(/private/i)

  expect(entries).toMatchObject([
    { component: "Picker", label: "Region" },
  ])

  await view.unmount()
})

test("finding 1: a part inside a plain data-agent-secret wrapper makes its composite secret", async () => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  const view = await render(
    createElement(
      AgentRegistryProvider,
      { registry },
      createElement(Picker, {
        part: privateList(),
        wrapper: { "data-agent-secret": "" },
      }),
    ),
  )

  const entries = getEntries(registry)

  expect(JSON.stringify(entries)).not.toContain(
    "private-value",
  )

  expect(entries).toMatchObject([
    {
      component: "Picker",
      isSecret: true,
      value: "[redacted]",
    },
  ])

  await view.unmount()
})

const portaledIntoNestedProvider = (
  outer: AgentRegistry,
  inner: AgentRegistry,
  marks: { isHidden?: boolean; isSecret?: boolean },
) =>
  createElement(
    AgentRegistryProvider,
    { registry: outer },
    createElement(
      AgentRegion,
      marks,
      createElement(
        AgentRegistryProvider,
        { registry: inner },
        createPortal(privateList(), document.body),
      ),
    ),
  )

test("finding 2: a nested provider with the same registry keeps the region's marks for a portal", async () => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  const view = await render(
    portaledIntoNestedProvider(registry, registry, {
      isHidden: true,
    }),
  )

  expect(getEntries(registry)).toEqual([])

  await view.unmount()
})

test("finding 2: a nested provider with a new registry carries the region's marks into it", async () => {
  const outer = createAgentRegistry({ generation: "test" })

  const hiddenInner = createAgentRegistry({
    generation: "test",
  })

  const hidden = await render(
    portaledIntoNestedProvider(outer, hiddenInner, {
      isHidden: true,
    }),
  )

  expect(getEntries(hiddenInner)).toEqual([])

  await hidden.unmount()

  const secretInner = createAgentRegistry({
    generation: "test",
  })

  const secret = await render(
    portaledIntoNestedProvider(outer, secretInner, {
      isSecret: true,
    }),
  )

  expect(
    JSON.stringify(getEntries(secretInner)),
  ).not.toContain("private-value")

  expect(getEntries(secretInner)).toMatchObject([
    { isSecret: true, label: "Regions" },
  ])

  await secret.unmount()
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

test("finding 3: a part that a fallback hides drops out, and comes back in its first place", async () => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  const page = (promise?: Promise<unknown>) =>
    createElement(
      AgentRegistryProvider,
      { registry },
      createElement(
        AgentCompositeScope,
        {
          descriptor: {
            component: "Picker",
            getElement: () => document.body,
            kind: "singlePicker",
            label: "Region",
            ownership: "caller",
          },
        },
        createElement(
          Suspense,
          { fallback: null },
          createElement(Control, {
            label: "First",
            read: () => "first",
          }),
          createElement(Gate, { promise }),
        ),
        createElement(Control, {
          label: "Second",
          read: () => "second",
        }),
      ),
    )

  const view = await render(page())

  const readValue = () => getEntries(registry)[0]?.value

  expect(readValue()).toBe("first")

  let resolve: () => void = () => {}

  const later = new Promise<void>((done) => {
    resolve = done
  })

  await view.rerender(page(later))

  expect(readValue()).toBe("second")

  await act(async () => {
    resolve()

    await later
  })

  expect(readValue()).toBe("first")

  await view.unmount()
})
