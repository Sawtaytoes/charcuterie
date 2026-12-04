/**
 * The deterministic regression test for the should-fix of the sixth
 * independent review of the engine (PR #462, head 504b44b). It failed
 * against that head.
 */

import { expect, test } from "vitest"

import { createAgentBridge } from "./createAgentBridge.ts"
import { createAgentRegistry } from "./createAgentRegistry.ts"
import type { AgentEntryDescriptor } from "./types.ts"

const describe = (
  overrides: Partial<AgentEntryDescriptor> &
    Pick<AgentEntryDescriptor, "kind">,
): AgentEntryDescriptor => ({
  component: "Fake",
  ownership: "component",
  ...overrides,
})

test("a secret that spans the engine's opening and its first ref leaves an ambiguity message as it was", async () => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  // Wholly inside "That name fits 2 entries: testc2", which is two
  // engine pieces side by side.
  registry.register(
    describe({
      isSecret: true,
      kind: "text",
      label: "Recovery phrase",
      read: () => "entries: testc2",
    }),
  )

  registry.register(
    describe({ kind: "button", label: "Save" }),
  )

  registry.register(
    describe({ kind: "button", label: "Save" }),
  )

  expect(
    await createAgentBridge(registry).query({
      within: "Save",
    }),
  ).toEqual({
    error:
      "That name fits 2 entries: testc2 Save; testc3 Save. Use a ref.",

    refs: ["testc2", "testc3"],
  })
})
