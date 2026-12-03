/**
 * The one output projection.
 *
 * Every byte the bridge emits — a snapshot, a query result, and every
 * diagnostic — is built from the **readable view** this module makes.
 * No other module calls a descriptor, matches against page text, or
 * builds output, so there is one place to get disclosure right:
 *
 *  1. **Read every callback once, inside a guard.** A callback that
 *     throws yields a fixed fact, `hasReadFailure`, and never its
 *     message. One that decides who may see an entry — its marks, its
 *     name, its place, or `canRead` — drops the entry when it throws.
 *  2. **Drop** an entry inside a hidden region, logical or DOM, an
 *     entry under a parent the registry no longer holds, and an entry
 *     `canRead` refuses. It never appears anywhere, including in an
 *     ambiguity list.
 *  3. **Make names safe before anything matches them.** Labels,
 *     places, rows, and choices are scrubbed here, so `query` can only
 *     find what `snapshot` would show. A secret entry whose name holds
 *     its own value, at any length, and a computed name that holds a
 *     secret value or hidden text, have their names withheld.
 *  4. **Allowlist free text.** Error and description text leave the
 *     page only for an entry that is not secret. A secret says
 *     `hasError: true`, read through `getHasError`, never why.
 *  5. **Redact** a filled secret's value as `"[redacted]"`, and drop
 *     its choices.
 *  6. **Withhold** a value that is a hidden choice. A visible choice
 *     that shares a hidden choice's value is hidden with it.
 *  7. **Scrub, as a backstop only**, every string the page supplies
 *     for values a secret holds or held earlier, field by field, as
 *     each is read. The engine's own strings — kinds, actions, refs,
 *     and diagnostics — are never scrubbed, so a secret that spells
 *     one cannot change it. A scrubber cannot find a three-digit PIN
 *     in someone else's text, which is why steps 3 and 4 are the rules
 *     and this is not.
 *
 * `canRead` decides first, from the page's own unscrubbed names, so a
 * secret elsewhere on the page cannot change what the policy sees.
 * Every callback result is copied inside its guard, so a getter on a
 * returned object cannot throw later, outside it.
 */

import type { AgentNodeRecord } from "./createAgentRegistry.ts"
import type {
  AgentChoice,
  AgentElement,
  AgentKind,
  AgentNode,
  AgentOutputChoice,
  AgentRange,
  AgentReadContext,
  AgentSnapshotEntry,
} from "./types.ts"
import { getHasPhrase, toPlainText } from "./words.ts"

export const REDACTED = "[redacted]"

/** Inline choices up to this many; past it, `choiceCount` and `query`. */
export const INLINE_CHOICE_LIMIT = 10

/** Shorter than this, a scrubber would mangle ordinary text. */
const SCRUB_MINIMUM_LENGTH = 4

/** Every `cc-` token is secret too; see `getIsImplicitlySecret`. */
const SECRET_AUTOCOMPLETE = new Set([
  "current-password",
  "new-password",
  "one-time-code",
])

/** The kinds the engine knows. An entry of any other kind is dropped. */
const KINDS: ReadonlySet<string> = new Set<AgentKind>([
  "button",
  "checkbox",
  "link",
  "multiplePicker",
  "number",
  "option",
  "singlePicker",
  "status",
  "text",
  "visibility",
  "visibilityGroup",
])

type EntryRecord = Extract<
  AgentNodeRecord,
  { type: "entry" }
>

type Attempt<Value> =
  | { isOk: true; value: Value }
  | { isOk: false }

/** A callback's result, or the fact that it threw. Never its message. */
const attempt = <Value>(
  read: () => Value,
): Attempt<Value> => {
  try {
    return { isOk: true, value: read() }
  } catch {
    return { isOk: false }
  }
}

export type ProjectionState = {
  /** Every value a secret has held while this bridge read it. Never emitted. */
  secretHistory: Set<string>
  /** The same, for each secret entry: its own name must not hold them. */
  secretHistoryByNode: WeakMap<AgentNode, Set<string>>
}

export const createProjectionState =
  (): ProjectionState => ({
    secretHistory: new Set(),
    secretHistoryByNode: new WeakMap(),
  })

