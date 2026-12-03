/**
 * One deterministic regression test for each finding of the second
 * independent review of the engine (PR #462, head 67d9bbd). Each test
 * failed against that head.
 */

import { expect, test } from "vitest"

import {
  createAgentBridge,
  UNKNOWN_REF_ERROR,
} from "./createAgentBridge.ts"
import { createAgentRegistry } from "./createAgentRegistry.ts"
import { REDACTED } from "./projection.ts"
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

// Finding 1: a scrubbed place turned a `canRead` denial into an allow.

test("canRead sees the real place, so an unrelated secret cannot turn a denial into an allow", async () => {
  const buildPage = (unrelatedSecret: string) => {
    const registry = createAgentRegistry({
      generation: "test",
    })

    registry.register(
      describe({
        isSecret: true,
        kind: "text",
        label: "Recovery phrase",
        read: () => unrelatedSecret,
      }),
    )

    const billing = registry.registerPlace({
      label: "Billing",
    })

    const restricted = registry.register(
      describe({
        kind: "text",
        label: "Card holder",
        read: () => "Sam Rivera",
      }),
      { parent: billing.node },
    )

    // The README's policy.
    const bridge = createAgentBridge(registry, {
      canRead: (entry) => entry.place !== "Billing",
    })

    return { bridge, restricted }
  }

  const colliding = buildPage("Billing")

  const unrelated = buildPage("Lantern")

  const collidingSnapshot = colliding.bridge.snapshot()

  expect(collidingSnapshot).toEqual(
    unrelated.bridge.snapshot(),
  )

  expect(JSON.stringify(collidingSnapshot)).not.toContain(
    "Card holder",
  )

  for (const page of [colliding, unrelated]) {
    expect(
      await page.bridge.query({
        within: page.restricted.ref,
      }),
    ).toEqual({ error: UNKNOWN_REF_ERROR })
  }
})

// Finding 2: a secret status disclosed its state through `states` and `next`.

test("a secret status answers the same whatever state it is in, and its transitions are never read", () => {
  let transitionReads = 0

  const snapshotWith = (state: string) => {
    const registry = createAgentRegistry({
      generation: "test",
    })

    registry.register(
      describe({
        getTransitions: () => {
          transitionReads += 1

          return {
            DONE: [],
            OTP: ["PIN", "DONE"],
            PIN: ["OTP"],
          }
        },
        isMovable: true,
        isSecret: true,
        kind: "status",
        label: "Second factor",
        read: () => state,
      }),
    )

    return createAgentBridge(registry).snapshot()
  }

  const pin = snapshotWith("PIN")

  expect(pin).toEqual(snapshotWith("OTP"))

  expect(getEntries(pin)[0]).not.toHaveProperty("next")

  expect(getEntries(pin)[0]).not.toHaveProperty("states")

  // Not read and discarded: never read at all.
  expect(transitionReads).toBe(0)
})

// Finding 3: the final scrub rewrote the engine's own strings.

test("a secret that spells an engine string leaves the engine's strings alone", async () => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  for (const [label, value] of [
    ["Note one", "page"],
    ["Note two", "setValue"],
    ["Note three", "redacted"],
  ] as const) {
    registry.register(
      describe({
        isSecret: true,
        kind: "text",
        label,
        read: () => value,
      }),
    )
  }

  registry.register(
    describe({
      kind: "text",
      label: "Title",
      read: () => "",
    }),
  )

  const bridge = createAgentBridge(registry)

  const entries = getEntries(bridge.snapshot())

  expect(
    entries.find(({ label }) => label === "Title")?.actions,
  ).toEqual(["setValue", "clear"])

  expect(
    entries.find(({ label }) => label === "Note three")
      ?.value,
  ).toBe(REDACTED)

  expect(
    await bridge.query({ within: "testc999" }),
  ).toEqual({ error: UNKNOWN_REF_ERROR })
})

test("the scrubber never rewrites the marker it has just written", () => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  registry.register(
    describe({
      isSecret: true,
      kind: "text",
      label: "Key",
      read: () => "alpha-key-9",
    }),
  )

  registry.register(
    describe({
      isSecret: true,
      kind: "text",
      label: "Word",
      read: () => "redacted",
    }),
  )

  // An app bug the scrubber backstops: a public label quotes a secret.
  registry.register(
    describe({
      kind: "button",
      label: "Revoke alpha-key-9",
    }),
  )

  expect(
    getEntries(createAgentBridge(registry).snapshot()).find(
      ({ kind }) => kind === "button",
    )?.label,
  ).toBe(`Revoke ${REDACTED}`)
})

// Finding 4: a selected hidden choice with a blank value was emitted.

test.each(["", " "])(
  "a selected hidden choice whose value is %j is withheld",
  (blank) => {
    const registry = createAgentRegistry({
      generation: "test",
    })

    registry.register(
      describe({
        getChoices: () => [
          {
            isHidden: true,
            label: "Internal",
            value: blank,
          },
          { label: "Public", value: "public" },
        ],
        kind: "singlePicker",
        label: "Audience",
        read: () => blank,
      }),
    )

    const [entry] = getEntries(
      createAgentBridge(registry).snapshot(),
    )

    expect(entry).not.toHaveProperty("value")

    expect(entry).toMatchObject({ isValueWithheld: true })
  },
)

// Finding 5: two read paths broke the callback contract.

test("a secret without getHasError never has getError called", () => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  let calls = 0

  registry.register(
    describe({
      getError: () => {
        calls += 1

        return "Wrong PIN"
      },
      isSecret: true,
      kind: "text",
      label: "PIN",
      read: () => "4821",
    }),
  )

  const [entry] = getEntries(
    createAgentBridge(registry).snapshot(),
  )

  expect(calls).toBe(0)

  expect(entry).not.toHaveProperty("hasError")
})

test("a range whose getter throws is a read failure, and snapshot and query still answer", async () => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  registry.register(
    describe({
      getRange: () => ({
        get min(): number {
          throw new Error("boom range-secret")
        },
        max: 10,
      }),
      kind: "number",
      label: "Volume",
      read: () => 4,
    }),
  )

  const bridge = createAgentBridge(registry)

  const snapshot = bridge.snapshot()

  expect(getEntries(snapshot)[0]).toMatchObject({
    hasReadFailure: true,
    label: "Volume",
  })

  const result = await bridge.query({ text: "Volume" })

  expect(JSON.stringify([snapshot, result])).not.toMatch(
    /boom|range-secret/,
  )
})
