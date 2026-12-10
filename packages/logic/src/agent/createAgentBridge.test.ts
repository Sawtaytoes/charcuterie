/**
 * The read half of the agent bridge, against fake entries: no DOM, no
 * React. Each test names the rule from the design it pins.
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

/**
 * A fake element: attributes plus a parent, and a `closest` that only
 * understands `[attribute]`, the one selector form the engine asks.
 */
const createElement = (
  attributes: Record<string, string> = {},
  parent: AgentElement | null = null,
): AgentElement => {
  const element: AgentElement = {
    closest: (selectors) => {
      const name = /^\[([^\]=]+)\]$/.exec(selectors)?.[1]

      if (!name) {
        throw new Error(
          `Unsupported selector: ${selectors}`,
        )
      }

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

const expectEntries = (result: AgentQueryResult) => {
  if ("error" in result) {
    throw new Error(result.error)
  }

  return getEntries(result)
}

test("a snapshot lists each entry with its ref, kind, label, value, and verbs", () => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  registry.register(
    describe({
      component: "Tabs",
      getChoices: () => [
        { label: "General", value: "general" },
        { label: "Members", value: "members" },
      ],
      kind: "singlePicker",
      label: "Settings sections",
      read: () => "general",
    }),
  )

  registry.register(
    describe({
      component: "Checkbox",
      kind: "checkbox",
      label: "Weekly digest",
      ownership: "dom",
      read: () => true,
    }),
  )

  expect(createAgentBridge(registry).snapshot()).toEqual([
    {
      actions: ["setValue"],
      choices: [
        { label: "General", value: "general" },
        { label: "Members", value: "members" },
      ],
      component: "Tabs",
      kind: "singlePicker",
      label: "Settings sections",
      ref: "testc1",
      value: "general",
    },
    {
      actions: ["setChecked", "toggle"],
      component: "Checkbox",
      kind: "checkbox",
      label: "Weekly digest",
      ref: "testc2",
      value: true,
    },
  ])
})

test("a status shows every state and the moves legal from the current one, and is read only by default", () => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  registry.register(
    describe({
      getTransitions: () => ({
        error: ["idle", "loading"],
        idle: ["loading"],
        loading: ["error", "success"],
        success: ["idle", "loading"],
      }),
      kind: "status",
      label: "Save status",
      read: () => "loading",
    }),
  )

  const [entry] = getEntries(
    createAgentBridge(registry).snapshot(),
  )

  expect(entry).toMatchObject({
    actions: [],
    next: ["error", "success"],
    states: ["error", "idle", "loading", "success"],
    value: "loading",
  })
})

test("a disabled or read-only entry offers no verbs", () => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  registry.register(
    describe({
      getIsDisabled: () => true,
      kind: "text",
      label: "Name",
      read: () => "Atlas",
    }),
  )

  registry.register(
    describe({
      getIsReadOnly: () => true,
      kind: "checkbox",
      label: "Locked",
      read: () => false,
    }),
  )

  expect(
    getEntries(createAgentBridge(registry).snapshot()).map(
      ({ actions, isDisabled, isReadOnly }) => ({
        actions,
        isDisabled,
        isReadOnly,
      }),
    ),
  ).toEqual([
    {
      actions: [],
      isDisabled: true,
      isReadOnly: undefined,
    },
    {
      actions: [],
      isDisabled: undefined,
      isReadOnly: true,
    },
  ])
})

test("a ref carries the registry's generation, so a ref from an earlier page load never resolves", async () => {
  const before = createAgentRegistry()

  const after = createAgentRegistry()

  expect(before.generation).not.toBe(after.generation)

  expect(before.generation).toMatch(/^[a-z0-9]{12}$/)

  const { ref } = before.register(
    describe({ kind: "text", label: "Name" }),
  )

  after.register(describe({ kind: "text", label: "Name" }))

  expect(
    await createAgentBridge(after).query({ within: ref }),
  ).toEqual({
    error:
      "That ref is not on this page. Read the page again.",
  })
})

