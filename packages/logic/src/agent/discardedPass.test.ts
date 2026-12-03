/**
 * A pass thrown away for a page change adds nothing to the secret
 * history. Before the fix, it kept a value it read under a secret
 * mark that the change removed, and every later read redacted that
 * public text. The test failed against a2f5b3a.
 */

import { expect, test } from "vitest"

import { createAgentBridge } from "./createAgentBridge.ts"
import { createAgentRegistry } from "./createAgentRegistry.ts"
import type { AgentElement } from "./types.ts"

test("a value read under a secret mark that a page change removed is not remembered as a secret", () => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  let isMarkedSecret = true

  let value = "private-draft"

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
    kind: "text",
    label: "Summary",
    ownership: "component",
    read: () => {
      // The page publishes the draft during the first read: the
      // value is public now, and the secret mark is gone.
      if (isMarkedSecret) {
        value = "public-summary"

        isMarkedSecret = false

        registry.markChanged()
      }

      return value
    },
  })

  const bridge = createAgentBridge(registry)

  expect(bridge.snapshot()).toMatchObject([
    { label: "Summary", value: "public-summary" },
  ])

  expect(bridge.snapshot()).toMatchObject([
    { label: "Summary", value: "public-summary" },
  ])
})
