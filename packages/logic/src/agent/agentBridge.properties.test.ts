/**
 * The phase 2 properties from the agent bridge design:
 *
 * > No output holds a secret value, a secret field's free text, a
 * > hidden choice, or text from a hidden region. A read-denied entry
 * > is never named.
 *
 * fast-check builds a random page — places inside places, rows, and
 * entries of several kinds, each hidden, secret, or read-denied by
 * every route the engine knows — then runs a random sequence of
 * snapshots, queries, secret changes, and releases against it, and
 * checks **every** output after **every** step.
 *
 * Each piece of text that must never leave the page is a unique token
 * (`zz…zz`), so a leak is a substring search, and the shrunk
 * counterexample names the route.
 */

import fc from "fast-check"
import { expect, test } from "vitest"

import { createAgentBridge } from "./createAgentBridge.ts"
import { createAgentRegistry } from "./createAgentRegistry.ts"
import type {
  AgentChoice,
  AgentElement,
  AgentEntryRegistration,
  AgentKind,
  AgentQuery,
  AgentQueryResult,
  AgentRegistration,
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

/** How a node is hidden: not at all, by an `AgentRegion`'s marks, or by `data-agent-hidden` on an ancestor element. */
const hideArbitrary = fc.constantFrom(
  "none",
  "none",
  "marks",
  "element",
)

const placeArbitrary = fc.record({
  hide: hideArbitrary,
  isShown: fc.boolean(),
  parent: fc.option(fc.nat(), { nil: null }),
  secret: fc.constantFrom(
    "none",
    "none",
    "marks",
    "element",
  ),
})

const rowArbitrary = fc.record({
  hide: hideArbitrary,
  place: fc.option(fc.nat(), { nil: null }),
})

const entryArbitrary = fc.record({
  choices: fc.array(fc.boolean(), { maxLength: 14 }),
  echo: fc.option(fc.nat(), { nil: null }),
  hasDescription: fc.boolean(),
  hasError: fc.boolean(),
  hide: hideArbitrary,
  isDenied: fc.boolean(),
  isShortSecret: fc.boolean(),
  kind: fc.constantFrom<AgentKind>(
    "button",
    "checkbox",
    "multiplePicker",
    "singlePicker",
    "text",
  ),
  parent: fc.oneof(
    fc.constant({ type: "none" as const }),
    fc.record({
      index: fc.nat(),
      type: fc.constant("place" as const),
    }),
    fc.record({
      index: fc.nat(),
      type: fc.constant("row" as const),
    }),
  ),
  pick: fc.nat(),
  secret: fc.constantFrom(
    "none",
    "none",
    "none",
    "autocomplete",
    "element",
    "marks",
    "password",
    "prop",
  ),
})

const pageArbitrary = fc.record({
  entries: fc.array(entryArbitrary, {
    maxLength: 12,
    minLength: 1,
  }),
  places: fc.array(placeArbitrary, { maxLength: 4 }),
  rows: fc.array(rowArbitrary, { maxLength: 3 }),
})

type PageSpec =
  typeof pageArbitrary extends fc.Arbitrary<infer Value>
    ? Value
    : never

/** Three letters no fixed engine string contains, so a leak is findable. */
const SHORT_SECRETS = ["qxj", "vqz", "jqx", "zqv", "xjq"]

type SecretSlot = {
  isLong: boolean
  isRegistered: boolean
  /** Values a snapshot has read: the scrubber's history. */
  seen: Set<string>
  value: string
}

/**
 * Builds the page and the model of what must never be emitted. The
 * model computes effective hidden and secret status from the spec,
 * independently of the engine.
 */
const buildPage = (spec: PageSpec) => {
  const registry = createAgentRegistry({
    generation: "gen0",
  })

  let tokenCount = 0

  const forbidden = new Set<string>()

  const token = (prefix: string, isForbidden: boolean) => {
    tokenCount += 1

    const text = `zz${prefix}${tokenCount}zz`

    if (isForbidden) {
      forbidden.add(text)
    }

    return text
  }

  const wrapperFor = (
    hide: string,
    secret: string,
    parent: AgentElement | null,
  ) =>
    createElement(
      {
        ...(hide === "element"
          ? { "data-agent-hidden": "" }
          : {}),
        ...(secret === "element"
          ? { "data-agent-secret": "" }
          : {}),
      },
      parent,
    )

  const places: {
    isHidden: boolean
    isSecret: boolean
    registration: AgentRegistration
  }[] = []

  spec.places.forEach((place, index) => {
    const parent =
      index === 0 || place.parent === null
        ? null
        : places[place.parent % index]

    const isHidden =
      place.hide !== "none" || (parent?.isHidden ?? false)

    const isSecret =
      place.secret !== "none" || (parent?.isSecret ?? false)

    const element = wrapperFor(
      place.hide,
      place.secret,
      null,
    )

    places.push({
      isHidden,
      isSecret,
      registration: registry.registerPlace(
        {
          getElement: () => element,
          getIsShown: () => place.isShown,
          label: isHidden
            ? token("hidplace", true)
            : `Place ${index}`,
        },
        {
          marks: {
            isHidden: place.hide === "marks",
            isSecret: place.secret === "marks",
          },
          parent: parent?.registration.node ?? null,
        },
      ),
    })
  })

  const rows: {
    isHidden: boolean
    isSecret: boolean
    registration: AgentRegistration
  }[] = []

  spec.rows.forEach((row, index) => {
    const place =
      row.place === null || places.length === 0
        ? null
        : places[row.place % places.length]

    const isHidden =
      row.hide !== "none" || (place?.isHidden ?? false)

    const element = wrapperFor(row.hide, "none", null)

    rows.push({
      isHidden,
      isSecret: place?.isSecret ?? false,
      registration: registry.registerRow(
        {
          getElement: () => element,
          rowKey: `row-${index}`,
          rowLabel: isHidden
            ? token("hidrow", true)
            : `Row ${index}`,
        },
        {
          marks: { isHidden: row.hide === "marks" },
          parent: place?.registration.node ?? null,
        },
      ),
    })
  })

  const slots: SecretSlot[] = []

  const echoes: { slot: number | null }[] = []

  const registrations: {
    isRemovable: boolean
    registration: AgentEntryRegistration
    slot: number | null
  }[] = []

  const forbiddenRefs = new Set<string>()

  spec.entries.forEach((entry, index) => {
    const parent =
      entry.parent.type === "place" && places.length > 0
        ? places[entry.parent.index % places.length]
        : entry.parent.type === "row" && rows.length > 0
          ? rows[entry.parent.index % rows.length]
          : null

    const isHidden =
      entry.hide !== "none" || (parent?.isHidden ?? false)

    const isSecret =
      entry.secret !== "none" || (parent?.isSecret ?? false)

    // Everything about a hidden or read-denied entry is forbidden;
    // a secret entry keeps only its label.
    const isGone = isHidden || entry.isDenied

    const isPrivate = isGone || isSecret

    const hasChoices =
      entry.kind === "singlePicker" ||
      entry.kind === "multiplePicker"

    const choices: AgentChoice[] = hasChoices
      ? entry.choices.map((isHiddenChoice) => {
          const isForbidden = isPrivate || isHiddenChoice

          return {
            ...(isHiddenChoice ? { isHidden: true } : {}),
            label: `Choice ${token("choice", isForbidden)}`,
            value: token("value", isForbidden),
          }
        })
      : []

    const slot = (() => {
      if (!isSecret || entry.kind !== "text") {
        return null
      }

      const isLong = !entry.isShortSecret

      const value = isLong
        ? token("secret", true)
        : (SHORT_SECRETS[index % SHORT_SECRETS.length] ??
          "qxj")

      forbidden.add(value)

      slots.push({
        isLong,
        isRegistered: true,
        seen: new Set(),
        value,
      })

      return slots.length - 1
    })()

    const textValue =
      entry.kind === "text"
        ? slot === null
          ? token("text", isGone)
          : null
        : null

    const pickedChoice =
      choices.length > 0
        ? choices[entry.pick % choices.length]
        : undefined

    const read = (): unknown => {
      switch (entry.kind) {
        case "checkbox":
          return entry.pick % 2 === 0
        case "multiplePicker":
          return pickedChoice ? [pickedChoice.value] : []
        case "singlePicker":
          return pickedChoice?.value ?? null
        case "text":
          return slot === null
            ? textValue
            : (slots[slot]?.value ?? "")
        default:
          return undefined
      }
    }

    const freeText = (prefix: string) => {
      const ownSecret =
        slot === null ? "" : ` ${slots[slot]?.value ?? ""}`

      return `Note${ownSecret} ${token(prefix, isPrivate)}`
    }

    const error = entry.hasError
      ? freeText("error")
      : undefined

    const description = entry.hasDescription
      ? freeText("description")
      : undefined

    const echoIndex = echoes.length

    echoes.push({ slot: null })

    const label = entry.isDenied
      ? `Field zzdenied ${token("label", true)}`
      : isHidden
        ? `Field ${token("label", true)}`
        : `Field ${index}`

    const element = createElement(
      {
        ...(entry.secret === "password"
          ? { type: "password" }
          : {}),
        ...(entry.secret === "autocomplete"
          ? { autocomplete: "cc-number" }
          : {}),
      },
      wrapperFor(entry.hide, entry.secret, null),
    )

    const registration = registry.register(
      {
        component: "Fake",
        getChoices: hasChoices ? () => choices : undefined,
        getDescription: () => description,
        getElement: () => element,
        // An app bug the scrubber backstops: a public entry's error
        // quotes another field's long secret, current and earlier.
        getError: () => {
          const echoed = echoes[echoIndex]?.slot

          const source =
            echoed === null || echoed === undefined
              ? undefined
              : slots[echoed]

          return source?.isRegistered
            ? `Rejected ${[...source.seen, source.value].join(" ")}`
            : error
        },
        isSecret: entry.secret === "prop",
        kind: entry.kind,
        label,
        ownership: "component",
        read,
      },
      {
        marks: {
          isHidden: entry.hide === "marks",
          isSecret: entry.secret === "marks",
        },
        parent: parent?.registration.node ?? null,
      },
    )

    if (isGone) {
      forbiddenRefs.add(registration.ref)
    }

    registrations.push({
      isRemovable: true,
      registration,
      slot,
    })
  })

  // Wire echoes now that every slot exists: only a public entry with
  // no other error echoes, and only a long secret, which the
  // scrubber can find.
  spec.entries.forEach((entry, index) => {
    const longSlots = slots.flatMap((slot, slotIndex) =>
      slot.isLong ? [slotIndex] : [],
    )

    const echo = echoes[index]

    if (
      echo &&
      entry.echo !== null &&
      !entry.hasError &&
      longSlots.length > 0
    ) {
      echo.slot =
        longSlots[entry.echo % longSlots.length] ?? null
    }
  })

  return {
    forbidden,
    forbiddenRefs,
    registrations,
    registry,
    slots,
    token,
  }
}

const commandArbitrary = fc.oneof(
  fc.constant({ type: "snapshot" as const }),
  fc.record({
    from: fc.option(fc.nat({ max: 20 }), {
      nil: undefined,
    }),
    kind: fc.option(
      fc.constantFrom<AgentKind>(
        "multiplePicker",
        "singlePicker",
        "text",
      ),
      { nil: undefined },
    ),
    place: fc.option(fc.constantFrom("place", "place 0"), {
      nil: undefined,
    }),
    text: fc.option(fc.nat(), { nil: undefined }),
    type: fc.constant("query" as const),
    within: fc.option(fc.nat(), { nil: undefined }),
  }),
  fc.record({
    index: fc.nat(),
    type: fc.constant("replaceSecret" as const),
  }),
  fc.record({
    index: fc.nat(),
    type: fc.constant("clearSecret" as const),
  }),
  fc.record({
    index: fc.nat(),
    type: fc.constant("release" as const),
  }),
)

/** Text an agent might send: public words, and every forbidden token. */
const getVocabulary = (
  page: ReturnType<typeof buildPage>,
) => [
  "field",
  "choice",
  "note",
  "rejected",
  "Field 0",
  "Place 0 > Field 1",
  "gen0c1",
  "gen0c2",
  "gen0c99",
  ...page.registrations.map(
    ({ registration }) => registration.ref,
  ),
  ...page.forbidden,
]

const getRefPattern = (ref: string) =>
  new RegExp(`(?<![a-z0-9])${ref}(?![0-9])`)

/**
 * The check. An error may quote the agent's own `within` back to it;
 * that is the agent's text, not the page's, so it is removed first.
 */
const expectNothingForbidden = (
  output: readonly unknown[] | AgentQueryResult,
  page: ReturnType<typeof buildPage>,
  within: string | undefined,
) => {
  const serialized =
    "error" in output
      ? within === undefined
        ? output.error
        : output.error.split(within.trim()).join("")
      : JSON.stringify(output)

  for (const value of page.forbidden) {
    expect(serialized, `leaked ${value}`).not.toContain(
      value,
    )
  }

  for (const ref of page.forbiddenRefs) {
    expect(serialized, `named ${ref}`).not.toMatch(
      getRefPattern(ref),
    )
  }

  expect(serialized).not.toContain("zzdenied")
}

test("no output holds a secret value, a secret's free text, a hidden choice, hidden text, or a read-denied entry", async () => {
  await fc.assert(
    fc.asyncProperty(
      pageArbitrary,
      fc.array(commandArbitrary, {
        maxLength: 12,
        minLength: 1,
      }),
      async (spec, commands) => {
        const page = buildPage(spec)

        const bridge = createAgentBridge(page.registry, {
          canRead: (entry) =>
            !entry.label.includes("zzdenied"),
        })

        for (const command of commands) {
          if (command.type === "snapshot") {
            for (const slot of page.slots) {
              if (slot.isRegistered && slot.value !== "") {
                slot.seen.add(slot.value)
              }
            }

            expectNothingForbidden(
              bridge.snapshot(),
              page,
              undefined,
            )
          }

          if (command.type === "query") {
            const vocabulary = getVocabulary(page)

            const pickWord = (index: number | undefined) =>
              index === undefined
                ? undefined
                : vocabulary[index % vocabulary.length]

            const request: AgentQuery = {
              ...(command.from === undefined
                ? {}
                : { from: command.from }),
              ...(command.kind === undefined
                ? {}
                : { kind: command.kind }),
              ...(command.place === undefined
                ? {}
                : { place: command.place }),
              ...(command.text === undefined
                ? {}
                : { text: pickWord(command.text) }),
              ...(command.within === undefined
                ? {}
                : { within: pickWord(command.within) }),
            }

            expectNothingForbidden(
              await bridge.query(request),
              page,
              request.within,
            )
          }

          const slotted = page.registrations.filter(
            (one) => one.slot !== null,
          )

          const target =
            slotted.length > 0 && "index" in command
              ? slotted[command.index % slotted.length]
              : undefined

          const slot =
            target?.slot === null ||
            target?.slot === undefined
              ? undefined
              : page.slots[target.slot]

          if (command.type === "replaceSecret" && slot) {
            // A replaced long secret stays forbidden forever.
            slot.value = slot.isLong
              ? page.token("secret", true)
              : slot.value
          }

          if (command.type === "clearSecret" && slot) {
            slot.value = ""
          }

          if (command.type === "release") {
            const removable = page.registrations.filter(
              (one) => one.isRemovable,
            )

            const released =
              removable[
                command.index % (removable.length || 1)
              ]

            if (released) {
              released.registration.release()

              released.isRemovable = false

              const releasedSlot =
                released.slot === null
                  ? undefined
                  : page.slots[released.slot]

              if (releasedSlot) {
                releasedSlot.isRegistered = false
              }
            }
          }
        }
      },
    ),
    { numRuns: 300 },
  )
})

test("a hidden or read-denied name reads exactly like a name that is not on the page", async () => {
  await fc.assert(
    fc.asyncProperty(pageArbitrary, async (spec) => {
      const page = buildPage(spec)

      const bridge = createAgentBridge(page.registry, {
        canRead: (entry) =>
          !entry.label.includes("zzdenied"),
      })

      for (const value of page.forbidden) {
        if (!value.startsWith("zzlabel")) {
          continue
        }

        expect(
          await bridge.query({ within: value }),
        ).toEqual({
          error: `Nothing on this page is named "${value}".`,
        })
      }

      for (const ref of page.forbiddenRefs) {
        expect(await bridge.query({ within: ref })).toEqual(
          {
            error: `${ref} is gone. Read the page again.`,
          },
        )
      }
    }),
    { numRuns: 200 },
  )
})