test("a released ref is not on the page, and its counter is never issued again", async () => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  const first = registry.register(
    describe({ kind: "text", label: "Name" }),
  )

  first.release()

  // Releasing twice is a no-op, as cleanup order is nobody's to control.
  first.release()

  const second = registry.register(
    describe({ kind: "text", label: "Name" }),
  )

  expect(second.ref).toBe("testc2")

  const bridge = createAgentBridge(registry)

  expect(await bridge.query({ within: "testc1" })).toEqual({
    error:
      "That ref is not on this page. Read the page again.",
  })

  expect(await bridge.query({ within: "testc9" })).toEqual({
    error:
      "That ref is not on this page. Read the page again.",
  })
})

test("a label that looks like a ref is still matched as a name", async () => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  registry.register(
    describe({ kind: "button", label: "Arc2" }),
  )

  expect(
    expectEntries(
      await createAgentBridge(registry).query({
        within: "Arc2",
      }),
    ).map((entry) => entry.label),
  ).toEqual(["Arc2"])
})

test("data-agent-hidden drops an entry through its DOM ancestors and through its logical parent", () => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  const hiddenSection = createElement({
    "data-agent-hidden": "",
  })

  registry.register(
    describe({
      getElement: () => createElement({}, hiddenSection),
      kind: "text",
      label: "Recovery code",
    }),
  )

  // A portaled dialog: its DOM is under <body>, but its owner is in a
  // hidden region, so it inherits the mark through the logical chain.
  const owner = registry.registerPlace({
    getElement: () => hiddenSection,
    label: "Recovery",
  })

  registry.register(
    describe({
      getElement: () => createElement(),
      kind: "button",
      label: "Copy codes",
    }),
    { parent: owner.node },
  )

  // An AgentRegion's marks reach portaled content with no element.
  const region = registry.registerPlace(
    { label: "Keys" },
    { marks: { isHidden: true } },
  )

  registry.register(
    describe({ kind: "button", label: "Rotate key" }),
    { parent: region.node },
  )

  registry.register(
    describe({ kind: "button", label: "Save" }),
  )

  expect(
    getEntries(createAgentBridge(registry).snapshot()).map(
      (entry) => entry.label,
    ),
  ).toEqual(["Save"])
})

test("a hidden target reads as not found, so the agent cannot learn it exists", async () => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  const { ref } = registry.register(
    describe({ kind: "text", label: "Recovery code" }),
    { marks: { isHidden: true } },
  )

  const bridge = createAgentBridge(registry)

  expect(
    await bridge.query({ within: "Recovery code" }),
  ).toEqual({
    error: "Nothing on this page has that name.",
  })

  // A hidden ref reads exactly like a released one.
  expect(await bridge.query({ within: ref })).toEqual({
    error:
      "That ref is not on this page. Read the page again.",
  })
})

test("a secret's value is redacted once filled, and its free text never leaves the page", () => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  registry.register(
    describe({
      getDescription: () => "Your PIN is 482",
      getElement: () =>
        createElement({ autocomplete: "one-time-code" }),
      getError: () => '"482" is too short',
      // A secret's error state comes from here, never from getError.
      getHasError: () => true,
      kind: "text",
      label: "PIN",
      read: () => "482",
    }),
  )

  registry.register(
    describe({
      getElement: () => createElement({ type: "password" }),
      kind: "text",
      label: "Password",
      read: () => "",
    }),
  )

  const output = createAgentBridge(registry).snapshot()

  expect(getEntries(output)).toEqual([
    {
      actions: ["setValue", "clear"],
      component: "Fake",
      hasError: true,
      isSecret: true,
      kind: "text",
      label: "PIN",
      ref: "testc1",
      value: "[redacted]",
    },
    {
      actions: ["setValue", "clear"],
      component: "Fake",
      isSecret: true,
      kind: "text",
      label: "Password",
      ref: "testc2",
      value: "",
    },
  ])

  // The three-digit PIN is too short to scrub, so the allowlist alone
  // keeps it in: it appears nowhere.
  expect(JSON.stringify(output)).not.toContain("482")
})

test("data-agent-secret covers everything inside it, and a secret's choices are dropped", () => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  const secretField = createElement({
    "data-agent-secret": "",
  })

  registry.register(
    describe({
      getChoices: () => [
        { label: "Account 1234", value: "acct-1234" },
      ],
      getElement: () => createElement({}, secretField),
      kind: "singlePicker",
      label: "Account",
      read: () => "acct-1234",
    }),
  )

  const output = createAgentBridge(registry).snapshot()

  expect(getEntries(output)[0]).toMatchObject({
    isSecret: true,
    value: "[redacted]",
  })

  expect(JSON.stringify(output)).not.toContain("1234")
})