/** What one read pass knows; every field is already safe to emit. */
export type ReadableEntry = {
  choices: readonly AgentOutputChoice[]
  component: string
  /** The safe, scrubbed names: what matching and output use. */
  context: AgentReadContext
  description?: string
  error?: string
  hasError: boolean
  hasOpener: boolean
  hasReadFailure: boolean
  hiddenChoiceValues: ReadonlySet<string>
  /** `getChoices` threw, so any value might be a hidden choice. */
  isChoiceListUnknown: boolean
  isClearable: boolean
  isDisabled: boolean
  isMovable: boolean
  isNameWithheld: boolean
  isReadOnly: boolean
  isSecret: boolean
  isShown: boolean
  kind: AgentKind
  /** The next states for each raw state, scrubbed. Never for a secret. */
  nextByState?: ReadonlyMap<string, readonly string[]>
  range?: AgentRange
  ref: string
  /** Every state, scrubbed. Never for a secret. */
  states?: readonly string[]
  /** The raw value, for comparisons only. Never emitted. */
  value: Attempt<unknown>
  /** The value as emitted: copied, and scrubbed. */
  valueForOutput: unknown
}

const getAncestry = (record: AgentNodeRecord) => {
  const chain: AgentNodeRecord[] = []

  for (
    let current: AgentNodeRecord | null = record;
    current;
    current = current.parent
  ) {
    chain.push(current)
  }

  return chain
}

const getElement = (
  record: AgentNodeRecord,
): AgentElement | null =>
  record.descriptor.getElement?.() ?? null

/**
 * The attribute is tokenized, so section and address tokens before
 * the field name do not hide it: `"section-payment billing cc-name"`.
 */
const getIsImplicitlySecret = (element: AgentElement) =>
  element.getAttribute("type")?.toLowerCase() ===
    "password" ||
  (element.getAttribute("autocomplete") ?? "")
    .toLowerCase()
    .split(/\s+/)
    .some(
      (token) =>
        token.startsWith("cc-") ||
        SECRET_AUTOCOMPLETE.has(token),
    )

/**
 * Marks resolve through DOM ancestors, then up the logical parent
 * chain, so a portaled dialog under `<body>` still inherits the
 * hidden region its owner sits in. Any callback that throws here
 * makes the whole read fail, and the caller drops the entry.
 */
const readMarks = (record: EntryRecord) =>
  attempt(() => {
    const ancestry = getAncestry(record)

    const isHidden = ancestry.some(
      (one) =>
        one.marks.isHidden === true ||
        getElement(one)?.closest("[data-agent-hidden]") !=
          null,
    )

    const ownElement = getElement(record)

    const isSecret =
      record.descriptor.isSecret === true ||
      (ownElement !== null &&
        getIsImplicitlySecret(ownElement)) ||
      ancestry.some(
        (one) =>
          one.marks.isSecret === true ||
          getElement(one)?.closest("[data-agent-secret]") !=
            null,
      )

    return { isHidden, isSecret }
  })

/** The strings a value would show up as in text. */
const toSecretStrings = (value: unknown): string[] =>
  Array.isArray(value)
    ? value.flatMap(toSecretStrings)
    : typeof value === "string" || typeof value === "number"
      ? [String(value)].filter((text) => text.trim() !== "")
      : []

/** A value as strings, blanks included: what a choice comparison needs. */
const toValueStrings = (value: unknown): string[] =>
  Array.isArray(value)
    ? value.flatMap(toValueStrings)
    : typeof value === "string" || typeof value === "number"
      ? [String(value)]
      : []

const escapeRegExp = (text: string) =>
  text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")

/**
 * One pass over the text, longest secret first, so a secret that
 * contains another is replaced whole, and a marker just written is
 * never scanned again: a secret `redacted` cannot make `[[redacted]]`.
 */
const createScrubber = (
  secretHistory: ReadonlySet<string>,
) => {
  const secrets = [...secretHistory]
    .filter(
      (secret) => secret.length >= SCRUB_MINIMUM_LENGTH,
    )
    .sort((first, second) => second.length - first.length)

  if (secrets.length === 0) {
    return (text: string) => text
  }

  const pattern = new RegExp(
    secrets.map(escapeRegExp).join("|"),
    "g",
  )

  return (text: string) => text.replace(pattern, REDACTED)
}

