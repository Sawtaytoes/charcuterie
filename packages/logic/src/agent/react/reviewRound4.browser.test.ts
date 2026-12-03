/**
 * Review round 4 of the React seam: a composite takes its marks from
 * its own anchor element, in a real render. The missing-anchor, null
 * anchor, and once-per-read tests failed before the fix; the trigger
 * anchor tests show the pattern the fix asks components to follow.
 */

import type { ReactNode } from "react"
import { act, createElement, useRef } from "react"
import { createRoot } from "react-dom/client"
import { expect, test } from "vitest"

import { createAgentBridge } from "../createAgentBridge.ts"
import { createAgentRegistry } from "../createAgentRegistry.ts"
import type {
  AgentElement,
  AgentEntryDescriptor,
  AgentOutputEntry,
  AgentRegistry,
  AgentSnapshotEntry,
} from "../types.ts"
import {
  AgentCompositeScope,
  AgentRegistryProvider,
  useAgentEntry,
} from "./index.ts"

;(
  globalThis as unknown as Record<string, boolean>
).IS_REACT_ACT_ENVIRONMENT = true

const getEntries = (registry: AgentRegistry) =>
  createAgentBridge(registry)
    .snapshot()
    .filter(
      (
        entry: AgentOutputEntry,
      ): entry is AgentSnapshotEntry =>
        entry.ref !== "more",
    )

const readPage = async (
  page: (registry: AgentRegistry) => ReactNode,
) => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  const container = document.createElement("div")

  document.body.append(container)

  const root = createRoot(container)

  await act(async () => {
    root.render(
      createElement(
        AgentRegistryProvider,
        { registry },
        page(registry),
      ),
    )
  })

  const entries = getEntries(registry)

  await act(async () => {
    root.unmount()
  })

  container.remove()

  return entries
}

/** A part with its own element, as a real trigger's would be. */
const Part = (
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

const PRIVATE_DESCRIPTOR = {
  component: "Picker",
  kind: "singlePicker",
  label: "Private region",
  ownership: "caller",
  read: () => "private-region-value",
} as const

/**
 * A picker whose anchor is its trigger button's element. `anchor`
 * replaces it, to test an anchor that is missing or `null`.
 */
const Picker = ({
  anchor,
}: {
  anchor?: { getElement?: () => AgentElement | null }
}) => {
  const triggerRef = useRef<HTMLButtonElement>(null)

  return createElement(
    AgentCompositeScope,
    {
      descriptor: {
        ...PRIVATE_DESCRIPTOR,
        getElement: () => triggerRef.current,
        ...anchor,
      } as typeof PRIVATE_DESCRIPTOR & {
        getElement: () => AgentElement | null
      },
    },
    createElement(
      "button",
      { ref: triggerRef, type: "button" },
      createElement(Part, {
        component: "Button",
        label: "Private region",
      }),
    ),
    createElement(Part, {
      component: "Listbox",
      getChoices: () => [
        {
          label: "Private choice",
          value: "private-region-value",
        },
      ],
      label: "Regions",
    }),
  )
}

const hidden = (child: ReactNode) =>
  createElement("div", { "data-agent-hidden": "" }, child)

test("a composite anchored on its trigger is hidden with the trigger", async () => {
  const entries = await readPage(() =>
    hidden(createElement(Picker, {})),
  )

  expect(entries).toEqual([])
})

test("a composite anchored on its trigger is read when nothing hides it", async () => {
  expect(
    await readPage(() => createElement(Picker, {})),
  ).toMatchObject([
    {
      component: "Picker",
      label: "Private region",
      value: "private-region-value",
    },
  ])
})

test("a composite with no anchor is withheld, though its own fields could be read", async () => {
  // The reviewer's case: no `getElement` of its own, under a hidden
  // wrapper, so every part is dropped with its element.
  const entries = await readPage(() =>
    hidden(
      createElement(Picker, {
        anchor: { getElement: undefined },
      }),
    ),
  )

  expect(JSON.stringify(entries)).not.toMatch(/private/i)

  expect(entries).toEqual([])
})

test("a composite whose anchor is null is withheld", async () => {
  const entries = await readPage(() =>
    hidden(
      createElement(Picker, {
        anchor: { getElement: () => null },
      }),
    ),
  )

  expect(JSON.stringify(entries)).not.toMatch(/private/i)

  expect(entries).toEqual([])
})

test("a read calls the anchor and each part's getElement once", async () => {
  const calls = { anchor: 0, part: 0 }

  const CountedPart = () => {
    const elementRef = useRef<HTMLSpanElement>(null)

    useAgentEntry({
      component: "Listbox",
      getElement: () => {
        calls.part += 1

        return elementRef.current
      },
      kind: "button",
      label: "Regions",
      ownership: "dom",
    })

    return createElement(
      "span",
      { ref: elementRef },
      "List",
    )
  }

  const CountedPicker = () =>
    createElement(
      AgentCompositeScope,
      {
        descriptor: {
          component: "Picker",
          getElement: () => {
            calls.anchor += 1

            return document.body
          },
          kind: "singlePicker",
          label: "Region",
          ownership: "caller",
          read: () => "eu",
        },
      },
      createElement(CountedPart),
    )

  const registry = createAgentRegistry({
    generation: "test",
  })

  const container = document.createElement("div")

  document.body.append(container)

  const root = createRoot(container)

  await act(async () => {
    root.render(
      createElement(
        AgentRegistryProvider,
        { registry },
        createElement(CountedPicker),
      ),
    )
  })

  calls.anchor = 0

  calls.part = 0

  expect(getEntries(registry)).toHaveLength(1)

  expect(calls).toEqual({ anchor: 1, part: 1 })

  await act(async () => {
    root.unmount()
  })

  container.remove()
})
