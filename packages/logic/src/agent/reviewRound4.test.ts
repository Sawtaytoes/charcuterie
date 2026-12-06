/**
 * One deterministic regression test for each backstop case of the
 * fourth independent review of the engine (PR #462, head 9fa8f78).
 * Each failed against that head, except the last two: one shows the
 * engine's own text is still left out of the whole-message check, and
 * one pins the history the leak property's oracle now models, where a
 * value read only by a query stays known after it is replaced.
 *
 * These are backstop cases under the design's rule 6: one entry's text
 * repeats another entry's secret or hidden text. The engine catches the
 * cheap, exact cases. Text a page echoes into a field that is not
 * secret is still the page's bug.
 */

import { expect, test } from "vitest"

import { createAgentBridge } from "./createAgentBridge.ts"
import { createAgentRegistry } from "./createAgentRegistry.ts"
import type {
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

test("an ambiguity message is checked whole, so a secret that spans a ref and a name is withheld", async () => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  registry.register(
    describe({
      isSecret: true,
      kind: "text",
      label: "Recovery phrase",
      read: () => "testc2 Save",
    }),
  )

  registry.register(
    describe({ kind: "button", label: "Save" }),
  )

  registry.register(
    describe({ kind: "button", label: "Save" }),
  )

  const result = await createAgentBridge(registry).query({
    within: "Save",
  })

  expect(result).toEqual({
    error:
      "That name fits 2 entries: testc2; testc3. Use a ref.",

    refs: ["testc2", "testc3"],
  })
})

test("a secret that spells only the engine's text still leaves an ambiguity message as it was", async () => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  registry.register(
    describe({
      isSecret: true,
      kind: "text",
      label: "Recovery phrase",
      read: () => "Use a ref",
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

test("a computed name that is exactly a hidden entry's punctuation-only label is withheld", () => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  registry.register(
    describe({ kind: "button", label: "???" }),
    { marks: { isHidden: true } },
  )

  registry.register(
    describe({ getLabel: () => "???", kind: "button" }),
  )

  // A name that only contains the punctuation is not withheld: a
  // looser match would catch every name with a mark in it.
  registry.register(
    describe({
      getLabel: () => "Help ???",
      kind: "button",
    }),
  )

  expect(
    getEntries(createAgentBridge(registry).snapshot()),
  ).toMatchObject([
    { isNameWithheld: true, label: "" },
    { label: "Help ???" },
  ])
})

test("a visible choice that repeats a hidden choice's label is hidden with it", () => {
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
        { label: "Board members", value: "board-copy" },
      ],
      kind: "singlePicker",
      label: "Audience",
      read: () => "all",
    }),
  )

  const output = JSON.stringify(
    createAgentBridge(registry).snapshot(),
  )

  expect(output).toContain("Everyone")

  expect(output).not.toContain("Board members")
})

test("a secret read only by a query is still scrubbed after it is replaced", async () => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  let secret = "first-secret-value"

  registry.register(
    describe({
      isSecret: true,
      kind: "text",
      label: "Recovery phrase",
      read: () => secret,
    }),
  )

  // An app bug the scrubber backstops: a public field's error quotes
  // the secret it held before.
  registry.register(
    describe({
      getError: () => "Rejected first-secret-value",
      kind: "text",
      label: "Notes",
      read: () => "",
    }),
  )

  const bridge = createAgentBridge(registry)

  await bridge.query({ kind: "text" })

  secret = "second-secret-value"

  const output = JSON.stringify(bridge.snapshot())

  expect(output).toContain("Rejected [redacted]")

  expect(output).not.toContain("first-secret-value")
})