/** Every string inside a copied value, scrubbed. */
const scrubValue = (
  value: unknown,
  scrub: (text: string) => string,
): unknown =>
  typeof value === "string"
    ? scrub(value)
    : Array.isArray(value)
      ? value.map((inner) => scrubValue(inner, scrub))
      : value !== null && typeof value === "object"
        ? Object.fromEntries(
            Object.entries(value).map(([key, inner]) => [
              key,
              scrubValue(inner, scrub),
            ]),
          )
        : value

/**
 * A plain copy, made inside the guard: no getter, proxy, or iterator
 * on what a callback returned can run, or throw, after it.
 */
const copyValue = (value: unknown): unknown =>
  value === null || typeof value !== "object"
    ? typeof value === "function"
      ? undefined
      : value
    : Array.isArray(value)
      ? Array.from(value, copyValue)
      : Object.fromEntries(
          Object.entries(value).map(([key, inner]) => [
            key,
            copyValue(inner),
          ]),
        )

const copyChoices = (
  choices: readonly AgentChoice[],
): AgentChoice[] =>
  Array.from(choices, (choice) => ({
    label: String(choice.label),
    value: String(choice.value),
    ...(choice.isDisabled === true
      ? { isDisabled: true }
      : {}),
    ...(choice.isHidden === true ? { isHidden: true } : {}),
  }))

const copyRange = (
  range: AgentRange | undefined,
): AgentRange | undefined => {
  if (!range) {
    return undefined
  }

  const pick = (number: unknown) =>
    typeof number === "number" && Number.isFinite(number)
      ? number
      : undefined

  const min = pick(range.min)

  const max = pick(range.max)

  const step = pick(range.step)

  return {
    ...(min === undefined ? {} : { min }),
    ...(max === undefined ? {} : { max }),
    ...(step === undefined ? {} : { step }),
  }
}

const copyTransitions = (
  transitions:
    | Readonly<Record<string, readonly string[]>>
    | undefined,
) =>
  transitions
    ? Object.entries(transitions).map(
        ([state, next]) =>
          [
            String(state),
            Array.from(next, String),
          ] as const,
      )
    : undefined

type Classified = {
  isHidden: boolean
  isSecret: boolean
  record: EntryRecord
  value: Attempt<unknown>
}

/**
 * Pass one, over **every** entry: what is hidden, what is secret, and
 * the text no output may hold. Secrets are remembered before anything
 * is dropped, so the scrubber knows a hidden or unread secret too, and
 * keeps knowing it after the field is cleared.
 */
const classify = (
  records: readonly EntryRecord[],
  state: ProjectionState,
) => {
  const hiddenPhrases = new Set<string>()

  const classified = records.map((record): Classified => {
    const marks = readMarks(record)

    // Marks that cannot be read are treated as both: dropped, and
    // remembered as a secret.
    const isHidden = !marks.isOk || marks.value.isHidden

    const isSecret = !marks.isOk || marks.value.isSecret

    const value = attempt(() =>
      copyValue(record.descriptor.read?.()),
    )

    if (isSecret && value.isOk) {
      const own =
        state.secretHistoryByNode.get(record.node) ??
        new Set()

      for (const text of toSecretStrings(value.value)) {
        state.secretHistory.add(text)

        own.add(text)
      }

      state.secretHistoryByNode.set(record.node, own)
    }

    // Hidden text a computed name must not quote: everything in a
    // hidden entry, including one whose marks could not be read, and
    // the hidden choices of the rest.
    if (isHidden || !isSecret) {
      const choices = attempt(() =>
        copyChoices(record.descriptor.getChoices?.() ?? []),
      )

      for (const choice of choices.isOk
        ? choices.value
        : []) {
        if (isHidden || choice.isHidden) {
          hiddenPhrases.add(choice.label)

          hiddenPhrases.add(choice.value)
        }
      }
    }

    if (isHidden && value.isOk) {
      for (const text of toSecretStrings(value.value)) {
        hiddenPhrases.add(text)
      }
    }

    return { isHidden, isSecret, record, value }
  })

  return { classified, hiddenPhrases }
}

type NameRead = {
  isComputed: boolean
  text: string
}

const readName = (record: EntryRecord) =>
  attempt((): NameRead => {
    const label = record.descriptor.label?.trim()

    return label
      ? { isComputed: false, text: label }
      : {
          isComputed: true,
          text: (
            record.descriptor.getLabel?.() ?? ""
          ).trim(),
        }
  })

