/**
 * The identity properties from the agent bridge design, phases 4–5:
 *
 * > A ref is never reused, and a stale ref never resolves. A label
 * > that fits two entries never resolves, even when one fits exactly.
 *
 * fast-check runs random registrations, releases, re-registrations
 * under the same name, and reloads (a new registry, as a new page
 * load makes), and checks every ref ever issued after every step. The
 * paired property builds random labels from a few shared words and
 * checks every name an agent could ask for against a reference
 * model of whole-word matching.
 *
 * The third identity property, "a composite is one entry", needs the
 * React seam; `compositeIdentity.browser.test.ts` checks it.
 */

import fc from "fast-check"
import { expect, test, vi } from "vitest"
import {
  createAgentBridge,
  UNKNOWN_NAME_ERROR,
  UNKNOWN_REF_ERROR,
} from "./createAgentBridge.ts"
import { createAgentRegistry } from "./createAgentRegistry.ts"
import type {
  AgentBridge,
  AgentEntryRegistration,
  AgentRegistry,
} from "./types.ts"

/** A few words, so labels share them: "Tip" and "Custom tip". */
const WORDS = ["Tip", "custom", "Save", "name", "Display"]

const labelArbitrary = fc
  .uniqueArray(fc.constantFrom(...WORDS), {
    maxLength: 3,
    minLength: 1,
  })
  .map((words) => words.join(" "))

const stepArbitrary = fc.oneof(
  fc.record({
    label: labelArbitrary,
    type: fc.constant("register" as const),
  }),
  fc.record({
    pick: fc.nat(),
    type: fc.constant("release" as const),
  }),
  // Releases one and registers a new entry with the same label.
  fc.record({
    pick: fc.nat(),
    type: fc.constant("replace" as const),
  }),
  fc.record({ type: fc.constant("reload" as const) }),
)

type Live = {
  label: string
  registration: AgentEntryRegistration
}

/** A page load: its registry, its bridge, and its live entries. */
type Load = {
  bridge: AgentBridge
  live: Live[]
  registry: AgentRegistry
}

const createLoad = (): Load => {
  // A fresh random generation, as each document load gets.
  const registry = createAgentRegistry()

  return {
    bridge: createAgentBridge(registry),
    live: [],
    registry,
  }
}

const register = (load: Load, label: string) => {
  load.live.push({
    label,
    registration: load.registry.register({
      component: "Button",
      kind: "button",
      label,
      ownership: "dom",
    }),
  })
}

// Each property takes about half a second alone, but CI runs this file
// beside the browser projects: the second property took 5.4 seconds there
// and failed Vitest's 5-second default twice. A minute keeps ten times
// that, the same allowance `agentBridge.properties.test.ts` gives.
vi.setConfig({ testTimeout: 60_000 })

test("a ref is never reused, and a stale ref never resolves", async () => {
  await fc.assert(
    fc.asyncProperty(
      fc.array(stepArbitrary, { maxLength: 30 }),
      async (steps) => {
        let load = createLoad()

        const issued = new Set<string>()

        const stale = new Set<string>()

        const issue = (label: string) => {
          register(load, label)

          const ref =
            load.live.at(-1)?.registration.ref ?? ""

          // Never reused: not in this load, not in an earlier one.
          expect(issued.has(ref)).toBe(false)

          issued.add(ref)
        }

        const release = (pick: number) => {
          const [one] = load.live.splice(
            pick % Math.max(1, load.live.length),
            1,
          )

          if (!one) {
            return undefined
          }

          one.registration.release()

          stale.add(one.registration.ref)

          return one.label
        }

        for (const step of steps) {
          if (step.type === "register") {
            issue(step.label)
          } else if (step.type === "release") {
            release(step.pick)
          } else if (step.type === "replace") {
            const label = release(step.pick)

            if (label !== undefined) {
              issue(label)
            }
          } else {
            // Every ref of the old load is stale after the reload.
            for (const one of load.live) {
              stale.add(one.registration.ref)
            }

            load = createLoad()
          }

          const snapshot = load.bridge.snapshot()

          const shown = new Set(
            snapshot.map((entry) => entry.ref),
          )

          for (const ref of stale) {
            expect(shown.has(ref)).toBe(false)

            expect(
              await load.bridge.query({ within: ref }),
            ).toEqual({ error: UNKNOWN_REF_ERROR })
          }

          for (const one of load.live) {
            expect(shown.has(one.registration.ref)).toBe(
              true,
            )
          }
        }
      },
    ),
    { numRuns: 150 },
  )
})

/** The reference model: every word of the name is a whole word of the label. */
const toWords = (text: string) =>
  text.toLowerCase().match(/[a-z0-9]+/g) ?? []

const getIsFit = (label: string, name: string) => {
  const words = new Set(toWords(label))

  const wanted = toWords(name)

  return (
    wanted.length > 0 &&
    wanted.every((word) => words.has(word))
  )
}

test("a name that fits two entries never resolves, even when one fits exactly", async () => {
  await fc.assert(
    fc.asyncProperty(
      fc.array(labelArbitrary, {
        maxLength: 6,
        minLength: 1,
      }),
      fc.array(
        fc.tuple(
          labelArbitrary,
          fc.constantFrom("asIs", "upper", "lower"),
        ),
        { maxLength: 6, minLength: 1 },
      ),
      async (labels, names) => {
        const load = createLoad()

        for (const label of labels) {
          register(load, label)
        }

        // The labels themselves, so exact fits are always asked about.
        const asked = [
          ...labels,
          ...names.map(([name, casing]) =>
            casing === "upper"
              ? name.toUpperCase()
              : casing === "lower"
                ? name.toLowerCase()
                : name,
          ),
        ]

        for (const name of asked) {
          const fits = load.live.filter((one) =>
            getIsFit(one.label, name),
          )

          const result = await load.bridge.query({
            within: name,
          })

          if (fits.length === 1) {
            expect(result).toMatchObject([
              { ref: fits[0]?.registration.ref },
            ])
          } else if (fits.length === 0) {
            expect(result).toEqual({
              error: UNKNOWN_NAME_ERROR,
            })
          } else {
            // Ambiguous, and the answer names every fit by ref.
            expect(result).toHaveProperty("error")

            const { error } = result as { error: string }

            expect(error).toContain(
              `That name fits ${fits.length} entries`,
            )

            for (const one of fits) {
              expect(error).toContain(one.registration.ref)
            }
          }
        }
      },
    ),
    { numRuns: 300 },
  )
})
