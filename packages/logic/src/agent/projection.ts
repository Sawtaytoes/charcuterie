/**
 * The one output projection.
 *
 * Every byte the bridge emits — a snapshot, a query result, and every
 * diagnostic — is built here, from entries that have already passed
 * the hidden mark, the secret mark, and `canRead`. No other module
 * builds output, so there is one place to get disclosure right:
 *
 *  1. **Drop** an entry inside a hidden region, logical or DOM, and an
 *     entry `canRead` refuses. Its label, place, row, and ref never
 *     appear anywhere, including in an ambiguity list.
 *  2. **Build** names only from what survived step 1.
 *  3. **Allowlist free text.** An app's error and description text
 *     leave the page only for an entry that is not secret. A secret
 *     says `hasError: true`, never why — however short the secret is,
 *     and after it has been cleared or replaced.
 *  4. **Redact** a secret's value as `"[redacted]"` once it is filled,
 *     and drop its choices.
 *  5. **Withhold** a value that is a hidden choice: the entry omits
 *     `value` and says `isValueWithheld: true`.
 *  6. **Scrub, as a backstop only**, every emitted string for values a
 *     secret field holds or held earlier. A scrubber cannot find a
 *     three-digit PIN, which is why step 3 is the rule and this is not.
 */

import type { AgentNodeRecord } from "./createAgentRegistry.ts"
import type {
  AgentChoice,
  AgentElement,
  AgentEntryDescriptor,
  AgentKind,
  AgentOutputChoice,
  AgentReadContext,
  AgentSnapshotEntry,
} from "./types.ts"
import { toPlainText } from "./words.ts"

export const REDACTED = "[redacted]"

/** Inline choices up to this many; past it, `choiceCount` and `query`. */
export const INLINE_CHOICE_LIMIT = 10

/** Shorter than this, a scrubber would mangle ordinary text. */
const SCRUB_MINIMUM_LENGTH = 4

const SECRET_AUTOCOMPLETE = new Set([
  "cc-csc",
  "cc-exp",
  "cc-exp-month",
  "cc-exp-year",
  "cc-number",
  "current-password",
  "new-password",
  "one-time-code",
])

type EntryRecord = Extract<
  AgentNodeRecord,
  { type: "entry" }
>