/** Choices with hidden policy applied to every value a hidden one uses. */
const splitChoices = (choices: readonly AgentChoice[]) => {
  const hiddenValues = new Set(
    choices
      .filter((choice) => choice.isHidden)
      .map((choice) => choice.value),
  )

  return {
    hiddenValues,
    visible: choices.filter(
      (choice) =>
        !choice.isHidden && !hiddenValues.has(choice.value),
    ),
  }
}

/**
 * Pass two, over what pass one kept: names, places, rows, policy, and
 * content, each read once and made safe.
 */
const readEntry = (
  { isSecret, record, value }: Classified,
  {
    canRead,
    namePhrases,
    scrub,
    state,
  }: {
    canRead: (entry: AgentReadContext) => boolean
    namePhrases: readonly string[]
    scrub: (text: string) => string
    state: ProjectionState
  },
): ReadableEntry | null => {
  const { descriptor } = record

  const fixed = attempt(() => {
    const kind = descriptor.kind

    if (!KINDS.has(kind)) {
      throw new Error("unknown kind")
    }

    return {
      component: String(descriptor.component),
      hasOpener: descriptor.hasOpener === true,
      isClearable: descriptor.isClearable === true,
      isMovable: descriptor.isMovable === true,
      kind,
    }
  })

  const name = readName(record)

  const ancestry = getAncestry(record).slice(1)

  // The page's own names, unscrubbed: what `canRead` decides from.
  const places = attempt(() =>
    ancestry
      .flatMap((one) =>
        one.type === "place"
          ? [String(one.descriptor.label).trim()]
          : [],
      )
      .reverse(),
  )

  const row = attempt(() => {
    const found = ancestry.find((one) => one.type === "row")

    if (found?.type !== "row") {
      return undefined
    }

    const rowLabel = found.descriptor.rowLabel

    return {
      rowKey: String(found.descriptor.rowKey),
      rowLabel:
        typeof rowLabel === "string" && rowLabel.trim()
          ? rowLabel.trim()
          : undefined,
    }
  })

  if (
    !fixed.isOk ||
    !name.isOk ||
    !places.isOk ||
    !row.isOk
  ) {
    return null
  }

  const ownSecrets = [
    ...(state.secretHistoryByNode.get(record.node) ?? []),
  ]

  const plainName = toPlainText(name.value.text)

  const isNameWithheld =
    (isSecret &&
      ownSecrets.some((secret) =>
        plainName.includes(toPlainText(secret)),
      )) ||
    (name.value.isComputed &&
      namePhrases.some((phrase) =>
        getHasPhrase(name.value.text, phrase),
      ))

  // The policy decides first, from the page's own names. A scrubbed
  // name would let a secret elsewhere on the page change what the
  // policy sees, and turn a denial into an allow.
  const policyContext: AgentReadContext = {
    component: fixed.value.component,
    kind: fixed.value.kind,
    label: name.value.text,
    place: places.value.join(" > "),
    ref: record.ref,
    ...(row.value?.rowLabel
      ? { row: row.value.rowLabel }
      : {}),
    ...(row.value ? { rowKey: row.value.rowKey } : {}),
  }

  // A policy that throws has not said yes.
  const isReadable = attempt(() => canRead(policyContext))

  if (!isReadable.isOk || isReadable.value !== true) {
    return null
  }

  const context: AgentReadContext = {
    component: scrub(fixed.value.component),
    kind: fixed.value.kind,
    label: isNameWithheld ? "" : scrub(name.value.text),
    place: places.value.map(scrub).join(" > "),
    ref: record.ref,
    ...(row.value?.rowLabel
      ? { row: scrub(row.value.rowLabel) }
      : {}),
    ...(row.value ? { rowKey: row.value.rowKey } : {}),
  }

  const isShown = attempt(() =>
    ancestry.every(
      (one) =>
        one.type !== "place" ||
        one.descriptor.getIsShown?.() !== false,
    ),
  )

  const choices = isSecret
    ? ({ isOk: true, value: [] } as const)
    : attempt(() =>
        copyChoices(descriptor.getChoices?.() ?? []),
      )

  const { hiddenValues, visible } = splitChoices(
    choices.isOk ? choices.value : [],
  )

  // A secret's error is a fact: `getHasError`, or the presence of
  // text that is then dropped. Never the text.
  const errorText = isSecret
    ? ({ isOk: true, value: undefined } as const)
    : attempt(
        () =>
          String(descriptor.getError?.() ?? "").trim() ||
          undefined,
      )

  // A secret says only `getHasError`. Its `getError` is never called.
  const hasError = isSecret
    ? attempt(() => descriptor.getHasError?.() === true)
    : ({
        isOk: true,
        value:
          errorText.isOk && errorText.value !== undefined,
      } as const)

  const description = isSecret
    ? ({ isOk: true, value: undefined } as const)
    : attempt(
        () =>
          String(
            descriptor.getDescription?.() ?? "",
          ).trim() || undefined,
      )

  const isDisabled = attempt(
    () => descriptor.getIsDisabled?.() === true,
  )

  const isReadOnly = attempt(
    () => descriptor.getIsReadOnly?.() === true,
  )

  const range = attempt(() =>
    copyRange(descriptor.getRange?.()),
  )

  // A secret status offers no states: which `next` it lists would
  // tell its current state.
  const transitions = isSecret
    ? ({ isOk: true, value: undefined } as const)
    : attempt(() =>
        copyTransitions(descriptor.getTransitions?.()),
      )

  const reads = [
    value,
    isShown,
    choices,
    errorText,
    hasError,
    description,
    isDisabled,
    isReadOnly,
    range,
    transitions,
  ]

  return {
    choices: visible.map((choice) => ({
      label: scrub(choice.label),
      value: scrub(choice.value),
      ...(choice.isDisabled ? { isDisabled: true } : {}),
    })),
    component: context.component,
    context,
    ...(errorText.isOk && errorText.value
      ? { error: scrub(errorText.value) }
      : {}),
    ...(description.isOk && description.value
      ? { description: scrub(description.value) }
      : {}),
    hasError: hasError.isOk && hasError.value,
    hasOpener: fixed.value.hasOpener,
    hasReadFailure: reads.some((read) => !read.isOk),
    hiddenChoiceValues: hiddenValues,
    isChoiceListUnknown: !choices.isOk,
    isClearable: fixed.value.isClearable,
    // A state that cannot be read offers no verbs.
    isDisabled: !isDisabled.isOk || isDisabled.value,
    isMovable: fixed.value.isMovable,
    isNameWithheld,
    isReadOnly: isReadOnly.isOk && isReadOnly.value,
    isSecret,
    isShown: isShown.isOk && isShown.value,
    kind: fixed.value.kind,
    ...(transitions.isOk && transitions.value
      ? {
          nextByState: new Map(
            transitions.value.map(([state, next]) => [
              state,
              next.map(scrub),
            ]),
          ),
        }
      : {}),
    ...(range.isOk && range.value
      ? { range: range.value }
      : {}),
    ref: record.ref,
    ...(transitions.isOk && transitions.value
      ? {
          states: transitions.value.map(([state]) =>
            scrub(state),
          ),
        }
      : {}),
    value,
    valueForOutput:
      value.isOk && !isSecret
        ? scrubValue(value.value, scrub)
        : undefined,
  }
}

