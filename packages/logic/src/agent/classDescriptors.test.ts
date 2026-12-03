/**
 * A descriptor may be a class instance whose methods use private
 * fields. The engine calls each callback with the descriptor as its
 * receiver, as `descriptor.read()` would.
 */

import { expect, test } from "vitest"

import { createAgentBridge } from "./createAgentBridge.ts"
import { createAgentRegistry } from "./createAgentRegistry.ts"
import type {
  AgentChoice,
  AgentElement,
  AgentEntryDescriptor,
} from "./types.ts"

const createInput = (
  type: string | null,
): AgentElement => ({
  closest: () => null,
  getAttribute: (name) => (name === "type" ? type : null),
})

class RegionField implements AgentEntryDescriptor {
  readonly component = "Fake"

  readonly kind = "singlePicker"

  readonly label: string

  readonly ownership = "component"

  readonly #choices: readonly AgentChoice[] = [
    { label: "Europe", value: "eu" },
    { label: "Asia", value: "ap" },
  ]

  readonly #element: AgentElement

  readonly #value = "eu"

  constructor(label: string, element: AgentElement) {
    this.label = label

    this.#element = element
  }

  getChoices() {
    return this.#choices
  }

  getElement() {
    return this.#element
  }

  read() {
    return this.#value
  }
}

test("a class descriptor's private fields reach read, getElement, and getChoices", () => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  registry.register(
    new RegionField("Region", createInput(null)),
  )

  // `getElement` gives a password field, so this one reads as secret.
  registry.register(
    new RegionField(
      "Backup region",
      createInput("password"),
    ),
  )

  const output = createAgentBridge(registry).snapshot()

  expect(output).toEqual([
    {
      actions: ["setValue"],
      choices: [
        { label: "Europe", value: "eu" },
        { label: "Asia", value: "ap" },
      ],
      component: "Fake",
      kind: "singlePicker",
      label: "Region",
      ref: "testc1",
      value: "eu",
    },
    {
      actions: ["setValue"],
      component: "Fake",
      isSecret: true,
      kind: "singlePicker",
      label: "Backup region",
      ref: "testc2",
      value: "[redacted]",
    },
  ])
})
