/**
 * A composite reads each property of its own descriptor once per read,
 * and captures each part whole: its marks and its fields from one
 * moment, so a change partway through a read never pairs one part's
 * old marks with its new fields.
 */

import { expect, test } from "vitest"

import { createAgentBridge } from "../createAgentBridge.ts"
import { createAgentRegistry } from "../createAgentRegistry.ts"
import { agentDescriptorKeys } from "../descriptorKeys.ts"
import type {
  AgentElement,
  AgentEntryDescriptor,
} from "../types.ts"
import {
  createCompositeDescriptor,
  createLiveDescriptor,
} from "./liveDescriptor.ts"

const createElement = (
  mark: "hidden" | "none",
): AgentElement => {
  const element: AgentElement = {
    closest: (selector) =>
      selector === `[data-agent-${mark}]` ? element : null,
    getAttribute: () => null,
  }

  return element
}

test("a composite reads each of its own properties once per read", () => {
  const counts: Record<string, number> = {}

  const values = {
    component: "Picker",
    getChoices: () => [{ label: "Europe", value: "eu" }],
    getDescription: () => "Where the data lives",
    getElement: () => createElement("none"),
    getError: () => "Pick a region",
    getHasError: () => true,
    getIsDisabled: () => false,
    getIsReadOnly: () => false,
    getLabel: () => "Region",
    getRange: () => ({}),
    getTransitions: () => ({}),
    hasOpener: false,
    isClearable: true,
    isMovable: false,
    isSecret: false,
    kind: "singlePicker",
    label: "Region",
    ownership: "caller",
    read: () => "eu",
  } satisfies Required<AgentEntryDescriptor>

  expect(Object.keys(values).sort()).toEqual(
    [...agentDescriptorKeys].sort(),
  )

  const own = {}

  for (const [key, value] of Object.entries(values)) {
    counts[key] = 0

    Object.defineProperty(own, key, {
      enumerable: true,
      get: () => {
        counts[key] = (counts[key] ?? 0) + 1

        return value
      },
    })
  }

  const registry = createAgentRegistry({
    generation: "test",
  })

  registry.register(
    createCompositeDescriptor(
      () => own as AgentEntryDescriptor,
      () => [],
    ),
  )

  expect(
    createAgentBridge(registry).snapshot(),
  ).toHaveLength(1)

  expect(counts).toEqual(
    Object.fromEntries(
      agentDescriptorKeys.map((key) => [key, 1]),
    ),
  )
})

test("a composite's own isSecret that answers true once keeps the entry secret", () => {
  let secretReads = 0

  const own = {
    component: "Picker",
    getElement: () => createElement("none"),
    getError: () => "Wrong code: 4417-private",
    get isSecret() {
      secretReads += 1

      return secretReads === 1
    },
    kind: "text",
    label: "Code",
    ownership: "caller",
    read: () => "4417-private",
  } as const

  const registry = createAgentRegistry({
    generation: "test",
  })

  registry.register(
    createCompositeDescriptor(
      () => own,
      () => [],
    ),
  )

  const output = createAgentBridge(registry).snapshot()

  expect(output).toMatchObject([
    { isSecret: true, value: "[redacted]" },
  ])

  expect(JSON.stringify(output)).not.toContain("private")
})

test("a part's fields come from the moment its marks were read, though the anchor changes it after", () => {
  // The part's live source, which a commit inside the anchor replaces:
  // the part moves under a hidden region and takes private fields.
  let source: AgentEntryDescriptor = {
    component: "Listbox",
    getDescription: () => "Pick a region",
    getElement: () => createElement("none"),
    kind: "button",
    ownership: "dom",
  }

  const part = createLiveDescriptor(() => source)

  const composite = createCompositeDescriptor(
    () => ({
      component: "Picker",
      getElement: () => {
        source = {
          component: "Listbox",
          getDescription: () => "Private description",
          getElement: () => createElement("hidden"),
          kind: "button",
          ownership: "dom",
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

  expect(composite.getDescription?.()).toBe("Pick a region")
})

test("a hidden part's fields are never read, so a getter that throws there keeps the composite", () => {
  const hiddenPart = {
    component: "Listbox",
    get getDescription(): () => string {
      throw new Error("not readable while hidden")
    },
    getElement: () => createElement("hidden"),
    kind: "button",
    ownership: "dom",
  } as const

  const registry = createAgentRegistry({
    generation: "test",
  })

  registry.register(
    createCompositeDescriptor(
      () => ({
        component: "Picker",
        getElement: () => createElement("none"),
        kind: "singlePicker",
        label: "Region",
        ownership: "caller",
        read: () => "eu",
      }),
      () => [hiddenPart],
    ),
  )

  expect(
    createAgentBridge(registry).snapshot(),
  ).toMatchObject([{ label: "Region", value: "eu" }])
})