/**
 * Steps 1 to 3: which entries exist for an agent at all, and their
 * safe view. Everything after this works only from the list it
 * returns.
 */
export const selectReadableEntries = (
  nodes: readonly AgentNodeRecord[],
  canRead: (entry: AgentReadContext) => boolean,
  state: ProjectionState,
): ReadableEntry[] => {
  const records = nodes.filter(
    (record): record is EntryRecord =>
      record.type === "entry",
  )

  const { classified, hiddenPhrases } = classify(
    records,
    state,
  )

  const scrub = createScrubber(state.secretHistory)

  const namePhrases = [
    ...state.secretHistory,
    ...hiddenPhrases,
  ]

  return classified.flatMap((entry) => {
    if (entry.isHidden) {
      return []
    }

    const readable = readEntry(entry, {
      canRead,
      namePhrases,
      scrub,
      state,
    })

    return readable ? [readable] : []
  })
}

const getIsEmpty = (value: unknown) =>
  value === undefined ||
  value === null ||
  value === "" ||
  (Array.isArray(value) && value.length === 0)

/** The verbs a kind offers. Advisory until `act` exists. */
const getActions = (
  entry: ReadableEntry,
): readonly string[] => {
  if (entry.isDisabled || entry.isReadOnly) {
    return []
  }

  const byKind: Record<AgentKind, readonly string[]> = {
    button: ["press"],
    checkbox: ["setChecked", "toggle"],
    link: ["press"],
    multiplePicker: ["open", "close", "toggle", "setValue"],
    number: ["setValue"],
    option: ["press"],
    singlePicker: entry.isClearable
      ? ["setValue", "clear"]
      : ["setValue"],
    status: entry.isMovable
      ? ["transitionTo", "reset"]
      : [],
    text: ["setValue", "clear"],
    visibility: entry.hasOpener
      ? ["open", "close", "toggle"]
      : ["close"],
    visibilityGroup: ["open", "close", "toggle"],
  }

  return byKind[entry.kind] ?? []
}

