/**
 * A read started inside another read, from each place page code runs
 * during a read of a composite: its anchor's `getElement`, a part's
 * `getElement`, and `canRead`. The nested read sees the part with no
 * mark; the outer read sees it hidden or secret. The nested read is
 * refused, and the outer read answers from its own marks.
 *
 * Before the engine refused nested reads and the composite merged from
 * local state, a read from the anchor replaced the outer read's part
 * marks: a hidden part gave its description and choices, and a secret
 * part left the value unredacted.
 */

import { describe, expect, test } from "vitest"

import {
  createAgentBridge,
  NESTED_READ_ERROR,
} from "../createAgentBridge.ts"
import { createAgentRegistry } from "../createAgentRegistry.ts"
import type {
  AgentBridge,
  AgentChoice,
  AgentElement,
  AgentEntryDescriptor,
  AgentOutputEntry,
  AgentQueryResult,
} from "../types.ts"
import {
  createCompositeDescriptor,
  createLiveDescriptor,
} from "./liveDescriptor.ts"

type Mark = "hidden" | "none" | "secret"

/** An element under one mark, or under none. */
const createElement = (mark: Mark): AgentElement => {
  const element: AgentElement = {
    closest: (selector) =>
      selector === `[data-agent-${mark}]` ? element : null,
    getAttribute: () => null,
  }

  return element
}

type EntryPoint = "anchor" | "canRead" | "part"

const readWithNestedReads = (
  entryPoint: EntryPoint,
  outerMark: Mark,
) => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  let depth = 0

  let calls = 0

  const nested: {
    calls: number
    query: Promise<AgentQueryResult>
    snapshot: readonly AgentOutputEntry[]
  }[] = []

  let bridge: AgentBridge | undefined

  // Once, at the outer read's depth, so a nested read that is not
  // refused cannot recurse.
  const readNested = (from: EntryPoint) => {
    if (from !== entryPoint || depth > 0 || !bridge) {
      return
    }

    depth += 1

    const before = calls

    const query = bridge.query({ kind: "singlePicker" })

    const snapshot = bridge.snapshot()

    nested.push({ calls: calls - before, query, snapshot })

    depth -= 1
  }

  const part: AgentEntryDescriptor = {
    component: "Listbox",
    getChoices: () => {
      calls += 1

      return [
        {
          label: "Private choice",
          value: "private-choice",
        },
      ]
    },
    getDescription: () => {
      calls += 1

      return "Private description"
    },
    getElement: () => {
      calls += 1

      readNested("part")

      return createElement(depth === 0 ? outerMark : "none")
    },
    kind: "button",
    ownership: "dom",
  }

  registry.register(
    createCompositeDescriptor(
      () => ({
        component: "Picker",
        getElement: () => {
          calls += 1

          readNested("anchor")

          return createElement("none")
        },
        kind: "singlePicker",
        label: "Region",
        ownership: "caller",
        read: () => {
          calls += 1

          return "region-value"
        },
      }),
      () => [part],
    ),
  )

  bridge = createAgentBridge(registry, {
    canRead: () => {
      readNested("canRead")

      return true
    },
  })

  return { nested, outer: bridge.snapshot() }
}

describe.each<EntryPoint>(["anchor", "part", "canRead"])(
  "a read started from the %s",
  (entryPoint) => {
    const expectRefused = async (
      nested: ReturnType<
        typeof readWithNestedReads
      >["nested"],
    ) => {
      expect(nested).toHaveLength(1)

      expect(nested[0]?.calls).toBe(0)

      expect(nested[0]?.snapshot).toEqual([])

      expect(await nested[0]?.query).toEqual({
        error: NESTED_READ_ERROR,
      })
    }

    test("is refused, and a part hidden on the outer read stays out of it", async () => {
      const { nested, outer } = readWithNestedReads(
        entryPoint,
        "hidden",
      )

      await expectRefused(nested)

      expect(outer).toEqual([
        expect.objectContaining({
          label: "Region",
          value: "region-value",
        }),
      ])

      expect(JSON.stringify(outer)).not.toMatch(/private/i)
    })

    test("is refused, and a part secret on the outer read keeps it secret", async () => {
      const { nested, outer } = readWithNestedReads(
        entryPoint,
        "secret",
      )

      await expectRefused(nested)

      expect(outer).toEqual([
        expect.objectContaining({
          isSecret: true,
          label: "Region",
          value: "[redacted]",
        }),
      ])

      expect(JSON.stringify(outer)).not.toMatch(
        /private|region-value/i,
      )
    })
  },
)

test("a composite's fields are its outer getElement call's merge, though its anchor calls getElement again", () => {
  // The engine refuses a nested read, so this calls the composite
  // directly: its own state must hold without that guard.
  let depth = 0

  const part: AgentEntryDescriptor = {
    component: "Listbox",
    getDescription: () => "Private description",
    getElement: () =>
      createElement(depth === 0 ? "hidden" : "none"),
    kind: "button",
    ownership: "dom",
  }

  const composite: AgentEntryDescriptor =
    createCompositeDescriptor(
      () => ({
        component: "Picker",
        getElement: () => {
          if (depth === 0) {
            depth += 1

            composite.getElement?.()

            depth -= 1
          }

          return createElement("none")
        },
        kind: "singlePicker",
        label: "Region",
        ownership: "caller",
      }),
      () => [part],
    )

  composite.getElement?.()

  expect(composite.getDescription).toBeUndefined()
})

class RegionPart implements AgentEntryDescriptor {
  readonly component = "Listbox"

  readonly kind = "button"

  readonly ownership = "dom"

  readonly #choices: readonly AgentChoice[] = [
    { label: "Europe", value: "eu" },
  ]

  getChoices() {
    return this.#choices
  }

  getElement() {
    return createElement("none")
  }
}

class RegionField implements AgentEntryDescriptor {
  readonly component = "Picker"

  readonly kind = "singlePicker"

  readonly label = "Region"

  readonly ownership = "caller"

  readonly #element = createElement("none")

  readonly #value = "eu"

  getElement() {
    return this.#element
  }

  read() {
    return this.#value
  }
}

test("a class descriptor's private fields reach its callbacks through a live descriptor and a composite", () => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  const field = new RegionField()

  registry.register(createLiveDescriptor(() => field))

  registry.register(
    createCompositeDescriptor(
      () => field,
      () => [new RegionPart()],
    ),
  )

  expect(createAgentBridge(registry).snapshot()).toEqual([
    expect.objectContaining({ ref: "testc1", value: "eu" }),
    expect.objectContaining({
      choices: [{ label: "Europe", value: "eu" }],
      ref: "testc2",
      value: "eu",
    }),
  ])
})
