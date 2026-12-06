/**
 * One deterministic regression test for each finding of the fifth
 * independent review of the engine (PR #462, head d55d26a). Each test
 * failed against that head.
 */

import { expect, test } from "vitest"

import { createAgentBridge } from "./createAgentBridge.ts"
import { createAgentRegistry } from "./createAgentRegistry.ts"
import type {
  AgentElement,
  AgentEntryDescriptor,
  AgentOutputEntry,
  AgentSnapshotEntry,
} from "./types.ts"

const describe = (
  overrides: Partial<AgentEntryDescriptor> &
    Pick<AgentEntryDescriptor, "kind">,
): AgentEntryDescriptor => ({
  component: "Fake",
  ownership: "component",
  ...overrides,
})

const getEntries = (output: readonly AgentOutputEntry[]) =>
  output.filter(
    (entry): entry is AgentSnapshotEntry =>
      entry.ref !== "more",
  )

const passwordElement: AgentElement = {
  closest: () => null,
  getAttribute: (name) =>
    name === "type" ? "password" : null,
}

// Finding 1: `getElement` ran up to three times in one read.

test("getElement runs once per read, so an element that changes between calls cannot drop password protection", () => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  let elementCalls = 0

  let errorCalls = 0

  registry.register(
    describe({
      // A password field on the first call, and nothing after it.
      getElement: () => {
        elementCalls += 1

        return elementCalls === 1 ? passwordElement : null
      },
      getError: () => {
        errorCalls += 1

        return "Wrong password: hunter2-value"
      },
      kind: "text",
      label: "Password",
      read: () => "hunter2-value",
    }),
  )

  const output = JSON.stringify(
    createAgentBridge(registry).snapshot(),
  )

  expect(output).toContain('"value":"[redacted]"')

  expect(output).not.toContain("hunter2")

  expect(errorCalls).toBe(0)

  expect(elementCalls).toBe(1)
})

test("a place's getElement and getIsShown run once per read, however many entries it holds", () => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  let elementCalls = 0

  let shownCalls = 0

  const settings = registry.registerPlace({
    getElement: () => {
      elementCalls += 1

      return null
    },
    getIsShown: () => {
      shownCalls += 1

      return true
    },
    label: "Settings",
  })

  for (const label of ["Save", "Reset", "Export"]) {
    registry.register(describe({ kind: "button", label }), {
      parent: settings.node,
    })
  }

  expect(
    getEntries(createAgentBridge(registry).snapshot()),
  ).toHaveLength(3)

  expect(elementCalls).toBe(1)

  expect(shownCalls).toBe(1)
})

// Finding 2: a selected alias of a hidden choice's label leaked its value.

test("a selected choice that repeats a hidden choice's label has its value withheld", async () => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  registry.register(
    describe({
      getChoices: () => [
        { label: "Everyone", value: "all" },
        {
          isHidden: true,
          label: "Board members",
          value: "board",
        },
        { label: "Board members", value: "board-alias" },
      ],
      kind: "singlePicker",
      label: "Audience",
      read: () => "board-alias",
    }),
  )

  const bridge = createAgentBridge(registry)

  expect(getEntries(bridge.snapshot())).toMatchObject([
    { isValueWithheld: true },
  ])

  const outputs = JSON.stringify([
    bridge.snapshot(),
    await bridge.query({ kind: "singlePicker" }),
  ])

  expect(outputs).not.toContain("board-alias")

  expect(outputs).not.toContain("Board members")
})

// Finding 3: one copy of a secret inside engine text exempted every copy.

test("a secret that crosses from page text into engine text is withheld, though engine text also holds it", async () => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  // The closing ". Use a ref." holds `ref.`, and so does the last
  // name followed by that closing.
  registry.register(
    describe({
      isSecret: true,
      kind: "text",
      label: "Recovery phrase",
      read: () => "ref.",
    }),
  )

  registry.register(
    describe({ kind: "button", label: "Save ref" }),
  )

  registry.register(
    describe({ kind: "button", label: "Save ref" }),
  )

  expect(
    await createAgentBridge(registry).query({
      within: "Save",
    }),
  ).toEqual({
    error:
      "That name fits 2 entries: testc2; testc3. Use a ref.",

    refs: ["testc2", "testc3"],
  })
})
