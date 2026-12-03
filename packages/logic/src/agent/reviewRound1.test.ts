/**
 * One deterministic regression test for each finding of the first
 * independent review of the engine (PR #462, head 90ebd14). Each test
 * failed against that head.
 */

import { expect, test } from "vitest"

import { createAgentBridge } from "./createAgentBridge.ts"
import { createAgentRegistry } from "./createAgentRegistry.ts"
import type {
  AgentElement,
  AgentEntryDescriptor,
  AgentOutputEntry,
  AgentQueryResult,
  AgentSnapshotEntry,
} from "./types.ts"

const createElement = (
  attributes: Record<string, string> = {},
  parent: AgentElement | null = null,
): AgentElement => {
  const element: AgentElement = {
    closest: (selectors) => {
      const name =
        /^\[([^\]=]+)\]$/.exec(selectors)?.[1] ?? ""

      return name in attributes
        ? element
        : (parent?.closest(selectors) ?? null)
    },
    getAttribute: (name) => attributes[name] ?? null,
  }

  return element
}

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

const getLabels = (result: AgentQueryResult) =>
  "error" in result
    ? result.error
    : getEntries(result).map((entry) => entry.label)

// Finding 1: query matched text that the projection redacts.

test("query never matches a secret through a label, place, row, or choice that shows it redacted", async () => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  registry.register(
    describe({
      isSecret: true,
      kind: "text",
      label: "API token",
      read: () => "tok9ABCD1234",
    }),
  )

  // App bugs: each name quotes the token.
  registry.register(
    describe({
      kind: "button",
      label: "Revoke tok9ABCD1234",
    }),
  )

  const place = registry.registerPlace({
    label: "Keys tok9ABCD1234",
  })

  registry.register(
    describe({ kind: "button", label: "Copy" }),
    {
      parent: place.node,
    },
  )

  const row = registry.registerRow({
    rowKey: "one",
    rowLabel: "Row tok9ABCD1234",
  })

  registry.register(
    describe({ kind: "button", label: "Rename" }),
    {
      parent: row.node,
    },
  )

  registry.register(
    describe({
      getChoices: () => [
        { label: "Use tok9ABCD1234", value: "a" },
        { label: "Use none", value: "b" },
      ],
      kind: "singlePicker",
      label: "Default key",
      read: () => "b",
    }),
  )

  const bridge = createAgentBridge(registry)

  const snapshot = JSON.stringify(bridge.snapshot())

  expect(snapshot).not.toContain("tok9ABCD1234")

  for (const text of ["tok9ABCD1234", "ABCD1234"]) {
    expect(await bridge.query({ text })).toEqual([])
  }

  expect(
    await bridge.query({ place: "tok9ABCD1234" }),
  ).toEqual([])

  expect(
    await bridge.query({ within: "Revoke tok9ABCD1234" }),
  ).toEqual({
    // No diagnostic quotes the agent's text, so a guess learns nothing.
    error: "Nothing on this page has that name.",
  })

  expect(
    await bridge.query({
      text: "tok9ABCD1234",
      within: "Default key",
    }),
  ).toMatchObject([
    { choiceCount: 0, label: "Default key" },
  ])
})

// Finding 2: a short secret in its own name.

test("a secret entry whose own name holds its value, at any length, has its name withheld", async () => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  registry.register(
    describe({
      isSecret: true,
      kind: "text",
      label: "PIN 482",
      read: () => "482",
    }),
  )

  registry.register(
    describe({
      getLabel: () => "Code 7q",
      isSecret: true,
      kind: "text",
      read: () => "7q",
    }),
  )

  const bridge = createAgentBridge(registry)

  const output = bridge.snapshot()

  expect(JSON.stringify(output)).not.toMatch(/482|7q/)

  expect(getEntries(output)).toMatchObject([
    { isNameWithheld: true, label: "", ref: "testc1" },
    { isNameWithheld: true, label: "", ref: "testc2" },
  ])

  expect(await bridge.query({ within: "PIN" })).toEqual({
    error: "Nothing on this page has that name.",
  })
})

