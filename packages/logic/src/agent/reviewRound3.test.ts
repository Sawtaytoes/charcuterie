/**
 * One deterministic regression test for each finding of the third
 * independent review of the engine (PR #462, head bf74e7b). Each test
 * failed against that head.
 *
 * The pattern behind findings 1 to 3: page text that is safe piece by
 * piece, combined into a string that is not. The engine now checks
 * each string it builds from page text, whole, and withholds it when
 * the check hits. It never rewrites it.
 */

import { expect, test } from "vitest"

import { createAgentBridge } from "./createAgentBridge.ts"
import { createAgentRegistry } from "./createAgentRegistry.ts"
import type {
  AgentEntryDescriptor,
  AgentOutputEntry,
  AgentRegistry,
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

const addSecret = (
  registry: AgentRegistry,
  value: string,
) =>
  registry.register(
    describe({
      isSecret: true,
      kind: "text",
      label: "Recovery phrase",
      read: () => value,
    }),
  )

// Finding 1: composed output rebuilt a secret.

test("a place composed from two names never spells a secret, in a snapshot, a query, or a diagnostic", async () => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  addSecret(registry, "Billing > Settings")

  const billing = registry.registerPlace({
    getIsShown: () => false,
    label: "Billing",
  })

  const settings = registry.registerPlace(
    { label: "Settings" },
    { parent: billing.node },
  )

  for (const component of ["First", "Second"]) {
    registry.register(
      describe({
        component,
        kind: "button",
        label: "Save",
      }),
      { parent: settings.node },
    )
  }

  const bridge = createAgentBridge(registry)

  const outputs = [
    bridge.snapshot(),
    await bridge.query({ place: "Billing > Settings" }),
    await bridge.query({ text: "Save" }),
    await bridge.query({ within: "Save" }),
  ]

  expect(JSON.stringify(outputs)).not.toContain(
    "Billing > Settings",
  )

  // The entries stay: only the place that spells the secret is withheld.
  expect(
    getEntries(bridge.snapshot()).filter(
      ({ label }) => label === "Save",
    ),
  ).toMatchObject([
    { isPlaceWithheld: true },
    { isPlaceWithheld: true },
  ])
})

test("an ambiguity message never spells a secret from a label and a place", async () => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  addSecret(registry, "Save (Settings)")

  const settings = registry.registerPlace({
    label: "Settings",
  })

  registry.register(
    describe({ kind: "button", label: "Save" }),
    { parent: settings.node },
  )

  registry.register(
    describe({ kind: "button", label: "Save" }),
  )

  const result = await createAgentBridge(registry).query({
    within: "Save",
  })

  expect(result).toHaveProperty("error")

  expect(JSON.stringify(result)).not.toContain(
    "Save (Settings)",
  )
})

// Found by CI after round 3: the guard read the ambiguity message's
// refs, which are engine text, so a secret that spelled a ref changed
// the answer, and the answer told an agent so.
test("a secret that spells a ref leaves an ambiguity message as it was", async () => {
  const askWithSecret = async (secret: string) => {
    const registry = createAgentRegistry({
      generation: "test",
    })

    addSecret(registry, secret)

    registry.register(
      describe({ kind: "button", label: "Save" }),
    )

    registry.register(
      describe({ kind: "button", label: "Save" }),
    )

    return createAgentBridge(registry).query({
      within: "Save",
    })
  }

  const spellsRef = await askWithSecret("testc2")

  expect(spellsRef).toEqual({
    error:
      "That name fits 2 entries: testc2 Save; testc3 Save. Use a ref.",

    refs: ["testc2", "testc3"],
  })

  expect(spellsRef).toEqual(
    await askWithSecret("unrelated phrase"),
  )
})

// Finding 2: an object-valued read emitted its property names.

test("a read that is not its kind's wire shape is a read failure, and its keys never leave the page", async () => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  addSecret(registry, "alpha-secret-key")

  registry.register(
    describe({
      kind: "text",
      label: "Notes",
      read: () => ({ "alpha-secret-key": 1 }),
    }),
  )

  const bridge = createAgentBridge(registry)

  const notes = getEntries(bridge.snapshot()).find(
    ({ label }) => label === "Notes",
  )

  expect(notes).toMatchObject({ hasReadFailure: true })

  expect(notes).not.toHaveProperty("value")

  expect(
    JSON.stringify([
      bridge.snapshot(),
      await bridge.query({ text: "Notes" }),
    ]),
  ).not.toContain("alpha-secret-key")
})

// Finding 3: a computed name kept a short secret or a hidden label.

test("a computed name that holds a short secret, of any characters, is withheld", () => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  addSecret(registry, "!!!")

  registry.register(
    describe({
      getLabel: () => "Confirm !!!",
      kind: "button",
    }),
  )

  const button = getEntries(
    createAgentBridge(registry).snapshot(),
  ).find(({ kind }) => kind === "button")

  expect(button).toMatchObject({
    isNameWithheld: true,
    label: "",
  })
})

test("a computed name that quotes a hidden entry's label is withheld", () => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  registry.register(
    describe({ kind: "button", label: "Internal draft" }),
    { marks: { isHidden: true } },
  )

  registry.register(
    describe({
      getLabel: () => "Open Internal draft",
      kind: "button",
    }),
  )

  expect(
    getEntries(createAgentBridge(registry).snapshot()),
  ).toMatchObject([{ isNameWithheld: true, label: "" }])
})

// Finding 4: the choice callback ran twice in one read.

test("getChoices runs once per read, so a list that changes between calls cannot leak a hidden choice", () => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  let calls = 0

  registry.register(
    describe({
      getChoices: () => {
        calls += 1

        return [
          {
            isHidden: calls % 2 === 1,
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

  expect(calls).toBe(1)

  expect(JSON.stringify(output)).not.toMatch(
    /secret-plan|Secret plan/,
  )
})

test("a choice list that throws on its one call is a read failure", () => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  let calls = 0

  registry.register(
    describe({
      getChoices: () => {
        calls += 1

        if (calls === 1) {
          throw new Error("boom")
        }

        return [
          { label: "Public plan", value: "public-plan" },
        ]
      },
      kind: "singlePicker",
      label: "Plan",
      read: () => "public-plan",
    }),
  )

  const [entry] = getEntries(
    createAgentBridge(registry).snapshot(),
  )

  expect(entry).toMatchObject({
    hasReadFailure: true,
    isValueWithheld: true,
  })
})

// Finding 5: copying a status value made projection throw.

test("a status read that is not a string is a read failure, and snapshot still answers", () => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  registry.register(
    describe({
      getTransitions: () => ({
        idle: ["saving"],
        saving: [],
      }),
      kind: "status",
      label: "Save state",
      read: () => ({ toString: () => "idle" }),
    }),
  )

  const [entry] = getEntries(
    createAgentBridge(registry).snapshot(),
  )

  expect(entry).toMatchObject({
    hasReadFailure: true,
    label: "Save state",
  })

  expect(entry).not.toHaveProperty("value")
})