test("a secret replaced since an earlier read is still scrubbed from another field's text", () => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  let token = "first-token-value"

  registry.register(
    describe({
      isSecret: true,
      kind: "text",
      label: "API token",
      read: () => token,
    }),
  )

  // An app bug: another field echoes the old token in its error.
  registry.register(
    describe({
      getError: () =>
        "Token first-token-value was rejected",
      kind: "text",
      label: "Webhook",
      read: () => "",
    }),
  )

  const bridge = createAgentBridge(registry)

  bridge.snapshot()

  token = "second-token-value"

  const output = bridge.snapshot()

  expect(JSON.stringify(output)).not.toContain(
    "first-token-value",
  )

  expect(getEntries(output)[1]?.error).toBe(
    "Token [redacted] was rejected",
  )
})

test("a value that is a hidden choice is withheld, and the hidden choice is never listed", async () => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  registry.register(
    describe({
      getChoices: () => [
        { label: "Public", value: "public" },
        {
          isHidden: true,
          label: "Staff only",
          value: "staff",
        },
      ],
      kind: "singlePicker",
      label: "Visibility",
      read: () => "staff",
    }),
  )

  const bridge = createAgentBridge(registry)

  const output = bridge.snapshot()

  expect(getEntries(output)[0]).toEqual({
    actions: ["setValue"],
    choices: [{ label: "Public", value: "public" }],
    component: "Fake",
    isValueWithheld: true,
    kind: "singlePicker",
    label: "Visibility",
    ref: "testc1",
  })

  const queried = await bridge.query({
    text: "staff",
    within: "Visibility",
  })

  expect(JSON.stringify([output, queried])).not.toMatch(
    /staff/i,
  )
})

test("canRead drops an entry from every output, and no diagnostic names it", async () => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  registry.register(
    describe({ kind: "text", label: "Billing email" }),
  )

  registry.register(
    describe({ kind: "text", label: "Display email" }),
  )

  const bridge = createAgentBridge(registry, {
    canRead: (entry) => !entry.label.startsWith("Billing"),
  })

  expect(
    getEntries(bridge.snapshot()).map(
      (entry) => entry.label,
    ),
  ).toEqual(["Display email"])

  // Without canRead this would be ambiguous and list both; with it,
  // only the readable entry exists.
  expect(
    expectEntries(
      await bridge.query({ within: "email" }),
    ).map((entry) => entry.label),
  ).toEqual(["Display email"])

  expect(
    await bridge.query({ within: "Billing email" }),
  ).toEqual({
    error: "Nothing on this page has that name.",
  })
})

test("canRead sees the entry's place and row", () => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  const members = registry.registerPlace({
    label: "Members",
  })

  const row = registry.registerRow(
    { rowKey: "sam", rowLabel: "Sam Rivera" },
    { parent: members.node },
  )

  registry.register(
    describe({ kind: "button", label: "Remove" }),
    { parent: row.node },
  )

  const seen: unknown[] = []

  createAgentBridge(registry, {
    canRead: (entry) => {
      seen.push(entry)

      return true
    },
  }).snapshot()

  expect(seen).toEqual([
    {
      component: "Fake",
      kind: "button",
      label: "Remove",
      place: "Members",
      ref: "testc1",
      row: "Sam Rivera",
      rowKey: "sam",
    },
  ])
})

test("entries in a closed place come after the shown ones, marked and placed", () => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  let isEmailOpen = false

  const notifications = registry.registerPlace({
    label: "Notifications",
  })

  const email = registry.registerPlace(
    { getIsShown: () => isEmailOpen, label: "Email" },
    { parent: notifications.node },
  )

  registry.register(
    describe({
      kind: "checkbox",
      label: "Deploy failures",
      read: () => false,
    }),
    { parent: email.node },
  )

  registry.register(
    describe({ kind: "text", label: "Project name" }),
  )

  const bridge = createAgentBridge(registry)

  expect(
    getEntries(bridge.snapshot()).map(
      ({ isShown, label, place }) => ({
        isShown,
        label,
        place,
      }),
    ),
  ).toEqual([
    {
      isShown: undefined,
      label: "Project name",
      place: undefined,
    },
    {
      isShown: false,
      label: "Deploy failures",
      place: "Notifications > Email",
    },
  ])

  isEmailOpen = true

  // Open and alone with its label: the place is no longer worth its
  // bytes, and mount order returns.
  const [reopened] = getEntries(bridge.snapshot())

  expect(reopened?.label).toBe("Deploy failures")

  expect(reopened?.place).toBeUndefined()
})

