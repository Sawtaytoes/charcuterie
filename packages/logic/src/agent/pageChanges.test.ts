/**
 * A read that spans a change to the registry is thrown away. It runs
 * once more, and fails closed if the page changed again.
 */

import { expect, test } from "vitest"

import {
  createAgentBridge,
  PAGE_CHANGED_ERROR,
} from "./createAgentBridge.ts"
import { createAgentRegistry } from "./createAgentRegistry.ts"
import type { AgentElement } from "./types.ts"

const secretElement: AgentElement = {
  closest: (selector) =>
    selector === "[data-agent-secret]"
      ? secretElement
      : null,
  getAttribute: () => null,
}

/**
 * A field that turns secret when `canRead` commits a change: its
 * element moves under `data-agent-secret`, and its error quotes it.
 */
const registerMovingField = (changesPerRead: number) => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  let isSecret = false

  let changes = 0

  registry.register({
    component: "Fake",
    getElement: () => (isSecret ? secretElement : null),
    getError: () =>
      isSecret ? "Wrong code: 4417-private" : undefined,
    kind: "text",
    label: "Code",
    ownership: "component",
    read: () => (isSecret ? "4417-private" : ""),
  })

  const bridge = createAgentBridge(registry, {
    canRead: () => {
      if (changes < changesPerRead) {
        changes += 1

        isSecret = !isSecret

        registry.markChanged()
      }

      return true
    },
  })

  return bridge
}

test("a read that spans a change reads again, and answers from the page after it", () => {
  const output = registerMovingField(1).snapshot()

  expect(output).toMatchObject([
    { isSecret: true, label: "Code", value: "[redacted]" },
  ])

  expect(JSON.stringify(output)).not.toContain("private")
})

test("a page that changes during both reads fails closed", async () => {
  expect(registerMovingField(2).snapshot()).toEqual([])

  expect(
    await registerMovingField(2).query({ kind: "text" }),
  ).toEqual({ error: PAGE_CHANGED_ERROR })
})

test.each(["register", "release", "update"] as const)(
  "a %s inside every read counts as a change",
  (change) => {
    const registry = createAgentRegistry({
      generation: "test",
    })

    const button = {
      component: "Fake",
      kind: "button",
      label: "Save",
      ownership: "component",
    } as const

    const saved = registry.register(button)

    const bridge = createAgentBridge(registry, {
      canRead: () => {
        if (change === "register") {
          registry.register(button)
        } else if (change === "release") {
          registry.register(button).release()
        } else {
          saved.update(button)
        }

        return true
      },
    })

    expect(bridge.snapshot()).toEqual([])
  },
)

/**
 * A field whose `read` toggles its own element's secret mark, with no
 * registry change, as a page's `invalid` handler might in a callback.
 */
const registerSelfMarkingField = (marksPerRead: number) => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  let isMarkedSecret = false

  let marks = 0

  const element: AgentElement = {
    closest: (selector) =>
      isMarkedSecret && selector === "[data-agent-secret]"
        ? element
        : null,
    getAttribute: () => null,
  }

  registry.register({
    component: "Fake",
    getElement: () => element,
    getError: () => "Rejected PIN: 4417",
    kind: "text",
    label: "PIN",
    ownership: "component",
    read: () => {
      if (marks < marksPerRead) {
        marks += 1

        isMarkedSecret = !isMarkedSecret
      }

      return "4417"
    },
  })

  return createAgentBridge(registry)
}

test("a read whose element is marked secret partway through reads again, with no registry change", () => {
  const output = registerSelfMarkingField(1).snapshot()

  expect(output).toMatchObject([
    { isSecret: true, label: "PIN", value: "[redacted]" },
  ])

  expect(JSON.stringify(output)).not.toContain("4417")
})

test("a page whose marks change during both reads fails closed", async () => {
  expect(
    await registerSelfMarkingField(2).query({
      kind: "text",
    }),
  ).toEqual({ error: PAGE_CHANGED_ERROR })
})