/** The choices an agent may see: hidden ones, and their aliases, are gone. */
export const getVisibleChoices = (entry: ReadableEntry) =>
  entry.choices

export type ProjectOptions = {
  choiceCount?: number
  choices?: readonly AgentOutputChoice[]
  isPlaceShown: boolean
}

/** Steps 4 to 6 for one entry. */
export const projectEntry = (
  entry: ReadableEntry,
  { choiceCount, choices, isPlaceShown }: ProjectOptions,
): AgentSnapshotEntry => {
  const raw = entry.value.isOk
    ? entry.value.value
    : undefined

  // Fails closed: a list that could not be read might hide the value.
  // Compared as is, blanks included: a hidden choice may be "".
  const isValueWithheld =
    !entry.isSecret &&
    raw !== undefined &&
    (entry.isChoiceListUnknown ||
      toValueStrings(raw).some((value) =>
        entry.hiddenChoiceValues.has(value),
      ))

  const visibleChoices = choices ?? entry.choices

  return {
    ref: entry.ref,
    kind: entry.kind,
    component: entry.component,
    label: entry.context.label,
    ...(entry.isNameWithheld
      ? { isNameWithheld: true }
      : {}),
    ...(isPlaceShown && entry.context.place
      ? { place: entry.context.place }
      : {}),
    ...(entry.context.row
      ? { row: entry.context.row }
      : {}),
    ...(raw === undefined || isValueWithheld
      ? {}
      : {
          value:
            entry.isSecret && !getIsEmpty(raw)
              ? REDACTED
              : entry.isSecret
                ? raw
                : entry.valueForOutput,
        }),
    ...(isValueWithheld ? { isValueWithheld: true } : {}),
    ...(entry.isSecret
      ? {}
      : choices !== undefined ||
          visibleChoices.length <= INLINE_CHOICE_LIMIT
        ? visibleChoices.length > 0
          ? { choices: visibleChoices }
          : {}
        : { choiceCount: visibleChoices.length }),
    ...(choiceCount === undefined ? {} : { choiceCount }),
    ...(entry.states && entry.nextByState
      ? {
          next: [
            ...(entry.nextByState.get(String(raw)) ?? []),
          ],
          states: [...entry.states],
        }
      : {}),
    ...(entry.range?.min === undefined
      ? {}
      : { min: entry.range.min }),
    ...(entry.range?.max === undefined
      ? {}
      : { max: entry.range.max }),
    ...(entry.range?.step === undefined
      ? {}
      : { step: entry.range.step }),
    ...(entry.error ? { error: entry.error } : {}),
    ...(entry.hasError && !entry.error
      ? { hasError: true }
      : {}),
    ...(entry.description
      ? { description: entry.description }
      : {}),
    ...(entry.hasReadFailure
      ? { hasReadFailure: true }
      : {}),
    ...(entry.isShown ? {} : { isShown: false }),
    ...(entry.isDisabled ? { isDisabled: true } : {}),
    ...(entry.isReadOnly ? { isReadOnly: true } : {}),
    ...(entry.isSecret ? { isSecret: true } : {}),
    actions: getActions(entry),
  }
}

/** Labels two readable entries share, so `place` is worth its bytes. */
export const getSharedLabels = (
  entries: readonly ReadableEntry[],
) => {
  const counts = new Map<string, number>()

  for (const entry of entries) {
    const key = toPlainText(entry.context.label)

    counts.set(key, (counts.get(key) ?? 0) + 1)
  }

  return new Set(
    [...counts].flatMap(([label, count]) =>
      count > 1 ? [label] : [],
    ),
  )
}
