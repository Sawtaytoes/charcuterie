/**
 * The third identity property from the agent bridge design, phases
 * 4–5: **a composite is one entry**. fast-check renders a composite
 * with random parts, some of them composites of their own, beside
 * random standalone entries, then mounts and unmounts parts. After
 * every render, the snapshot has exactly one entry for the composite,
 * under the same ref, and one for each standalone entry, and no part
 * is an entry.
 *
 * `createElement` rather than JSX: this project's browser config has
 * no JSX plugin.
 */

import fc from "fast-check"
import type { ReactNode } from "react"
import { act, createElement } from "react"
import { createRoot } from "react-dom/client"
import { expect, test } from "vitest"

import { createAgentBridge } from "../createAgentBridge.ts"
import { createAgentRegistry } from "../createAgentRegistry.ts"
import {
  AgentCompositeScope,
  AgentRegistryProvider,
  useAgentEntry,
} from "./index.ts"

;(
  globalThis as unknown as Record<string, boolean>
).IS_REACT_ACT_ENVIRONMENT = true

/**
 * An element every part and anchor can name; nothing marks it. In the
 * page: an element taken out of it is hidden.
 */
const anchor = document.body.appendChild(
  document.createElement("button"),
)

const Entry = ({ label }: { label: string }) => {
  useAgentEntry({
    component: "Button",
    getElement: () => anchor,
    kind: "button",
    label,
    ownership: "dom",
  })

  return null
}

type Part =
  | { label: string; type: "entry" }
  | {
      label: string
      parts: readonly Part[]
      type: "composite"
    }

const Composite = ({
  label,
  parts,
}: {
  label: string
  parts: readonly Part[]
}): ReactNode =>
  createElement(
    AgentCompositeScope,
    {
      descriptor: {
        component: "Picker",
        getElement: () => anchor,
        kind: "singlePicker",
        label,
        ownership: "caller",
      },
    },
    ...parts.map(renderPart),
  )

const renderPart = (
  part: Part,
  index: number,
): ReactNode =>
  part.type === "entry"
    ? createElement(Entry, {
        key: `${index}-${part.label}`,
        label: part.label,
      })
    : createElement(Composite, {
        key: `${index}-${part.label}`,
        label: part.label,
        parts: part.parts,
      })

const partArbitrary: fc.Arbitrary<Part> = fc.letrec<{
  part: Part
}>((tie) => ({
  part: fc.oneof(
    { depthSize: "small", withCrossShrink: true },
    fc.record({
      label: fc.constantFrom("Trigger", "List", "Option"),
      type: fc.constant("entry" as const),
    }),
    fc.record({
      label: fc.constantFrom("Inner picker", "Inner list"),
      parts: fc.array(tie("part"), { maxLength: 3 }),
      type: fc.constant("composite" as const),
    }),
  ),
})).part

const pageArbitrary = fc.record({
  parts: fc.array(partArbitrary, { maxLength: 4 }),
  standalone: fc.nat({ max: 3 }),
})

const Page = ({
  page,
}: {
  page: { parts: readonly Part[]; standalone: number }
}) =>
  createElement(
    "div",
    null,
    createElement(Composite, {
      label: "Region",
      parts: page.parts,
    }),
    ...Array.from({ length: page.standalone }, (_, index) =>
      createElement(Entry, {
        key: `standalone-${index}`,
        label: `Standalone ${index}`,
      }),
    ),
  )

test("a composite is one entry, under one ref, whatever parts mount and unmount", async () => {
  await fc.assert(
    fc.asyncProperty(
      fc.array(pageArbitrary, {
        maxLength: 4,
        minLength: 1,
      }),
      async (pages) => {
        const registry = createAgentRegistry({
          generation: "test",
        })

        const bridge = createAgentBridge(registry)

        const container = document.createElement("div")

        document.body.append(container)

        const root = createRoot(container)

        let compositeRef: string | undefined

        try {
          for (const page of pages) {
            await act(async () => {
              root.render(
                createElement(
                  AgentRegistryProvider,
                  { registry },
                  createElement(Page, { page }),
                ),
              )
            })

            const labels = bridge
              .snapshot()
              .map((entry) =>
                "label" in entry ? entry.label : entry.ref,
              )

            expect(labels.sort()).toEqual(
              [
                "Region",
                ...Array.from(
                  { length: page.standalone },
                  (_, index) => `Standalone ${index}`,
                ),
              ].sort(),
            )

            const region = bridge
              .snapshot()
              .find(
                (entry) =>
                  "label" in entry &&
                  entry.label === "Region",
              )

            compositeRef ??= region?.ref

            expect(region?.ref).toBe(compositeRef)
          }
        } finally {
          await act(async () => {
            root.unmount()
          })

          container.remove()
        }
      },
    ),
    { numRuns: 25 },
  )
})