test("a shared label carries its place, and a place path picks between look-alikes", async () => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  for (const channel of ["Email", "Slack"]) {
    const place = registry.registerPlace({ label: channel })

    registry.register(
      describe({
        kind: "checkbox",
        label: "Deploy failures",
        read: () => false,
      }),
      { parent: place.node },
    )
  }

  const bridge = createAgentBridge(registry)

  expect(
    getEntries(bridge.snapshot()).map(
      (entry) => entry.place,
    ),
  ).toEqual(["Email", "Slack"])

  expect(
    await bridge.query({ within: "Deploy failures" }),
  ).toEqual({
    error:
      "That name fits 2 entries: testc1 Deploy failures (Email); testc2 Deploy failures (Slack). Use a ref.",
    refs: ["testc1", "testc2"],
  })

  expect(
    expectEntries(
      await bridge.query({
        within: "slack > deploy failures",
      }),
    ).map((entry) => entry.ref),
  ).toEqual(["testc2"])
})

test("an exact match does not win over a superset, because labels are page text", async () => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  registry.register(
    describe({ kind: "text", label: "Tip" }),
  )

  registry.register(
    describe({ kind: "text", label: "Custom tip" }),
  )

  registry.register(
    describe({ kind: "text", label: "Username" }),
  )

  const bridge = createAgentBridge(registry)

  expect(await bridge.query({ within: "Tip" })).toEqual({
    error:
      "That name fits 2 entries: testc1 Tip; testc2 Custom tip. Use a ref.",
    refs: ["testc1", "testc2"],
  })

  // Whole words: "Name" does not find "Username".
  expect(await bridge.query({ within: "name" })).toEqual({
    error: "Nothing on this page has that name.",
  })
})

test("matching ignores case and accents", async () => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  registry.register(
    describe({ kind: "singlePicker", label: "Région" }),
  )

  registry.register(
    describe({ kind: "text", label: "Straße" }),
  )

  const bridge = createAgentBridge(registry)

  expect(
    expectEntries(
      await bridge.query({ within: "region" }),
    )[0]?.ref,
  ).toBe("testc1")

  expect(
    expectEntries(
      await bridge.query({ within: "STRASSE" }),
    )[0]?.ref,
  ).toBe("testc2")
})

test("a long choice list is counted in the snapshot and paged by query", async () => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  const choices = Array.from(
    { length: 120 },
    (_, index) => ({
      label: `Region ${index}`,
      value: `region-${index}`,
    }),
  )

  registry.register(
    describe({
      getChoices: () => choices,
      kind: "singlePicker",
      label: "Region",
      read: () => "region-0",
    }),
  )

  const bridge = createAgentBridge(registry)

  const [entry] = getEntries(bridge.snapshot())

  expect(entry?.choices).toBeUndefined()

  expect(entry?.choiceCount).toBe(120)

  const page = expectEntries(
    await bridge.query({ from: 100, within: "Region" }),
  )[0]

  expect(page?.choiceCount).toBe(120)

  expect(
    page?.choices?.map((choice) => choice.value),
  ).toEqual(
    choices.slice(100).map((choice) => choice.value),
  )

  const matching = expectEntries(
    await bridge.query({
      text: "region 11",
      within: "Region",
    }),
  )[0]

  // "Region 11", and 110 to 119.
  expect(matching?.choiceCount).toBe(11)
})