export type ReadableEntry = {
  context: AgentReadContext
  descriptor: AgentEntryDescriptor
  isSecret: boolean
  isShown: boolean
  placeLabels: readonly string[]
  ref: string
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

const getIsImplicitlySecret = (element: AgentElement) => {
  const autocomplete = (
    element.getAttribute("autocomplete") ?? ""
  )
    .trim()
    .toLowerCase()
    .split(/\s+/)

  return (
    element.getAttribute("type")?.toLowerCase() ===
      "password" ||
    autocomplete.some((token) =>
      SECRET_AUTOCOMPLETE.has(token),
    )
  )
}

/**
 * Marks resolve through DOM ancestors, then up the logical parent
 * chain, so a portaled dialog under `<body>` still inherits the
 * hidden region its owner sits in.
 */
const getMarks = (record: EntryRecord) => {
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
}

/** Outermost first. */
const getPlaces = (record: EntryRecord) =>
  getAncestry(record)
    .slice(1)
    .flatMap((one) => (one.type === "place" ? [one] : []))
    .reverse()

const getRow = (record: EntryRecord) =>
  getAncestry(record)
    .slice(1)
    .find((one) => one.type === "row")

const getLabel = (descriptor: AgentEntryDescriptor) =>
  (descriptor.label ?? descriptor.getLabel?.() ?? "").trim()

/**
 * Step 1: which entries exist for an agent at all. Everything after
 * this works only from the list it returns.
 */
export const selectReadableEntries = (
  nodes: readonly AgentNodeRecord[],
  canRead: (entry: AgentReadContext) => boolean,
  state: ProjectionState,
): ReadableEntry[] =>
  nodes.flatMap((record) => {
    if (record.type !== "entry") {
      return []
    }

    const { isHidden, isSecret } = getMarks(record)

    // Remembered before anything is dropped, so the scrubber knows a
    // hidden or unread secret too, and keeps knowing it after the
    // field is cleared.
    if (isSecret) {
      for (const value of toSecretStrings(
        record.descriptor.read?.(),
      )) {
        state.secretHistory.add(value)
      }
    }

    if (isHidden) {
      return []
    }

    const places = getPlaces(record)

    const placeLabels = places.map((place) =>
      place.descriptor.label.trim(),
    )

    const row = getRow(record)

    const rowLabel =
      row?.type === "row"
        ? row.descriptor.rowLabel?.trim()
        : undefined

    const context: AgentReadContext = {
      component: record.descriptor.component,
      kind: record.descriptor.kind,
      label: getLabel(record.descriptor),
      place: placeLabels.join(" > "),
      ref: record.ref,
      ...(rowLabel ? { row: rowLabel } : {}),
      ...(row?.type === "row"
        ? { rowKey: row.descriptor.rowKey }
        : {}),
    }

    if (!canRead(context)) {
      return []
    }

    return [
      {
        context,
        descriptor: record.descriptor,
        isSecret,
        isShown: places.every(
          (place) =>
            place.type !== "place" ||
            place.descriptor.getIsShown?.() !== false,
        ),
        placeLabels,
        ref: record.ref,
      },
    ]
  })

const getIsEmpty = (value: unknown) =>
  value === undefined ||
  value === null ||
  value === "" ||
  (Array.isArray(value) && value.length === 0)

/** The strings a secret value would show up as in text. */
const toSecretStrings = (value: unknown): string[] =>
  Array.isArray(value)
    ? value.flatMap(toSecretStrings)
    : typeof value === "string" || typeof value === "number"
      ? [String(value)]
      : []

const toOutputChoice = (
  choice: AgentChoice,
): AgentOutputChoice => ({
  label: choice.label,
  value: choice.value,
  ...(choice.isDisabled ? { isDisabled: true } : {}),
})

/** The verbs a kind offers. Advisory until `act` exists. */
const getActions = (
  descriptor: AgentEntryDescriptor,
): readonly string[] => {
  if (
    descriptor.getIsDisabled?.() === true ||
    descriptor.getIsReadOnly?.() === true
  ) {
    return []
  }

  const byKind: Record<AgentKind, readonly string[]> = {
    button: ["press"],
    checkbox: ["setChecked", "toggle"],
    link: ["press"],
    multiplePicker: ["open", "close", "toggle", "setValue"],
    number: ["setValue"],
    option: ["press"],
    singlePicker: descriptor.isClearable
      ? ["setValue", "clear"]
      : ["setValue"],
    status: descriptor.isMovable
      ? ["transitionTo", "reset"]
      : [],
    text: ["setValue", "clear"],
    visibility: descriptor.hasOpener
      ? ["open", "close", "toggle"]
      : ["close"],
    visibilityGroup: ["open", "close", "toggle"],
  }

  return byKind[descriptor.kind]
}

/** The choices an agent may see: the hidden ones are gone. */
export const getVisibleChoices = (entry: ReadableEntry) =>
  entry.isSecret
    ? []
    : (entry.descriptor.getChoices?.() ?? []).filter(
        (choice) => !choice.isHidden,
      )

export type ProjectionState = {
  /** Every value a secret has held while this bridge read it. Never emitted. */
  secretHistory: Set<string>
}

export type ProjectOptions = {
  choices?: readonly AgentChoice[]
  choiceCount?: number
  isPlaceShown: boolean
}

/** Steps 2 to 5 for one entry. */
export const projectEntry = (
  entry: ReadableEntry,
  { choices, choiceCount, isPlaceShown }: ProjectOptions,
): AgentSnapshotEntry => {
  const { descriptor } = entry

  const raw = descriptor.read?.()

  const allChoices = descriptor.getChoices?.() ?? []

  const hiddenValues = new Set(
    allChoices
      .filter((choice) => choice.isHidden)
      .map((choice) => choice.value),
  )

  const isValueWithheld =
    !entry.isSecret &&
    toSecretStrings(raw).some((value) =>
      hiddenValues.has(value),
    )

  const visibleChoices = choices ?? getVisibleChoices(entry)

  const error = descriptor.getError?.()?.trim()

  const description = descriptor.getDescription?.()?.trim()

  const range = descriptor.getRange?.()

  const transitions = descriptor.getTransitions?.()

  const output: AgentSnapshotEntry = {
    ref: entry.ref,
    kind: descriptor.kind,
    component: descriptor.component,
    label: entry.context.label,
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
              : Array.isArray(raw)
                ? [...raw]
                : raw,
        }),
    ...(isValueWithheld ? { isValueWithheld: true } : {}),
    ...(entry.isSecret
      ? {}
      : choices !== undefined ||
          visibleChoices.length <= INLINE_CHOICE_LIMIT
        ? visibleChoices.length > 0
          ? {
              choices: visibleChoices.map(toOutputChoice),
            }
          : {}
        : { choiceCount: visibleChoices.length }),
    ...(choiceCount === undefined ? {} : { choiceCount }),
    ...(transitions
      ? {
          next: [...(transitions[String(raw)] ?? [])],
          states: Object.keys(transitions),
        }
      : {}),
    ...(range?.min === undefined ? {} : { min: range.min }),
    ...(range?.max === undefined ? {} : { max: range.max }),
    ...(range?.step === undefined
      ? {}
      : { step: range.step }),
    ...(error
      ? entry.isSecret
        ? { hasError: true }
        : { error }
      : {}),
    ...(description && !entry.isSecret
      ? { description }
      : {}),
    ...(entry.isShown ? {} : { isShown: false }),
    ...(descriptor.getIsDisabled?.() === true
      ? { isDisabled: true }
      : {}),
    ...(descriptor.getIsReadOnly?.() === true
      ? { isReadOnly: true }
      : {}),
    ...(entry.isSecret ? { isSecret: true } : {}),
    actions: getActions(descriptor),
  }

  return output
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

/** Step 6, over a whole result. */
export const scrubOutput = <Value>(
  value: Value,
  state: ProjectionState,
): Value => {
  const secrets = [...state.secretHistory]
    .filter(
      (secret) => secret.length >= SCRUB_MINIMUM_LENGTH,
    )
    // Longest first, so a secret that contains another is replaced
    // whole rather than leaving its tail behind.
    .sort((first, second) => second.length - first.length)

  if (secrets.length === 0) {
    return value
  }

  const scrub = (current: unknown): unknown => {
    if (typeof current === "string") {
      return secrets.reduce(
        (text, secret) => text.split(secret).join(REDACTED),
        current,
      )
    }

    if (Array.isArray(current)) {
      return current.map(scrub)
    }

    if (current !== null && typeof current === "object") {
      // A ref is the engine's own text and never a secret, and
      // rewriting one would break the only handle an agent has.
      return Object.fromEntries(
        Object.entries(current).map(([key, inner]) => [
          key,
          key === "ref" ? inner : scrub(inner),
        ]),
      )
    }

    return current
  }

  return scrub(value) as Value
}
