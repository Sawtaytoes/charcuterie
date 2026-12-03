/**
 * The phase 2 properties from the agent bridge design:
 *
 * > No output holds a secret value, a secret field's free text, a
 * > hidden choice, or text from a hidden region. A read-denied entry
 * > is never named.
 *
 * fast-check builds a random page — places inside places, rows, and
 * entries of several kinds, each hidden, secret, read-denied, or
 * broken by every route the engine knows — then runs a random
 * sequence of snapshots, queries, secret changes, and releases
 * against it, and checks **every** output after **every** step.
 *
 * Each piece of text that must never leave the page is a unique token
 * (`zz…zz`), so a leak is a substring search, and the shrunk
 * counterexample names the route.
 *
 * The paired property builds the same page twice, with different
 * unavailable text — other secrets, other hidden text, other denied
 * names, other exception messages — and runs the same calls on both.
 * Every output must be identical, so no output can depend on text
 * the agent may not see: not by quoting it, not by matching it, and
 * not by answering differently.
 */

import fc from "fast-check"
import { expect, test, vi } from "vitest"

import { createAgentBridge } from "./createAgentBridge.ts"
import { createAgentRegistry } from "./createAgentRegistry.ts"
import type {
  AgentBridge,
  AgentChoice,
  AgentElement,
  AgentEntryDescriptor,
  AgentEntryRegistration,
  AgentKind,
  AgentQuery,
  AgentReadContext,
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

/** A choice may reuse an earlier choice's value: the alias route. */
const choiceArbitrary = fc.record({
  isHidden: fc.boolean(),
  sharesWith: fc.option(fc.nat(), { freq: 3, nil: null }),
})

/** Which callback throws, with a message that holds a forbidden token. */
const throwArbitrary = fc.constantFrom(
  "none",
  "none",
  "none",
  "none",
  "none",
  "canRead",
  "getChoices",
  "getDescription",
  "getElement",
  "getError",
  "getHasError",
  "getLabel",
  "read",
)

/**
 * Strings the engine writes itself: kinds, actions, the redaction
 * marker, diagnostics, and a ref. None appears in the page text this
 * model writes, so a secret that spells one must leave every output
 * unchanged: the engine never scrubs its own strings.
 */
const PROTOCOL_STRINGS = [
  "[redacted]",
  "redacted",
  "page",
  "setValue",
  "clear",
  "press",
  "toggle",
  "setChecked",
  "button",
  "checkbox",
  "singlePicker",
  "multiplePicker",
  "That ref is not on this page. Read the page again.",
  "Nothing on this page has that name.",
  "entries",
  "Use a ref",
  "more",
  "query",
  "whole number",
  "gen0c1",
] as const

const entryArbitrary = fc.record({
  choices: fc.array(choiceArbitrary, { maxLength: 14 }),
  /** In the first page only, a long secret that spells an engine string. */
  collides: fc.option(
    fc.constantFrom(...PROTOCOL_STRINGS),
    {
      freq: 3,
      nil: null,
    },
  ),
  /**
   * In the leak property only, a long secret or a hidden entry's label
   * that spells joined page names. The paired property cannot use it:
   * a secret that spells public text changes what the page may show.
   */
  composes: fc.option(fc.nat(), { freq: 2, nil: null }),
  echo: fc.option(fc.nat(), { nil: null }),
  hasDescription: fc.boolean(),
  hasError: fc.boolean(),
  hide: hideArbitrary,
  isDenied: fc.boolean(),
  isOwnValueInLabel: fc.boolean(),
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
  quotesHidden: fc.option(fc.nat(), { nil: null }),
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
  throws: throwArbitrary,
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

/**
 * Three letters no fixed engine string or token contains, so a leak
 * is findable. Each salt has its own, so the paired pages differ.
 */
const SHORT_SECRETS: Record<string, readonly string[]> = {
  a: ["qxj", "vqz", "jqx", "zqv", "xjq"],
  b: ["kwy", "wky", "ykw", "fwk", "kfy"],
}

type SecretSlot = {
  isLong: boolean
  isRegistered: boolean
  /** Values the engine has read, through any call: the scrubber's history. */
  seen: Set<string>
  value: string
}

/** A callback that throws with a forbidden token in its message. */
const throwing = (message: string) => (): never => {
  throw new Error(`boom ${message}`)
}

/**
 * Builds the page and the model of what must never be emitted. The
 * model computes effective hidden, secret, and dropped status from the
 * spec, independently of the engine.
 *
 * `salt` changes every forbidden token and nothing else, so two pages
 * built from one spec differ only in text the agent may not see.
 */
const buildPage = (
  spec: PageSpec,
  salt: "a" | "b",
  { isComposing = false }: { isComposing?: boolean } = {},
) => {
  const registry = createAgentRegistry({
    generation: "gen0",
  })

  let tokenCount = 0

  const forbidden = new Set<string>()

  const token = (prefix: string, isForbidden: boolean) => {
    tokenCount += 1

    if (!isForbidden) {
      return `zz${prefix}${tokenCount}zz`
    }

    const text = `zz${prefix}${salt}${tokenCount}zz`

    forbidden.add(text)

    return text
  }

  const wrapperFor = (hide: string, secret: string) =>
    createElement({
      ...(hide === "element"
        ? { "data-agent-hidden": "" }
        : {}),
      ...(secret === "element"
        ? { "data-agent-secret": "" }
        : {}),
    })

  const places: {
    isHidden: boolean
    isSecret: boolean
    /** The place path a snapshot would print. */
    path: string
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

    const element = wrapperFor(place.hide, place.secret)

    const label = isHidden
      ? token("hidplace", true)
      : `Place ${index}`

    places.push({
      isHidden,
      isSecret,
      path: parent ? `${parent.path} > ${label}` : label,
      registration: registry.registerPlace(
        {
          getElement: () => element,
          getIsShown: () => place.isShown,
          label,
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
    label: string
    placePath: string
    registration: AgentRegistration
  }[] = []

  spec.rows.forEach((row, index) => {
    const place =
      row.place === null || places.length === 0
        ? null
        : places[row.place % places.length]

    const isHidden =
      row.hide !== "none" || (place?.isHidden ?? false)

    const element = wrapperFor(row.hide, "none")

    const label = isHidden
      ? token("hidrow", true)
      : `Row ${index}`

    rows.push({
      isHidden,
      isSecret: place?.isSecret ?? false,
      label,
      placePath: place?.path ?? "",
      registration: registry.registerRow(
        {
          getElement: () => element,
          rowKey: `row-${index}`,
          rowLabel: label,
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

  /**
   * Text the engine can know is hidden, for computed names to quote,
   * with the entry it lives in: a real accessible name cannot quote
   * text that is no longer on the page.
   */
  const hiddenTexts: {
    entryIndex: number
    text: string
  }[] = []

  const quotes: {
    source: { entryIndex: number; text: string } | null
  }[] = []

  const registrations: {
    isRemovable: boolean
    registration: AgentEntryRegistration
    slot: number | null
  }[] = []

  const forbiddenRefs = new Set<string>()

  /**
   * In the leak property, secrets and hidden labels that spell text
   * that exists only once the engine joins page names: a place path,
   * or how an ambiguity message names an entry. Each piece is public,
   * so only a check of the whole string can keep it out.
   */
  const composing: {
    /** Whether the page still holds `text` where it was set. */
    getIsHeld: (text: string) => boolean
    /**
     * A secret's value stays in the engine's history once read, so
     * it stays forbidden. A hidden label is withheld only while it is
     * on the page.
     */
    isRemembered: boolean
    pick: number
    set: (text: string) => void
  }[] = []

  const descriptions: string[] = []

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

    const hasChoices =
      entry.kind === "singlePicker" ||
      entry.kind === "multiplePicker"

    const isSlot = isSecret && entry.kind === "text"

    // A slot's value is what echoes quote; the engine can only scrub
    // a value it can read, so a slot's `read` never throws.
    const throws =
      isSlot && entry.throws === "read"
        ? "none"
        : entry.throws

    // Everything about a hidden, read-denied, or unreadable entry is
    // forbidden; a secret entry keeps only its label.
    const isGone =
      isHidden ||
      entry.isDenied ||
      throws === "canRead" ||
      throws === "getElement" ||
      throws === "getLabel"

    const isPrivate = isGone || isSecret

    // Choices: resolve aliases first, so a visible choice that shares
    // a hidden choice's value is forbidden before its token exists.
    const owners = entry.choices.map(
      (choice, choiceIndex) =>
        choice.sharesWith === null || choiceIndex === 0
          ? choiceIndex
          : choice.sharesWith % choiceIndex,
    )

    const rootOf = (choiceIndex: number): number => {
      const owner = owners[choiceIndex] ?? choiceIndex

      return owner === choiceIndex ? owner : rootOf(owner)
    }

    const hiddenRoots = new Set(
      entry.choices.flatMap((choice, choiceIndex) =>
        choice.isHidden ? [rootOf(choiceIndex)] : [],
      ),
    )

    const valueTokens = new Map<number, string>()

    const choices: AgentChoice[] = hasChoices
      ? entry.choices.map((choice, choiceIndex) => {
          const root = rootOf(choiceIndex)

          const isAliasHidden = hiddenRoots.has(root)

          const value =
            valueTokens.get(root) ??
            token("value", isPrivate || isAliasHidden)

          valueTokens.set(root, value)

          const label = `Choice ${token(
            "choice",
            isPrivate || isAliasHidden,
          )}`

          // Only what the engine sees as hidden is quotable; an
          // alias it hides on its own is not hidden text it knows.
          if (
            !isSecret &&
            throws !== "getChoices" &&
            (isHidden || choice.isHidden)
          ) {
            hiddenTexts.push(
              { entryIndex: index, text: label },
              { entryIndex: index, text: value },
            )
          }

          return {
            ...(choice.isHidden ? { isHidden: true } : {}),
            label,
            value,
          }
        })
      : []

    const slot = (() => {
      if (!isSlot) {
        return null
      }

      const isLong = !entry.isShortSecret

      const shortSecrets = SHORT_SECRETS[salt] ?? []

      // A collision is engine text, so no leak check can find it; the
      // paired property, whose second page has a token here, does.
      const isComposingSlot =
        isComposing && isLong && entry.composes !== null

      const collision =
        !isComposingSlot && isLong && salt === "a"
          ? entry.collides
          : null

      // Always drawn, so both pages count tokens alike.
      const drawn = isLong
        ? token("secret", true)
        : (shortSecrets[index % shortSecrets.length] ?? "")

      const value = collision ?? drawn

      // Set once the whole page exists; see `compositions` below.
      if (isComposingSlot && entry.composes !== null) {
        composing.push({
          getIsHeld: (text) =>
            slots[slotIndex]?.isRegistered === true &&
            slots[slotIndex]?.value === text,
          isRemembered: true,
          pick: entry.composes,
          set: (text) => {
            const composed = slots[slotIndex]

            if (composed) {
              composed.value = text
            }
          },
        })
      }

      if (collision === null) {
        forbidden.add(value)
      }

      const slotIndex = slots.length

      slots.push({
        isLong,
        isRegistered: true,
        seen: new Set(),
        value,
      })

      return slots.length - 1
    })()

    const textValue =
      entry.kind === "text" && slot === null
        ? token("text", isGone)
        : null

    if (
      textValue !== null &&
      isHidden &&
      !isSecret &&
      throws !== "read"
    ) {
      hiddenTexts.push({
        entryIndex: index,
        text: textValue,
      })
    }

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
        case "text": {
          if (slot === null) {
            return textValue
          }

          const held = slots[slot]

          // The engine's history is what it has read, through any
          // call, so the fake records each read where it happens.
          if (held && held.value !== "") {
            held.seen.add(held.value)
          }

          return held?.value ?? ""
        }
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

    const boom = token("boom", true)

    const echoIndex = echoes.length

    echoes.push({ slot: null })

    const quoteIndex = quotes.length

    quotes.push({ source: null })

    // A computed name: one that quotes hidden text, or one whose
    // callback throws. Everything else has a static label.
    const isComputed =
      throws === "getLabel" ||
      (entry.quotesHidden !== null && !isGone)

    const label = entry.isDenied
      ? `Field zzdenied ${token("label", true)}`
      : throws === "canRead"
        ? `Field zzthrow ${token("label", true)}`
        : isHidden || throws === "getElement"
          ? `Field ${token("label", true)}`
          : `Field ${index}`

    // How a snapshot or an ambiguity message would name this entry.
    const entryPlace =
      entry.parent.type === "place"
        ? ((parent as { path?: string } | null)?.path ?? "")
        : entry.parent.type === "row"
          ? ((parent as { placePath?: string } | null)
              ?.placePath ?? "")
          : ""

    const entryRow =
      entry.parent.type === "row"
        ? ((parent as { label?: string } | null)?.label ??
          "")
        : ""

    const where = [entryPlace, entryRow]
      .filter(Boolean)
      .join(", ")

    if (!isGone && !isComputed && where !== "") {
      descriptions.push(`${label} (${where})`)
    }

    // A hidden entry's label that spells joined names, set once the
    // page exists. A getter, as the seam's latest-ref reads it.
    const hiddenLabel = { text: label }

    const isComposingLabel =
      isComposing &&
      isHidden &&
      !entry.isDenied &&
      throws === "none" &&
      !isComputed &&
      entry.composes !== null

    if (isComposingLabel && entry.composes !== null) {
      composing.push({
        // One registration for each entry, in order.
        getIsHeld: () =>
          registrations[index]?.isRemovable === true,
        isRemembered: false,
        pick: entry.composes,
        set: (text) => {
          hiddenLabel.text = text
        },
      })
    }

    const element = createElement(
      {
        ...(entry.secret === "password"
          ? { type: "password" }
          : {}),
        ...(entry.secret === "autocomplete"
          ? {
              autocomplete: "section-pay billing cc-number",
            }
          : {}),
      },
      wrapperFor(entry.hide, entry.secret),
    )

    const getError = () => {
      const echoed = echoes[echoIndex]?.slot

      const source =
        echoed === null || echoed === undefined
          ? undefined
          : slots[echoed]

      return source?.isRegistered
        ? `Rejected ${[...source.seen, source.value].join(" ")}`
        : error
    }

    const descriptor: AgentEntryDescriptor = {
      component: "Fake",
      getChoices: hasChoices
        ? throws === "getChoices"
          ? throwing(boom)
          : () => choices
        : undefined,
      getDescription:
        throws === "getDescription"
          ? throwing(boom)
          : () => description,
      getElement:
        throws === "getElement"
          ? throwing(boom)
          : () => element,
      // An app bug the scrubber backstops: a public entry's error
      // quotes another field's long secret, current and earlier.
      getError:
        throws === "getError" ? throwing(boom) : getError,
      ...(isSecret && entry.pick % 2 === 0
        ? {
            getHasError:
              throws === "getHasError"
                ? throwing(boom)
                : () => entry.hasError,
          }
        : {}),
      ...(isComputed
        ? {
            getLabel:
              throws === "getLabel"
                ? throwing(boom)
                : () => {
                    const source =
                      quotes[quoteIndex]?.source

                    return source &&
                      registrations[source.entryIndex]
                        ?.isRemovable
                      ? `Note ${source.text}`
                      : `Note Field ${index}`
                  },
          }
        : { label }),
      isSecret: entry.secret === "prop",
      kind: entry.kind,
      ownership: "component",
      read: throws === "read" ? throwing(boom) : read,
    }

    if (
      entry.isOwnValueInLabel &&
      slot !== null &&
      !isComputed &&
      !isGone
    ) {
      // A label prop that shows the field's own value, read live, as
      // the seam's latest-ref reads it. A getter, not a spread, which
      // would copy the first value.
      Object.defineProperty(descriptor, "label", {
        enumerable: true,
        get: () =>
          `Field ${index} ${slots[slot]?.value ?? ""}`,
      })
    }

    if (isComposingLabel) {
      Object.defineProperty(descriptor, "label", {
        enumerable: true,
        get: () => hiddenLabel.text,
      })
    }

    const registration = registry.register(descriptor, {
      marks: {
        isHidden: entry.hide === "marks",
        isSecret: entry.secret === "marks",
      },
      parent: parent?.registration.node ?? null,
    })

    if (isGone) {
      forbiddenRefs.add(registration.ref)
    }

    registrations.push({
      isRemovable: true,
      registration,
      slot,
    })
  })

  const compositions = [
    ...places.flatMap((place) =>
      !place.isHidden && place.path.includes(" > ")
        ? [place.path]
        : [],
    ),
    ...descriptions,
  ]

  // Public page text that a secret or a hidden label repeats. It is
  // forbidden only once the engine has read it there: a value
  // replaced, cleared, or released before any read never was a
  // secret, and the same text elsewhere is the page's own.
  const composed: {
    getIsHeld: () => boolean
    isRemembered: boolean
    text: string
  }[] = []

  for (const {
    getIsHeld,
    isRemembered,
    pick,
    set,
  } of composing) {
    // Half the hidden labels spell how an ambiguity message names a
    // shown entry, since only a query can show that message.
    const isDescribing =
      !isRemembered &&
      pick % 2 === 1 &&
      descriptions.length > 0

    const text = isDescribing
      ? descriptions[(pick >> 1) % descriptions.length]
      : compositions[pick % (compositions.length || 1)]

    if (text !== undefined) {
      set(text)

      composed.push({
        getIsHeld: () => getIsHeld(text),
        isRemembered,
        text,
      })
    }
  }

  /** What one read may not show, beyond `forbidden`. */
  const readForbidden = new Set<string>()

  /** Called just before each bridge read. */
  const noteRead = () => {
    readForbidden.clear()

    for (const one of composed) {
      if (one.getIsHeld()) {
        if (one.isRemembered) {
          forbidden.add(one.text)
        } else {
          readForbidden.add(one.text)
        }
      }
    }
  }

  // Wire echoes and quotes now that every slot and hidden text
  // exists: only a public entry with no other error echoes, and only
  // a long secret, which the scrubber can find.
  const longSlots = slots.flatMap((slot, slotIndex) =>
    slot.isLong ? [slotIndex] : [],
  )

  spec.entries.forEach((entry, index) => {
    const echo = echoes[index]

    if (
      echo &&
      entry.echo !== null &&
      !entry.hasError &&
      entry.throws !== "getError" &&
      longSlots.length > 0
    ) {
      echo.slot =
        longSlots[entry.echo % longSlots.length] ?? null
    }

    const quote = quotes[index]

    if (
      quote &&
      entry.quotesHidden !== null &&
      hiddenTexts.length
    ) {
      quote.source =
        hiddenTexts[
          entry.quotesHidden % hiddenTexts.length
        ] ?? null
    }
  })

  const policyBoom = token("boom", true)

  const canRead = (entry: AgentReadContext) => {
    if (entry.label.includes("zzthrow")) {
      throw new Error(`boom ${policyBoom}`)
    }

    return !entry.label.includes("zzdenied")
  }

  return {
    canRead,
    composedTexts: composed.map(({ text }) => text),
    forbidden,
    forbiddenRefs,
    noteRead,
    readForbidden,
    registrations,
    registry,
    slots,
    token,
  }
}

type Page = ReturnType<typeof buildPage>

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
    // Often 0, the vocabulary's "field", which every shown entry's
    // name has: an ambiguity message, which joins their names.
    within: fc.option(fc.oneof(fc.constant(0), fc.nat()), {
      nil: undefined,
    }),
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

type Command =
  typeof commandArbitrary extends fc.Arbitrary<infer Value>
    ? Value
    : never

/** Text an agent might send: public words, refs, and every forbidden token. */
const getVocabulary = (page: Page) => [
  "field",
  "choice",
  "note",
  "rejected",
  "redacted",
  "Field 0",
  "Place 0 > Field 1",
  "gen0c1",
  "gen0c2",
  "gen0c99",
  ...page.registrations.map(
    ({ registration }) => registration.ref,
  ),
  ...page.forbidden,
  ...page.composedTexts,
]

const getRefPattern = (ref: string) =>
  new RegExp(`(?<![a-z0-9])${ref}(?![0-9])`)

/** The check, on everything an output holds, diagnostics included. */
const expectNothingForbidden = (
  output: unknown,
  page: Page,
) => {
  const serialized = JSON.stringify(output)

  for (const value of [
    ...page.forbidden,
    ...page.readForbidden,
  ]) {
    expect(serialized, `leaked ${value}`).not.toContain(
      value,
    )
  }

  for (const ref of page.forbiddenRefs) {
    expect(serialized, `named ${ref}`).not.toMatch(
      getRefPattern(ref),
    )
  }

  expect(serialized).not.toMatch(/zzdenied|zzthrow|boom/)
}

const toRequest = (
  command: Extract<Command, { type: "query" }>,
  vocabulary: readonly string[],
): AgentQuery => {
  const pickWord = (index: number | undefined) =>
    index === undefined
      ? undefined
      : vocabulary[index % vocabulary.length]

  return {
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
}

/**
 * Runs one command on a page and returns what the bridge said, or
 * `undefined` for a command that changes the page instead.
 */
const runCommand = async (
  command: Command,
  page: Page,
  bridge: AgentBridge,
  vocabulary: readonly string[],
) => {
  if (command.type === "snapshot") {
    page.noteRead()

    return bridge.snapshot()
  }

  if (command.type === "query") {
    const request = toRequest(command, vocabulary)

    // A request the bridge refuses up front reads nothing.
    const isRead =
      (request.text !== undefined ||
        request.within !== undefined ||
        request.kind !== undefined ||
        request.place !== undefined) &&
      (request.from === undefined ||
        request.within !== undefined)

    if (isRead) {
      page.noteRead()
    }

    return bridge.query(request)
  }

  const slotted = page.registrations.filter(
    (one) => one.slot !== null,
  )

  const target =
    slotted.length > 0
      ? slotted[command.index % slotted.length]
      : undefined

  const slot =
    target?.slot === null || target?.slot === undefined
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
      removable[command.index % (removable.length || 1)]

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

  return undefined
}

const commandsArbitrary = fc.array(commandArbitrary, {
  maxLength: 12,
  minLength: 1,
})

// Each property takes about half a second alone, but CI runs this file
// beside the browser projects: the first property took 5.4 seconds there
// and failed Vitest's 5-second default. A minute keeps ten times that.
vi.setConfig({ testTimeout: 60_000 })

test("no output holds a secret value, a secret's free text, a hidden choice, hidden text, an exception message, or a read-denied entry", async () => {
  await fc.assert(
    fc.asyncProperty(
      pageArbitrary,
      commandsArbitrary,
      async (spec, commands) => {
        const page = buildPage(spec, "a", {
          isComposing: true,
        })

        const bridge = createAgentBridge(page.registry, {
          canRead: page.canRead,
        })

        for (const command of commands) {
          const output = await runCommand(
            command,
            page,
            bridge,
            getVocabulary(page),
          )

          if (output !== undefined) {
            expectNothingForbidden(output, page)
          }
        }
      },
    ),
    { numRuns: 300 },
  )
})

test("two pages that differ only in text the agent may not see answer every call identically", async () => {
  await fc.assert(
    fc.asyncProperty(
      pageArbitrary,
      commandsArbitrary,
      async (spec, commands) => {
        const first = buildPage(spec, "a")

        const second = buildPage(spec, "b")

        const firstBridge = createAgentBridge(
          first.registry,
          {
            canRead: first.canRead,
          },
        )

        const secondBridge = createAgentBridge(
          second.registry,
          {
            canRead: second.canRead,
          },
        )

        for (const command of commands) {
          // Both pages hear the first page's words, forbidden tokens
          // included: what the agent guesses must not matter either.
          const vocabulary = getVocabulary(first)

          const firstOutput = await runCommand(
            command,
            first,
            firstBridge,
            vocabulary,
          )

          const secondOutput = await runCommand(
            command,
            second,
            secondBridge,
            vocabulary,
          )

          expect(secondOutput).toEqual(firstOutput)
        }
      },
    ),
    { numRuns: 300 },
  )
})

test("a hidden, read-denied, or unreadable name or ref reads exactly like one that is not on the page", async () => {
  await fc.assert(
    fc.asyncProperty(pageArbitrary, async (spec) => {
      const page = buildPage(spec, "a")

      const bridge = createAgentBridge(page.registry, {
        canRead: page.canRead,
      })

      const absentName = await bridge.query({
        within: "zzabsentzz",
      })

      const absentRef = await bridge.query({
        within: "gen0c999999",
      })

      for (const value of page.forbidden) {
        if (value.startsWith("zzlabel")) {
          expect(
            await bridge.query({ within: value }),
          ).toEqual(absentName)
        }
      }

      for (const ref of page.forbiddenRefs) {
        expect(await bridge.query({ within: ref })).toEqual(
          absentRef,
        )
      }
    }),
    { numRuns: 200 },
  )
})