test("query filters by kind, place, and whole words, and a list whose choices match comes back with only those", async () => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  const billing = registry.registerPlace({
    label: "Billing",
  })

  registry.register(
    describe({ kind: "text", label: "Card holder" }),
    { parent: billing.node },
  )

  registry.register(
    describe({
      getChoices: () => [
        { label: "Europe", value: "eu" },
        { label: "North America", value: "na" },
      ],
      kind: "singlePicker",
      label: "Region",
      read: () => "eu",
    }),
  )

  const bridge = createAgentBridge(registry)

  expect(
    expectEntries(await bridge.query({ kind: "text" })).map(
      (entry) => entry.label,
    ),
  ).toEqual(["Card holder"])

  expect(
    expectEntries(
      await bridge.query({ place: "billing" }),
    ).map((entry) => entry.label),
  ).toEqual(["Card holder"])

  const [region] = expectEntries(
    await bridge.query({ text: "america" }),
  )

  expect(region).toMatchObject({
    choiceCount: 1,
    choices: [{ label: "North America", value: "na" }],
    label: "Region",
  })
})

test("query refuses a call with nothing to find, and from without within", async () => {
  const bridge = createAgentBridge(
    createAgentRegistry({ generation: "test" }),
  )

  expect(await bridge.query({})).toEqual({
    error:
      'Pass at least one of "text", "within", "kind", or "place".',
  })

  expect(
    await bridge.query({ from: 50, kind: "text" }),
  ).toEqual({ error: '"from" needs "within".' })
})

test("past 100 entries, a snapshot ends with a more entry", () => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  for (let index = 0; index < 130; index += 1) {
    registry.register(
      describe({
        kind: "button",
        label: `Action ${index}`,
      }),
    )
  }

  const output = createAgentBridge(registry).snapshot()

  expect(output).toHaveLength(101)

  expect(output.at(-1)).toEqual({
    count: 30,
    ref: "more",
    use: "query",
  })
})

test("update replaces a descriptor without a new ref, and subscribe hears registration changes", () => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  let changeCount = 0

  const unsubscribe = registry.subscribe(() => {
    changeCount += 1
  })

  const entry = registry.register(
    describe({ kind: "text", label: "Name" }),
  )

  entry.update(
    describe({ kind: "text", label: "Project name" }),
  )

  expect(
    getEntries(createAgentBridge(registry).snapshot()).map(
      ({ label, ref }) => ({ label, ref }),
    ),
  ).toEqual([{ label: "Project name", ref: "testc1" }])

  entry.release()

  unsubscribe()

  registry.register(
    describe({ kind: "text", label: "Other" }),
  )

  expect(changeCount).toBe(2)
})

test("a real DOM element satisfies AgentElement", () => {
  // Type-level: the engine must accept what a seam will pass it.
  const acceptsElement = (element: Element): AgentElement =>
    element

  expect(typeof acceptsElement).toBe("function")
})

test("a name that fits several entries answers with every ref it fits, as data", async () => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  for (const label of ["Tip", "Custom tip", "Total"]) {
    registry.register({
      component: "Field",
      kind: "text",
      label,
      ownership: "dom",
      read: () => "",
    })
  }

  const bridge = createAgentBridge(registry)

  const refs = bridge
    .snapshot()
    .flatMap((entry) =>
      "label" in entry && /tip/i.test(entry.label)
        ? [entry.ref]
        : [],
    )

  expect(refs).toHaveLength(2)

  const answer = await bridge.query({ within: "Tip" })

  expect(answer).toMatchObject({ refs })

  // One fit answers with the entry, and no name answers with no refs.
  expect(
    await bridge.query({ within: "Total" }),
  ).toHaveLength(1)

  expect(
    await bridge.query({ within: "Missing" }),
  ).not.toHaveProperty("refs")
})