test("a computed name that quotes a secret or hidden text is withheld, however short", () => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  registry.register(
    describe({
      isSecret: true,
      kind: "text",
      label: "PIN",
      read: () => "482",
    }),
  )

  registry.register(
    describe({
      kind: "text",
      label: "Recovery code",
      read: () => "Q7X",
    }),
    { marks: { isHidden: true } },
  )

  registry.register(
    describe({
      getChoices: () => [
        { label: "Public", value: "public" },
        { isHidden: true, label: "Staff", value: "staff" },
      ],
      kind: "singlePicker",
      label: "Audience",
      read: () => "public",
    }),
  )

  // Fake accessible names, as a seam would compute them from
  // `aria-labelledby` text that points at the wrong place.
  for (const name of [
    "Confirm 482",
    "Enter Q7X here",
    "Staff notes",
  ]) {
    registry.register(
      describe({ getLabel: () => name, kind: "text" }),
    )
  }

  registry.register(
    describe({
      getLabel: () => "Display name",
      kind: "text",
    }),
  )

  const output = createAgentBridge(registry).snapshot()

  expect(JSON.stringify(output)).not.toMatch(
    /482|Q7X|Staff/,
  )

  expect(
    getEntries(output).map(({ isNameWithheld, label }) => ({
      isNameWithheld,
      label,
    })),
  ).toEqual([
    { isNameWithheld: undefined, label: "PIN" },
    { isNameWithheld: undefined, label: "Audience" },
    { isNameWithheld: true, label: "" },
    { isNameWithheld: true, label: "" },
    { isNameWithheld: true, label: "" },
    { isNameWithheld: undefined, label: "Display name" },
  ])
})

// Finding 3: exceptions bypassed the projection.

test("a secret's error is read only as a fact, through getHasError", () => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  let getErrorCallCount = 0

  registry.register(
    describe({
      getError: () => {
        getErrorCallCount += 1

        return "The code 482 has expired"
      },
      getHasError: () => true,
      isSecret: true,
      kind: "text",
      label: "PIN",
      read: () => "482",
    }),
  )

  expect(
    getEntries(createAgentBridge(registry).snapshot())[0],
  ).toMatchObject({ hasError: true, label: "PIN" })

  expect(getErrorCallCount).toBe(0)
})

test("a callback that throws never puts its message in an output, and canRead that throws denies", async () => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  const leak = (text: string) => () => {
    throw new Error(`boom ${text}`)
  }

  registry.register(
    describe({
      getHasError: leak("tok9SECRET1"),
      isSecret: true,
      kind: "text",
      label: "API token",
      read: () => "tok9SECRET1",
    }),
  )

  registry.register(
    describe({
      getChoices: leak("CHOICE1"),
      getDescription: leak("DESCRIPTION1"),
      getError: leak("ERROR1"),
      kind: "singlePicker",
      label: "Region",
      read: leak("VALUE1"),
    }),
  )

  registry.register(
    describe({ getLabel: leak("LABEL1"), kind: "text" }),
  )

  registry.register(
    describe({
      getElement: leak("ELEMENT1"),
      kind: "text",
      label: "Unknown marks",
    }),
  )

  registry.register(
    describe({ kind: "text", label: "Denied by a throw" }),
  )

  const bridge = createAgentBridge(registry, {
    canRead: (entry) => {
      if (entry.label === "Denied by a throw") {
        throw new Error("boom POLICY1")
      }

      return true
    },
  })

  const snapshot = bridge.snapshot()

  const queried = await bridge.query({ text: "region" })

  const serialized = JSON.stringify([snapshot, queried])

  expect(serialized).not.toMatch(
    /boom|SECRET1|CHOICE1|DESCRIPTION1|ERROR1|VALUE1|LABEL1|ELEMENT1|POLICY1/,
  )

  // An entry whose marks cannot be read is left out; so is one that
  // canRead could not decide. The rest say what failed, as a fact.
  expect(
    getEntries(snapshot).map(
      ({ hasError, hasReadFailure, label, value }) => ({
        hasError,
        hasReadFailure,
        label,
        value,
      }),
    ),
  ).toEqual([
    {
      hasError: undefined,
      hasReadFailure: true,
      label: "API token",
      value: "[redacted]",
    },
    {
      hasError: undefined,
      hasReadFailure: true,
      label: "Region",
      value: undefined,
    },
  ])
})

// Finding 4: hidden and denied refs answered differently.