test("query never matches a secret through a redacted label, place, row, or choice", async () => {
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
    { parent: place.node },
  )

  const row = registry.registerRow({
    rowKey: "one",
    rowLabel: "Row tok9ABCD1234",
  })

  registry.register(
    describe({ kind: "button", label: "Rename" }),
    { parent: row.node },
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

  expect(JSON.stringify(bridge.snapshot())).not.toContain(
    "tok9ABCD1234",
  )

  expect(
    await bridge.query({ text: "tok9ABCD1234" }),
  ).toEqual([])

  expect(
    await bridge.query({ place: "tok9ABCD1234" }),
  ).toEqual([])

  expect(
    await bridge.query({ within: "Revoke tok9ABCD1234" }),
  ).toEqual({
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

  const bridge = createAgentBridge(registry)

  const output = bridge.snapshot()

  expect(JSON.stringify(output)).not.toContain("482")

  expect(getEntries(output)).toMatchObject([
    { isNameWithheld: true, label: "", ref: "testc1" },
  ])

  expect(await bridge.query({ within: "PIN" })).toEqual({
    error: "Nothing on this page has that name.",
  })
})

test("callbacks that throw never leak their messages, and canRead that throws denies", async () => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  const leak = (text: string) => () => {
    throw new Error(`boom ${text}`)
  }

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

  expect(JSON.stringify([snapshot, queried])).not.toMatch(
    /boom|CHOICE1|DESCRIPTION1|ERROR1|VALUE1|ELEMENT1|POLICY1/,
  )

  expect(getEntries(snapshot)).toMatchObject([
    { hasReadFailure: true, label: "Region" },
  ])
})

test("an entry under a released or foreign parent handle is left out", () => {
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

test("every cc- autocomplete token makes a field secret, and shared hidden choice values are withheld", async () => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  for (const autocomplete of [
    "section-payment billing cc-name",
    "CC-GIVEN-NAME",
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

  const output = bridge.snapshot()

  expect(JSON.stringify(output)).not.toMatch(
    /Sam Rivera|staff|Team/i,
  )

  expect(
    getEntries(output).find(
      ({ label }) => label === "Audience",
    ),
  ).toMatchObject({
    choices: [{ label: "Everyone", value: "all" }],
    isValueWithheld: true,
  })
})

test("canRead sees the real place even when an unrelated secret shares its name", () => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  registry.register(
    describe({
      isSecret: true,
      kind: "text",
      label: "Recovery phrase",
      read: () => "Billing",
    }),
  )

  const billing = registry.registerPlace({
    label: "Billing",
  })

  registry.register(
    describe({
      kind: "text",
      label: "Card holder",
      read: () => "Sam Rivera",
    }),
    { parent: billing.node },
  )

  const snapshot = createAgentBridge(registry, {
    canRead: (entry) => entry.place !== "Billing",
  }).snapshot()

  expect(JSON.stringify(snapshot)).not.toContain(
    "Card holder",
  )
})

test("a secret never calls getError or getTransitions, and a secret status hides its state", () => {
  let errorCalls = 0

  let transitionCalls = 0

  const registry = createAgentRegistry({
    generation: "test",
  })

  registry.register(
    describe({
      getError: () => {
        errorCalls += 1

        return "Wrong PIN"
      },
      isSecret: true,
      kind: "text",
      label: "PIN",
      read: () => "4821",
    }),
  )

  registry.register(
    describe({
      getTransitions: () => {
        transitionCalls += 1

        return { DONE: [], OTP: ["DONE"] }
      },
      isMovable: true,
      isSecret: true,
      kind: "status",
      label: "Second factor",
      read: () => "OTP",
    }),
  )

  const entries = getEntries(
    createAgentBridge(registry).snapshot(),
  )

  expect(errorCalls).toBe(0)

  expect(transitionCalls).toBe(0)

  expect(entries[1]).not.toHaveProperty("next")

  expect(entries[1]).not.toHaveProperty("states")
})

test("a read outside its kind's wire shape is a read failure, and getElement and getChoices run once per read", () => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  let elementCalls = 0

  let choiceCalls = 0

  registry.register(
    describe({
      kind: "text",
      label: "Notes",
      read: () => ({ secretKey: 1 }),
    }),
  )

  registry.register(
    describe({
      getElement: () => {
        elementCalls += 1

        return createElement(
          elementCalls === 1 ? { type: "password" } : {},
        )
      },
      kind: "text",
      label: "Password",
      read: () => "hunter2-value",
    }),
  )

  registry.register(
    describe({
      getChoices: () => {
        choiceCalls += 1

        return [
          {
            isHidden: choiceCalls % 2 === 1,
            label: "Secret plan",
            value: "secret-plan",
          },
          { label: "Public plan", value: "public-plan" },
        ]
      },
      kind: "singlePicker",
      label: "Plan",
      read: () => "secret-plan",
    }),
  )

  const output = createAgentBridge(registry).snapshot()

  const entries = getEntries(output)

  expect(entries[0]).toMatchObject({ hasReadFailure: true })

  expect(entries[0]).not.toHaveProperty("value")

  expect(JSON.stringify(output)).not.toMatch(
    /secretKey|hunter2|secret-plan|Secret plan/,
  )

  expect(elementCalls).toBe(1)

  expect(choiceCalls).toBe(1)
})