test("an issued ref that is hidden, denied, or released reads exactly like one never issued", async () => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  const hidden = registry.register(
    describe({ kind: "text", label: "Hidden" }),
    { marks: { isHidden: true } },
  )

  const denied = registry.register(
    describe({ kind: "text", label: "Denied" }),
  )

  const released = registry.register(
    describe({ kind: "text", label: "Released" }),
  )

  released.release()

  const bridge = createAgentBridge(registry, {
    canRead: (entry) => entry.label !== "Denied",
  })

  const never = await bridge.query({ within: "testc99" })

  expect(never).toEqual({
    error:
      "That ref is not on this page. Read the page again.",
  })

  for (const ref of [
    hidden.ref,
    denied.ref,
    released.ref,
  ]) {
    expect(await bridge.query({ within: ref })).toEqual({
      error:
        "That ref is not on this page. Read the page again.",
    })
  }
})

// Finding 5: invalid parent handles dropped inherited marks.

test("an entry under a released or foreign parent handle is left out, not attached at the root", () => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  const other = createAgentRegistry({ generation: "othr" })

  const hiddenPlace = registry.registerPlace(
    { label: "Recovery" },
    { marks: { isHidden: true } },
  )

  hiddenPlace.release()

  registry.register(
    describe({ kind: "text", label: "Recovery code" }),
    { parent: hiddenPlace.node },
  )

  // Node 1 in another registry; this registry also has a node 1.
  const foreign = other.registerPlace({
    label: "Elsewhere",
  })

  registry.register(
    describe({ kind: "text", label: "Foreign child" }),
    { parent: foreign.node },
  )

  registry.register(
    describe({ kind: "text", label: "Root" }),
  )

  expect(
    getEntries(createAgentBridge(registry).snapshot()).map(
      (entry) => entry.label,
    ),
  ).toEqual(["Root"])
})

// Finding 6: cc- autocomplete.

test("every cc- autocomplete token makes a field secret, after section and address tokens", () => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  for (const autocomplete of [
    "section-payment billing cc-name",
    "CC-GIVEN-NAME",
    "shipping cc-type",
  ]) {
    registry.register(
      describe({
        getElement: () => createElement({ autocomplete }),
        kind: "text",
        label: autocomplete,
        read: () => "Sam Rivera",
      }),
    )
  }

  const output = createAgentBridge(registry).snapshot()

  expect(JSON.stringify(output)).not.toContain("Sam Rivera")

  expect(
    getEntries(output).every((entry) => entry.isSecret),
  ).toBe(true)
})

// Finding 7: shared choice values.

test("a visible choice that shares a hidden choice's value is hidden with it", async () => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  registry.register(
    describe({
      getChoices: () => [
        { label: "Everyone", value: "all" },
        {
          isHidden: true,
          label: "Staff only",
          value: "staff",
        },
        { label: "Team", value: "staff" },
      ],
      kind: "singlePicker",
      label: "Audience",
      read: () => "staff",
    }),
  )

  const bridge = createAgentBridge(registry)

  const output = [
    bridge.snapshot(),
    await bridge.query({ within: "Audience" }),
    await bridge.query({ text: "team" }),
  ]

  expect(JSON.stringify(output)).not.toMatch(/staff|Team/i)

  expect(getEntries(bridge.snapshot())[0]).toMatchObject({
    choices: [{ label: "Everyone", value: "all" }],
    isValueWithheld: true,
  })
})

// Finding 8: a stale ref retargeted by name.

test("a ref from another page load never resolves, even to a label spelled like it", async () => {
  const before = createAgentRegistry()

  const { ref } = before.register(
    describe({ kind: "text", label: "Name" }),
  )

  const after = createAgentRegistry()

  // Twelve letters and digits: a collision is not plausible.
  expect(after.generation).toMatch(/^[a-z0-9]{12}$/)

  after.register(describe({ kind: "button", label: ref }))

  const bridge = createAgentBridge(after)

  expect(await bridge.query({ within: ref })).toEqual({
    error:
      "That ref is not on this page. Read the page again.",
  })

  expect(
    getLabels(await bridge.query({ text: ref })),
  ).toEqual([ref])
})

test("a value is withheld when the choice list cannot be read, since it might be a hidden choice", () => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  registry.register(
    describe({
      getChoices: () => {
        throw new Error("boom")
      },
      kind: "singlePicker",
      label: "Audience",
      read: () => "staff",
    }),
  )

  expect(
    getEntries(createAgentBridge(registry).snapshot())[0],
  ).toEqual({
    actions: ["setValue"],
    component: "Fake",
    hasReadFailure: true,
    isValueWithheld: true,
    kind: "singlePicker",
    label: "Audience",
    ref: "testc1",
  })
})
