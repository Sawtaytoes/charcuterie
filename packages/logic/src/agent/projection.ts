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
 *     that shares a hidden choice's value or label is hidden with it. A
 *     value, or a choice's value, that spells text a name left out as
 *     hidden is withheld too, and the choice keeps its public label.
 *  7. **Scrub, as a backstop only**, every string the page supplies
 *     for values a secret holds or held earlier, field by field, as
 *     each is read. The engine's own strings — kinds, actions, refs,
 *     and diagnostics — are never scrubbed, so a secret that spells
 *     one cannot change it. A scrubber cannot find a three-digit PIN
 *     in someone else's text, which is why steps 3 and 4 are the rules
 *     and this is not.
 *
 *  8. **Check every string built from several pieces of page text,
 *     whole**: a place path, a diagnostic. Each piece passed steps 3
 *     and 7 alone, but two together can spell a secret (`Billing` and
 *     `Settings` make `Billing > Settings`). A check that hits withholds
 *     the string, or answers with a fixed message. It never rewrites:
 *     a rewrite is itself a change an agent can see. The engine's own
 *     strings are never checked.
 *
 * `canRead` decides first, from the page's own unscrubbed names, so a
 * secret elsewhere on the page cannot change what the policy sees.
 * Every callback result is copied inside its guard, so a getter on a
 * returned object cannot throw later, outside it.
 */

import type { AgentNodeRecord } from "./createAgentRegistry.ts"
import { agentDescriptorKeys } from "./descriptorKeys.ts"
import type { NotedName } from "./marks.ts"
import {
  captureNames,
  captureParts,
  getDomMarks,
  getHiddenTexts,
  setReadRoots,
  watchPage,
} from "./marks.ts"
import {
  noteHiddenFragments,
  notePrivateFragments,
} from "./names.ts"
import type {
  AgentChoice,
  AgentElement,
  AgentEntryDescriptor,
  AgentKind,
  AgentNode,
  AgentOutputChoice,
  AgentRange,
  AgentReadContext,
  AgentRegionDescriptor,
  AgentSnapshotEntry,
} from "./types.ts"
import {
  getHasPhrase,
  getPhraseSpans,
  getTextSpans,
  toPlainText,
} from "./words.ts"

export const REDACTED = "[redacted]"

/** Inline choices up to this many; past it, `choiceCount` and `query`. */
export const INLINE_CHOICE_LIMIT = 10

/** Shorter than this, a scrubber would mangle ordinary text. */
const SCRUB_MINIMUM_LENGTH = 4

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

/**
 * One pass's view of the secret history: what the bridge knew before
 * it, and what it adds. The additions reach the bridge only through
 * `commit`, once the pass is kept: a pass thrown away for a page
 * change may have read a value under a secret mark that no longer
 * holds, and remembering it would redact public text for good.
 */
type PassHistory = {
  add: (node: AgentNode, text: string) => void
  commit: () => void
  getOwn: (node: AgentNode) => ReadonlySet<string>
  secretHistory: ReadonlySet<string>
}

const stageHistory = (
  state: ProjectionState,
): PassHistory => {
  const secretHistory = new Set(state.secretHistory)

  const added = new Map<AgentNode, Set<string>>()

  return {
    add: (node, text) => {
      secretHistory.add(text)

      const own = added.get(node) ?? new Set()

      own.add(text)

      added.set(node, own)
    },
    commit: () => {
      for (const [node, texts] of added) {
        const own =
          state.secretHistoryByNode.get(node) ?? new Set()

        for (const text of texts) {
          state.secretHistory.add(text)

          own.add(text)
        }

        state.secretHistoryByNode.set(node, own)
      }
    },
    getOwn: (node) =>
      new Set([
        ...(state.secretHistoryByNode.get(node) ?? []),
        ...(added.get(node) ?? []),
      ]),
    secretHistory,
  }
}

/** What one read pass knows; every field is already safe to emit. */
export type ReadableEntry = {
  choices: readonly AgentOutputChoice[]
  component: string
  /** The safe, scrubbed names: what matching and output use. */
  context: AgentReadContext
  description?: string
  error?: string
  hasError: boolean
  /** The value spells text a name left out as hidden, so it is withheld. */
  hasHiddenTextInValue: boolean
  hasOpener: boolean
  hasReadFailure: boolean
  hiddenChoiceValues: ReadonlySet<string>
  /** `getChoices` threw, so any value might be a hidden choice. */
  isChoiceListUnknown: boolean
  isClearable: boolean
  isDisabled: boolean
  isMovable: boolean
  isNameWithheld: boolean
  /**
   * Some places sit below an owner whose value no output shows, so they
   * are left out, and `context.place` keeps the ones above.
   */
  isPlacePartlyWithheld: boolean
  /**
   * The place path is withheld, so `context.place` is "": whole, it
   * held a secret or hidden text, or every place in it sits below an
   * owner whose value no output shows.
   */
  isPlaceWithheld: boolean
  isReadOnly: boolean
  /** The row's name is withheld, so `context.row` is left out. */
  isRowWithheld: boolean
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

/**
 * One projection pass's reads of node callbacks that many entries
 * share: each node's `getElement`, and each place's `getIsShown`. Each
 * runs at most once per pass, so a callback that changes its answer
 * between calls cannot give one check one answer and the next another.
 * A callback that threw throws again for every entry that asks.
 *
 * Each entry's descriptor fields are read through the pass's own
 * **view** of it, too: a copy of every field, taken right after its
 * `getElement`. A composite reads its parts' marks in that call and
 * merges its fields from them, so the copy holds the fields of this
 * pass's answer, and nothing a later callback does can change it.
 */
type PassReader = {
  getElement: (
    record: AgentNodeRecord,
  ) => AgentElement | null
  getIsShown: (record: AgentNodeRecord) => boolean
  /** The DOM marks around a node's element; `null` with no element. */
  getMarks: (
    record: AgentNodeRecord,
  ) => ReturnType<typeof getDomMarks> | null
  /** A place's label, trimmed, in both forms: see `PlaceLabel`. */
  getPlaceLabel: (record: AgentNodeRecord) => PlaceLabel
  /**
   * Keeps the hidden text inside a node's element, once a pass, with
   * no page callback but the `getElement` the pass reads anyway. An
   * element that cannot be read gives nothing: what sits under it is
   * withheld for that already.
   */
  noteHiddenFragments: (record: AgentNodeRecord) => void
  /**
   * Notes a masked place's element for the rest of the pass. Output
   * whose own sources outside its control sit inside one is withheld
   * when the pass finishes, once every masked place is known. An
   * element that cannot be read gives nothing, as for
   * `noteHiddenFragments`.
   */
  noteMasked: (record: AgentNodeRecord) => void
  /** Whether an element is a masked place's, as noted so far. */
  getIsMaskedPlace: (element: AgentElement) => boolean
  /**
   * Keeps all of the text of a secret entry's tracked description and
   * error private, with no page callback: see `notePrivateFragments`.
   */
  notePrivateParts: (record: AgentNodeRecord) => void
  getRow: (record: AgentNodeRecord) => RowRead
  getView: (record: EntryRecord) => AgentEntryDescriptor
}

type RowRead = {
  /** The row asked for its name to be checked like a place's label. */
  isLabelChecked?: true
  rowKey: string
  rowLabel?: string
}

/**
 * A place's label: `text`, as its callback returned it, which output
 * shows, and `page`, the name as the page gives it, private text
 * included, which only `canRead` sees. A label that is the text of a
 * name the callback read, such as a tab's, takes that name's page form;
 * any other label is its own page form. A label whose callback read a
 * withheld name is withheld whole (`isWithheld`): its `text` is `""`,
 * and its `page` is that name's.
 */
type PlaceLabel = {
  isWithheld: boolean
  /** See `NamedText`. */
  maskSources: readonly AgentElement[]
  page: string
  text: string
}

const NO_PLACE_LABEL: PlaceLabel = {
  isWithheld: false,
  maskSources: [],
  page: "",
  text: "",
}

/**
 * What a callback that may read names gave: see `toNamedText`.
 * `maskSources` are the elements every name it read depends on lying
 * outside a masked place: see `NotedName` in `marks.ts`.
 */
type NamedText = PlaceLabel

/**
 * What a callback that may read names gave: its text, unless a name it
 * read is withheld, and the page form of that text, from the same call.
 * The last name read whose text it is decides the page form, an empty
 * one included: a name whose every word is private shows as `""`, and
 * the policy still sees the page's name.
 */
const toNamedText = (
  names: readonly NotedName[],
  text: string,
): NamedText => {
  const read = [...names].reverse()

  const maskSources = names.flatMap(
    (name) => name.maskSources,
  )

  const withheld = read.find((name) => name.isWithheld)

  if (withheld) {
    return {
      isWithheld: true,
      maskSources,
      page: withheld.pageText,
      text: "",
    }
  }

  const named = read.find((name) => name.text === text)

  return {
    isWithheld: false,
    maskSources,
    page: named ? named.pageText : text,
    text,
  }
}

/** A place's label, and the page form of the name it is, if any. */
const readPlaceLabel = (
  record: AgentNodeRecord,
): PlaceLabel => {
  if (record.type !== "place") {
    return NO_PLACE_LABEL
  }

  const { names, value: text } = captureNames(() =>
    String(record.descriptor.label).trim(),
  )

  return toNamedText(names, text)
}

/**
 * Every field of a descriptor but `getElement`, which the pass has
 * already read, each read once. A callback keeps the
 * descriptor as its receiver, so a class whose methods use `this`, or
 * private fields, reads as it would called on the descriptor itself. A
 * field whose getter throws throws again wherever the pass reads it,
 * inside that read's guard.
 */
const copyDescriptor = (
  descriptor: AgentEntryDescriptor,
): AgentEntryDescriptor => {
  const view = {}

  for (const key of agentDescriptorKeys) {
    if (key === "getElement") {
      continue
    }

    const field = attempt((): unknown => {
      const value: unknown = descriptor[key]

      return typeof value === "function"
        ? Function.prototype.bind.call(value, descriptor)
        : value
    })

    Object.defineProperty(view, key, {
      enumerable: true,
      get: () => {
        if (!field.isOk) {
          throw new Error("field failed")
        }

        return field.value
      },
    })
  }

  return view as AgentEntryDescriptor
}

const createPassReader = (
  rootReads: ReadonlyMap<
    AgentNodeRecord,
    Attempt<readonly ShadowRoot[]>
  >,
): PassReader => {
  const elements = new Map<
    AgentNodeRecord,
    Attempt<AgentElement | null>
  >()

  const shown = new Map<AgentNodeRecord, Attempt<boolean>>()

  const maskedPlaces = new Set<AgentElement>()

  const placeLabels = new Map<
    AgentNodeRecord,
    Attempt<PlaceLabel>
  >()

  const rows = new Map<AgentNodeRecord, Attempt<RowRead>>()

  const views = new Map<EntryRecord, AgentEntryDescriptor>()

  const fragments = new Map<
    AgentNodeRecord,
    Attempt<void>
  >()

  const marks = new Map<
    AgentNodeRecord,
    Attempt<ReturnType<typeof getDomMarks> | null>
  >()

  const readOnce = <Value>(
    cache: Map<AgentNodeRecord, Attempt<Value>>,
    record: AgentNodeRecord,
    read: () => Value,
  ): Value => {
    const cached = cache.get(record) ?? attempt(read)

    cache.set(record, cached)

    if (!cached.isOk) {
      throw new Error("callback failed")
    }

    return cached.value
  }

  // The tracked parts each entry's `getElement` noted, its
  // contributing controls' included.
  const parts = new Map<AgentNodeRecord, AgentElement[]>()

  const getElement = (record: AgentNodeRecord) =>
    readOnce(elements, record, () => {
      const sink: AgentElement[] = []

      parts.set(record, sink)

      return captureParts(
        sink,
        () => record.descriptor.getElement?.() ?? null,
      )
    })

  const getView = (record: EntryRecord) => {
    const known = views.get(record)

    if (known) {
      return known
    }

    // The element first, then every field at once, with no page
    // callback between them: the fields are this call's merge.
    attempt(() => getElement(record))

    const view = copyDescriptor(record.descriptor)

    views.set(record, view)

    return view
  }

  return {
    getElement,
    getIsShown: (record) =>
      readOnce(
        shown,
        record,
        () =>
          record.type !== "place" ||
          record.descriptor.getIsShown?.() !== false,
      ),
    getMarks: (record) =>
      readOnce(marks, record, () => {
        // An entry above another, such as the `Tabs` that owns a
        // panel, is read whole first: its element, then its fields,
        // with no page callback between them.
        if (record.type === "entry") {
          getView(record)
        }

        // A region above whose roots could not be read withholds
        // everything under it: a slot it hides might render this.
        if (
          getAncestry(record).some(
            (one) => rootReads.get(one)?.isOk === false,
          )
        ) {
          throw new Error("roots failed")
        }

        const element = getElement(record)

        if (element === null) {
          return null
        }

        return getDomMarks(element)
      }),
    getPlaceLabel: (record) =>
      readOnce(placeLabels, record, () =>
        readPlaceLabel(record),
      ),
    noteHiddenFragments: (record) => {
      try {
        readOnce(fragments, record, () => {
          noteHiddenFragments(getElement(record))
        })
      } catch {
        // Nothing to keep: see `PassReader`.
      }
    },
    noteMasked: (record) => {
      try {
        const element = getElement(record)

        if (element) {
          maskedPlaces.add(element)
        }
      } catch {
        // Nothing to keep: see `PassReader`.
      }
    },
    getIsMaskedPlace: (element) =>
      maskedPlaces.has(element),
    notePrivateParts: (record) => {
      try {
        getElement(record)
      } catch {
        // Its parts were still noted while it ran.
      }

      for (const part of parts.get(record) ?? []) {
        notePrivateFragments(part)
      }
    },
    getRow: (record) =>
      readOnce(rows, record, () => {
        if (record.type !== "row") {
          return { rowKey: "" }
        }

        const { isLabelChecked, rowKey, rowLabel } =
          record.descriptor

        return {
          ...(isLabelChecked === true
            ? { isLabelChecked: true as const }
            : {}),
          rowKey: String(rowKey),
          ...(typeof rowLabel === "string" &&
          rowLabel.trim()
            ? { rowLabel: rowLabel.trim() }
            : {}),
        }
      }),
    getView,
  }
}

const DOCUMENT_FRAGMENT_NODE = 11

/**
 * A region's closed roots, copied. Anything in the list that is not a
 * shadow root breaks the contract, so it throws, as a failed call does.
 */
const readShadowRoots = (
  descriptor: AgentRegionDescriptor,
): readonly ShadowRoot[] =>
  Array.from(
    descriptor.getShadowRoots?.() ?? [],
    (root) => {
      const value: unknown = root

      if (
        typeof value !== "object" ||
        value === null ||
        (value as { nodeType?: unknown }).nodeType !==
          DOCUMENT_FRAGMENT_NODE ||
        !("host" in value)
      ) {
        throw new Error("not a shadow root")
      }

      return root
    },
  )

/**
 * Marks resolve through DOM ancestors, then up the logical parent
 * chain, so a portaled dialog under `<body>` still inherits the
 * hidden region its owner sits in. Any callback that throws here
 * makes the whole read fail, and the caller drops the entry.
 */
const readMarks = (record: EntryRecord, pass: PassReader) =>
  attempt(() => {
    const ancestry = getAncestry(record)

    // Each element's marks once a pass, for every entry under it.
    const domMarks = ancestry.map((one) =>
      pass.getMarks(one),
    )

    const isHidden = ancestry.some(
      (one, index) =>
        one.marks.isHidden === true ||
        domMarks[index]?.isHidden === true,
    )

    const isSecret =
      pass.getView(record).isSecret === true ||
      ancestry.some(
        (one, index) =>
          one.marks.isSecret === true ||
          domMarks[index]?.isSecret === true,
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

export type TextGuard = {
  /**
   * A string built from several pieces of page text holds a secret, of
   * the length the scrubber knows, or hidden text as whole words.
   *
   * `engineSpans` are where the engine's own pieces of `text` sit,
   * such as refs. A match that lies wholly inside one is not counted,
   * so a secret that spells a ref cannot change the answer. A match
   * that reaches into page text is counted, even where the same
   * secret also sits inside engine text.
   */
  isUnsafe: (
    text: string,
    engineSpans?: readonly (readonly [number, number])[],
  ) => boolean
  /**
   * A computed name holds any secret, of any length and any
   * characters, or hidden text as whole words.
   */
  isUnsafeName: (text: string) => boolean
}

const createTextGuard = (
  secretHistory: ReadonlySet<string>,
  hiddenPhrases: ReadonlySet<string>,
): TextGuard => {
  const allSecrets = [...secretHistory].filter(
    (secret) => secret.trim() !== "",
  )

  const longSecrets = allSecrets.filter(
    (secret) => secret.length >= SCRUB_MINIMUM_LENGTH,
  )

  const phrases = [...hiddenPhrases]

  const hasHiddenText = (text: string) =>
    phrases.some((phrase) => getHasPhrase(text, phrase))

  return {
    isUnsafe: (text, engineSpans = []) => {
      const isOutsideEngine = ([start, end]: readonly [
        number,
        number,
      ]) =>
        !engineSpans.some(
          ([engineStart, engineEnd]) =>
            engineStart <= start && end <= engineEnd,
        )

      return (
        longSecrets.some((secret) =>
          getTextSpans(text, secret).some(isOutsideEngine),
        ) ||
        phrases.some((phrase) =>
          getPhraseSpans(text, phrase).some(
            isOutsideEngine,
          ),
        )
      )
    },
    isUnsafeName: (text) =>
      allSecrets.some((secret) => text.includes(secret)) ||
      hasHiddenText(text),
  }
}

/** Every string inside a wire value, scrubbed. */
const scrubValue = (
  value: unknown,
  scrub: (text: string) => string,
): unknown =>
  typeof value === "string"
    ? scrub(value)
    : Array.isArray(value)
      ? value.map((inner) => scrubValue(inner, scrub))
      : value

const isFiniteNumber = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value)

/**
 * The read, checked against its kind's wire shape and copied, inside
 * the guard. Anything else throws, so the caller records a read
 * failure: an object's keys, a `toString`, or a getter never reach an
 * output or run after the guard. `undefined` is no value, for every
 * kind.
 */
const toWireValue = (
  kind: AgentKind,
  value: unknown,
): unknown => {
  if (value === undefined) {
    return undefined
  }

  const isValid = (() => {
    switch (kind) {
      case "checkbox":
      case "visibility":
        return typeof value === "boolean"
      case "link":
      case "status":
      case "text":
        return typeof value === "string"
      case "singlePicker":
      case "visibilityGroup":
        return value === null || typeof value === "string"
      case "multiplePicker":
        return Array.isArray(value)
      case "number":
        return isFiniteNumber(value) || Array.isArray(value)
      default:
        return false
    }
  })()

  if (!isValid) {
    throw new Error("not the kind's wire shape")
  }

  if (!Array.isArray(value)) {
    return value
  }

  const copy: unknown[] = Array.from(value)

  const isEveryValid =
    kind === "number"
      ? copy.length === 2 && copy.every(isFiniteNumber)
      : copy.every((inner) => typeof inner === "string")

  if (!isEveryValid) {
    throw new Error("not the kind's wire shape")
  }

  return copy
}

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
  /** Read once, here; `undefined` when the entry's choices are never read. */
  choices: Attempt<AgentChoice[]> | undefined
  /**
   * The names its element and its choices read, so the pass can
   * withhold a choice whose name depends on a masked place.
   */
  choiceNames: readonly NotedName[]
  isHidden: boolean
  isSecret: boolean
  name: Attempt<NameRead>
  record: EntryRecord
  value: Attempt<unknown>
}

/** An entry classified, before its name is read: see `readPass`. */
type Unnamed = Omit<Classified, "name">

/**
 * Pass one, for one entry: whether it is hidden or secret, and the text
 * no output may hold. Every entry is classified, hidden ones too, and
 * its secrets are remembered before anything is dropped, so the
 * scrubber knows a hidden or unread secret too, and keeps knowing it
 * after the field is cleared. The scrubber and the guard are built
 * once every entry is classified.
 */
const classifyEntry = (
  record: EntryRecord,
  history: PassHistory,
  pass: PassReader,
  hiddenPhrases: Set<string>,
): Unnamed => {
  // Before any other callback of this entry or its places, so
  // nothing runs between its element and its fields. A composite may
  // name its choices here, as `Accordion` does.
  const { names: viewNames, value: descriptor } =
    captureNames(() => pass.getView(record))

  const marks = readMarks(record, pass)

  // Marks that cannot be read are treated as both: dropped, and
  // remembered as a secret.
  const isHidden = !marks.isOk || marks.value.isHidden

  const isSecret = !marks.isOk || marks.value.isSecret

  const value = attempt(() =>
    toWireValue(descriptor.kind, descriptor.read?.()),
  )

  if (isSecret && value.isOk) {
    for (const text of toSecretStrings(value.value)) {
      history.add(record.node, text)
    }
  }

  // A secret's tracked description and error are never read, so all of
  // their text is private: free text elsewhere that spells it is
  // withheld.
  if (isSecret) {
    pass.notePrivateParts(record)
  }

  // Read once, for every use: a list that changed between two calls
  // could show a choice that one call hid. A secret's are never read.
  const { names: listNames, value: choices } = captureNames(
    () =>
      isHidden || !isSecret
        ? attempt(() =>
            copyChoices(descriptor.getChoices?.() ?? []),
          )
        : undefined,
  )

  // A secret's choices are never read, and a list that failed may
  // have read only some names, so the names they would read from the
  // entry's element, such as each tab's, leave no hidden text behind.
  // Its hidden text is kept from the element instead, so a value
  // elsewhere that spells it is withheld.
  if (!isHidden && choices?.isOk !== true) {
    pass.noteHiddenFragments(record)
  }

  // Hidden text a computed name must not quote: everything in a
  // hidden entry, its name included, including one whose marks could
  // not be read, and the hidden choices of the rest.
  for (const choice of choices?.isOk ? choices.value : []) {
    if (isHidden || choice.isHidden) {
      hiddenPhrases.add(choice.label)

      hiddenPhrases.add(choice.value)
    }
  }

  if (isHidden && value.isOk) {
    for (const text of toSecretStrings(value.value)) {
      hiddenPhrases.add(text)
    }
  }

  return {
    choiceNames: [...viewNames, ...listNames],
    choices,
    isHidden,
    isSecret,
    record,
    value,
  }
}

/**
 * An entry's name: an owner's right after it is classified, and a
 * leaf's once every masked place is known (see `readPass`). A hidden
 * entry's name is hidden text a computed name must not quote.
 */
const nameEntry = (
  entry: Unnamed,
  pass: PassReader,
  hiddenPhrases: Set<string>,
): Classified => {
  const name = readName(pass.getView(entry.record), () =>
    pass.getElement(entry.record),
  )

  if (entry.isHidden && name.isOk) {
    for (const text of [
      name.value.text,
      name.value.pageText,
    ]) {
      if (text) {
        hiddenPhrases.add(text)
      }
    }
  }

  return { ...entry, name }
}

/** What decides whether an output may show an entry's value, from pass one. */
const toValueFacts = ({
  choices: classifiedChoices,
  isSecret,
  value,
}: Unnamed): ValueFacts => {
  const choices =
    isSecret || classifiedChoices === undefined
      ? ({ isOk: true, value: [] } as const)
      : classifiedChoices

  return {
    hiddenChoiceValues: splitChoices(
      choices.isOk ? choices.value : [],
    ).hiddenValues,
    isChoiceListUnknown: !choices.isOk,
    isSecret,
    value,
  }
}

type NameRead = {
  isComputed: boolean
  /**
   * A name the callback read points at a source that is not its own,
   * or an own source of it sits in a region it is not in, so no output
   * shows any of it: see `names.ts`.
   */
  isWithheld: boolean
  /** See `NamedText`. */
  maskSources: readonly AgentElement[]
  /**
   * The name as the page gives it, for `canRead` alone: the same, but
   * with private text in it.
   */
  pageText: string
  text: string
}

const readName = (
  descriptor: AgentEntryDescriptor,
  getOwnElement: () => AgentElement | null,
) =>
  attempt((): NameRead => {
    const label = descriptor.label?.trim()

    if (label) {
      return {
        isComputed: false,
        isWithheld: false,
        maskSources: [],
        pageText: label,
        text: label,
      }
    }

    // Every name the callback read, in this one call: the page's
    // form of the name for `canRead`, and the agent's form for output,
    // come from the same pass.
    const { names, value } = captureNames(() =>
      descriptor.getLabel?.(),
    )

    const named = toNamedText(names, (value ?? "").trim())

    const element = getOwnElement()

    // A name the element took from its own `<label>` text is its
    // author's label, as `label` is, so a secret typed elsewhere
    // cannot blank it; any other computed name is checked against
    // every secret.
    const own = [...names]
      .reverse()
      .find((name) => name.element === element)

    return {
      isComputed: !(
        !named.isWithheld &&
        own !== undefined &&
        own.text === named.text &&
        own.isFromLabels
      ),
      isWithheld: named.isWithheld,
      maskSources: named.maskSources,
      pageText: named.page,
      text: named.text,
    }
  })

/**
 * Choices with hidden policy applied to every value and every label a
 * hidden one uses: a visible choice that repeats a hidden choice's
 * label would print it.
 */
const splitChoices = (choices: readonly AgentChoice[]) => {
  const hidden = choices.filter((choice) => choice.isHidden)

  const hiddenLabels = new Set(
    hidden.map((choice) => choice.label),
  )

  // A visible alias of a hidden label is hidden too, so its value is
  // withheld when it is selected, as a hidden choice's value is.
  const hiddenValues = new Set(
    choices
      .filter(
        (choice) =>
          choice.isHidden || hiddenLabels.has(choice.label),
      )
      .map((choice) => choice.value),
  )

  return {
    hiddenValues,
    visible: choices.filter(
      (choice) => !hiddenValues.has(choice.value),
    ),
  }
}

type Fixed = {
  component: string
  hasOpener: boolean
  isClearable: boolean
  isMovable: boolean
  kind: AgentKind
}

/** What decides whether an output may show an entry's value. */
type ValueFacts = {
  hiddenChoiceValues: ReadonlySet<string>
  /** `getChoices` threw, so any value might be a hidden choice. */
  isChoiceListUnknown: boolean
  isSecret: boolean
  value: Attempt<unknown>
}

/**
 * An entry pass two kept, with every callback read, before the text
 * guard and the scrubber, which need every entry classified first.
 */
type Draft = ValueFacts & {
  /** See `Classified`. */
  choiceNames: readonly NotedName[]
  choices: readonly AgentChoice[]
  description: Attempt<string | undefined>
  /** See `NamedText`. */
  descriptionMasks: readonly AgentElement[]
  errorText: Attempt<string | undefined>
  /** See `NamedText`. */
  errorMasks: readonly AgentElement[]
  fixed: Fixed
  hasError: Attempt<boolean>
  hasReadFailure: boolean
  isDisabled: Attempt<boolean>
  isPlaceMasked: boolean
  isReadOnly: Attempt<boolean>
  isShown: Attempt<boolean>
  name: NameRead
  range: Attempt<AgentRange | undefined>
  record: EntryRecord
  row: RowRead | undefined
  /** The places above any masking owner, unscrubbed, from the top down. */
  shownPlaces: readonly PlaceLabel[]
  transitions: Attempt<
    ReturnType<typeof copyTransitions> | undefined
  >
}

/**
 * Pass two, for one entry pass one did not hide: places, rows, policy,
 * and content, each read once. It runs in depth order, an owner's
 * right after its pass one, so an owner's callbacks all finish before
 * any callback of an entry under it starts. It decides whether the entry
 * is kept, which needs no text guard: `canRead` sees the page's own
 * names, and an owned entry sees what became of its owner.
 */
const readEntry = (
  {
    choiceNames,
    choices: classifiedChoices,
    isSecret,
    name,
    record,
    value,
  }: Classified,
  {
    canRead,
    owners,
    pass,
  }: {
    /** The app's policy; `undefined` for the default, which reads all. */
    canRead:
      | ((entry: AgentReadContext) => boolean)
      | undefined
    /** Every entry already read in this pass and kept, by record. */
    owners: ReadonlyMap<EntryRecord, Draft>
    pass: PassReader
  },
): Draft | null => {
  // This pass's view, taken in pass one: nothing `canRead` does can
  // change the fields read after it returns.
  const descriptor = pass.getView(record)

  const fixed = attempt((): Fixed => {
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

  const ancestry = getAncestry(record).slice(1)

  // An entry above this one **owns** the places between them, such as
  // a `Tabs` and its panels. An owner that was not kept, because it is
  // hidden, refused, or unreadable, takes everything under it along,
  // as a hidden region would.
  const ownerReads = ancestry.flatMap((one, index) =>
    one.type === "entry"
      ? [{ index, read: owners.get(one) }]
      : [],
  )

  if (ownerReads.some(({ read }) => read === undefined)) {
    return null
  }

  // Whether an owned place is shown, and its name, tell its owner's
  // value. Below the highest owner whose value no output shows, they
  // are left out.
  const maskedBelow = Math.max(
    -1,
    ...ownerReads.flatMap(({ index, read }) =>
      read && getIsValueUnshown(read) ? [index] : [],
    ),
  )

  const isPlaceMasked = ancestry
    .slice(0, Math.max(0, maskedBelow))
    .some((one) => one.type === "place")

  // The places' labels, unscrubbed, in both forms, from the top down.
  // A masked place's name is read only for an app's own policy: under
  // the default one, whether its label can be read must not decide
  // whether the entry is shown, since a label that fails for one panel
  // and not another would tell which is open.
  const readPlaces = (isMasked: boolean) =>
    attempt(() =>
      ancestry
        .flatMap((one, index) =>
          one.type === "place" &&
          index < maskedBelow === isMasked
            ? [pass.getPlaceLabel(one)]
            : [],
        )
        .reverse(),
    )

  // A place with no name, such as a tab whose text is all hidden, adds
  // nothing to the path.
  const toPath = (
    places: readonly PlaceLabel[],
    form: keyof PlaceLabel,
  ) =>
    places
      .map((place) => place[form])
      .filter((label) => label !== "")

  const shownPlaces = readPlaces(false)

  const maskedPlaces =
    canRead && isPlaceMasked
      ? readPlaces(true)
      : ({ isOk: true, value: [] } as const)

  const row = attempt(() => {
    const found = ancestry.find((one) => one.type === "row")

    return found ? pass.getRow(found) : undefined
  })

  if (
    !fixed.isOk ||
    !name.isOk ||
    !shownPlaces.isOk ||
    !maskedPlaces.isOk ||
    !row.isOk
  ) {
    return null
  }

  // The policy decides first, from the page's own names. A scrubbed
  // name would let a secret elsewhere on the page change what the
  // policy sees, and turn a denial into an allow.
  const policyContext: AgentReadContext = {
    component: fixed.value.component,
    kind: fixed.value.kind,
    // The page's own name: a name with private text left out would let
    // a secret region elsewhere change what the policy sees.
    label: name.value.pageText,
    // The page's own place names, so a secret elsewhere cannot change
    // them either. Masked places sit below the shown ones.
    place: toPath(
      [...shownPlaces.value, ...maskedPlaces.value],
      "page",
    ).join(" > "),
    ref: record.ref,
    ...(row.value?.rowLabel
      ? { row: row.value.rowLabel }
      : {}),
    ...(row.value ? { rowKey: row.value.rowKey } : {}),
  }

  // A policy that throws has not said yes.
  const isReadable = attempt(
    () => !canRead || canRead(policyContext),
  )

  if (!isReadable.isOk || isReadable.value !== true) {
    return null
  }

  // A masked place counts as shown, and its `getIsShown` is not read.
  const isShown = attempt(() =>
    ancestry.every(
      (one, index) =>
        index < maskedBelow || pass.getIsShown(one),
    ),
  )

  const choices =
    isSecret || classifiedChoices === undefined
      ? ({ isOk: true, value: [] } as const)
      : classifiedChoices

  const { hiddenValues, visible } = splitChoices(
    choices.isOk ? choices.value : [],
  )

  // A secret's error is a fact: `getHasError`, or the presence of
  // text that is then dropped. Never the text. The names each text
  // read are kept, so the pass can withhold it once every masked place
  // is known.
  const { names: errorNames, value: errorText } =
    captureNames(() =>
      isSecret
        ? ({ isOk: true, value: undefined } as const)
        : attempt(
            () =>
              String(
                descriptor.getError?.() ?? "",
              ).trim() || undefined,
          ),
    )

  // A secret says only `getHasError`. Its `getError` is never called.
  const hasError = isSecret
    ? attempt(() => descriptor.getHasError?.() === true)
    : ({
        isOk: true,
        value:
          errorText.isOk && errorText.value !== undefined,
      } as const)

  const { names: descriptionNames, value: description } =
    captureNames(() =>
      isSecret
        ? ({ isOk: true, value: undefined } as const)
        : attempt(
            () =>
              String(
                descriptor.getDescription?.() ?? "",
              ).trim() || undefined,
          ),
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
    choiceNames,
    choices: visible,
    description,
    descriptionMasks: descriptionNames.flatMap(
      (one) => one.maskSources,
    ),
    errorMasks: errorNames.flatMap(
      (one) => one.maskSources,
    ),
    errorText,
    fixed: fixed.value,
    hasError,
    hasReadFailure: reads.some((read) => !read.isOk),
    hiddenChoiceValues: hiddenValues,
    isChoiceListUnknown: !choices.isOk,
    isDisabled,
    isPlaceMasked,
    isReadOnly,
    isSecret,
    isShown,
    name: name.value,
    range,
    record,
    row: row.value,
    shownPlaces: shownPlaces.value,
    transitions,
    value,
  }
}

/**
 * Hidden text a name left out, spelled by `text` as whole words or as
 * all of it: see `getHasPhrase`. Compared in plain text.
 */
const getHasHiddenText = (
  text: string,
  hiddenTexts: readonly string[],
) =>
  hiddenTexts.some((hidden) => getHasPhrase(text, hidden))

/**
 * Pass three, once every entry is classified and every name read:
 * names, places, and content made safe with the pass's whole text
 * guard and scrubber, and with every masked place known.
 *
 * **Masks.** A name, place label, description, error, or choice label
 * whose own source outside its control sits inside a masked place is
 * withheld here, not while it is read: a place masked by an owner read
 * later in the pass then changes nothing an earlier read sampled, and
 * every callback still runs once.
 *
 * **Private echoes.** Each read keeps the private text it left out:
 * text under `data-agent-secret` or `data-agent-hidden`, and all of a
 * secret entry's tracked description and error. A value, a choice's
 * value or label, a description, an error, or a place label that
 * spells any of it, as whole words or as all of it, is withheld, and
 * the public name stays. A choice keyed `private-record` whose name is
 * `General` plus a hidden `private-record` shows `General` only. The
 * text guard checks computed names and the joined place path against
 * the same text. Plain text a name declined to borrow is not private,
 * and blanks nothing. A backstop, as the scrubber is: it catches only
 * text the page repeats as whole words or as all of it.
 */
const finishEntry = (
  draft: Draft,
  {
    getIsMasked,
    guard,
    hiddenTexts,
    history,
    scrub,
  }: {
    /** Whether any of these sources sits inside a masked place. */
    getIsMasked: (
      sources: readonly AgentElement[],
    ) => boolean
    guard: TextGuard
    hiddenTexts: readonly string[]
    history: PassHistory
    scrub: (text: string) => string
  },
): ReadableEntry => {
  const {
    fixed,
    isSecret,
    name,
    range,
    record,
    row,
    transitions,
    value,
  } = draft

  // Free text that depends on a masked place, or spells private text,
  // is left out. An error's presence stays: `hasError` is a fact.
  const keepText = (
    text: Attempt<string | undefined>,
    masks: readonly AgentElement[],
  ): Attempt<string | undefined> =>
    text.isOk &&
    text.value !== undefined &&
    (getIsMasked(masks) ||
      getHasHiddenText(text.value, hiddenTexts))
      ? { isOk: true, value: undefined }
      : text

  const description = keepText(
    draft.description,
    draft.descriptionMasks,
  )

  const errorText = keepText(
    draft.errorText,
    draft.errorMasks,
  )

  const ownSecrets = [...history.getOwn(record.node)]

  const plainName = toPlainText(name.text)

  const isNameWithheld =
    name.isWithheld ||
    getIsMasked(name.maskSources) ||
    (isSecret &&
      ownSecrets.some((secret) =>
        plainName.includes(toPlainText(secret)),
      )) ||
    (name.isComputed && guard.isUnsafeName(name.text))

  // A place label that depends on a masked place, or spells private
  // text, is withheld as one whose own read withheld it.
  const shownPlaces = draft.shownPlaces.map((one) =>
    !one.isWithheld &&
    one.text !== "" &&
    (getIsMasked(one.maskSources) ||
      getHasHiddenText(one.text, hiddenTexts))
      ? { ...one, isWithheld: true, text: "" }
      : one,
  )

  // A choice label that depends on a masked place, or spells private
  // text, is withheld with its choice, as a hidden choice is: its
  // value is withheld too when it is selected.
  const maskedChoiceLabels = new Set(
    draft.choiceNames
      .filter(
        (one) =>
          one.text !== "" && getIsMasked(one.maskSources),
      )
      .map((one) => one.text),
  )

  const getIsChoiceWithheld = (choice: AgentChoice) =>
    maskedChoiceLabels.has(choice.label) ||
    getHasHiddenText(choice.label, hiddenTexts)

  const choices = draft.choices.filter(
    (choice) => !getIsChoiceWithheld(choice),
  )

  const hiddenChoiceValues =
    choices.length === draft.choices.length
      ? draft.hiddenChoiceValues
      : new Set([
          ...draft.hiddenChoiceValues,
          ...draft.choices
            .filter(getIsChoiceWithheld)
            .map((choice) => choice.value),
        ])

  // A place whose label is withheld adds nothing to the path, and the
  // path says so.
  const isPlaceLabelWithheld = shownPlaces.some(
    (one) => one.isWithheld,
  )

  // Each name was safe alone; the path is checked whole. The places
  // above a masking owner stay, so a step can still name them.
  const place = shownPlaces
    .map(({ text }) => text)
    .filter((text) => text !== "")
    .map(scrub)
    .join(" > ")

  const isPlaceUnsafe =
    place !== "" && guard.isUnsafe(place)

  // A row that checks its name is held to a place label's rules: a
  // name that spells private text the read kept, or whose scrubbed
  // text the guard finds unsafe, is withheld. A row that does not
  // check its name keeps 3.0.0's behavior, the scrub alone.
  const rowLabel = row?.rowLabel ? scrub(row.rowLabel) : ""

  const isRowWithheld =
    row?.isLabelChecked === true &&
    rowLabel !== "" &&
    (getHasHiddenText(row.rowLabel ?? "", hiddenTexts) ||
      guard.isUnsafe(rowLabel))

  const context: AgentReadContext = {
    component: scrub(fixed.component),
    kind: fixed.kind,
    label: isNameWithheld ? "" : scrub(name.text),
    place: isPlaceUnsafe ? "" : place,
    ref: record.ref,
    ...(rowLabel !== "" && !isRowWithheld
      ? { row: rowLabel }
      : {}),
    ...(row ? { rowKey: row.rowKey } : {}),
  }

  const hasHiddenTextInValue =
    !isSecret &&
    value.isOk &&
    toValueStrings(value.value).some((text) =>
      getHasHiddenText(text, hiddenTexts),
    )

  return {
    choices: choices.map((choice) => ({
      label: scrub(choice.label),
      // The published shape keeps `value` a string: a withheld one
      // reads as `REDACTED`, beside `isValueWithheld`.
      ...(getHasHiddenText(choice.value, hiddenTexts)
        ? {
            isValueWithheld: true as const,
            value: REDACTED,
          }
        : { value: scrub(choice.value) }),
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
    hasError: draft.hasError.isOk && draft.hasError.value,
    hasHiddenTextInValue,
    hasOpener: fixed.hasOpener,
    hasReadFailure: draft.hasReadFailure,
    hiddenChoiceValues,
    isChoiceListUnknown: draft.isChoiceListUnknown,
    isClearable: fixed.isClearable,
    // A state that cannot be read offers no verbs.
    isDisabled:
      !draft.isDisabled.isOk || draft.isDisabled.value,
    isMovable: fixed.isMovable,
    isNameWithheld,
    // `place` is present exactly when neither flag is set alone: a
    // partly withheld path still has places to show.
    isPlacePartlyWithheld:
      (draft.isPlaceMasked || isPlaceLabelWithheld) &&
      context.place !== "",
    isPlaceWithheld:
      isPlaceUnsafe ||
      ((draft.isPlaceMasked || isPlaceLabelWithheld) &&
        context.place === ""),
    isReadOnly:
      draft.isReadOnly.isOk && draft.isReadOnly.value,
    isRowWithheld,
    isSecret,
    isShown: draft.isShown.isOk && draft.isShown.value,
    kind: fixed.kind,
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

/** One pass, the body of `selectReadableEntries`. */
const readPass = (
  nodes: readonly AgentNodeRecord[],
  canRead:
    | ((entry: AgentReadContext) => boolean)
    | undefined,
  state: ProjectionState,
) => {
  const records = nodes.filter(
    (record): record is EntryRecord =>
      record.type === "entry",
  )

  // Before any other callback: the closed roots each region names,
  // once, for every mark and name in the pass and the checks at its
  // end.
  const rootReads = new Map(
    nodes.flatMap((record) =>
      record.type === "region"
        ? [
            [
              record,
              attempt(() =>
                readShadowRoots(record.descriptor),
              ),
            ] as const,
          ]
        : [],
    ),
  )

  setReadRoots(
    [...rootReads.values()].flatMap((read) =>
      read.isOk ? read.value : [],
    ),
  )

  const pass = createPassReader(rootReads)

  const history = stageHistory(state)

  // Owners first, so an entry above another is read whole before any
  // entry under it calls a callback, and an entry under another knows
  // what became of it. An owner is always nearer the root, so ordering
  // by depth is enough; the sort keeps mount order within a depth.
  const byDepth = records
    .map((record, index) => ({
      depth: getAncestry(record).length,
      index,
      record,
    }))
    .sort(
      (one, other) =>
        one.depth - other.depth || one.index - other.index,
    )
    .map(({ record }) => record)

  // An owner, an entry with an entry under it, is read whole, its
  // name and its policy included, before any entry under it calls a
  // callback.
  const ownerRecords = new Set(
    records.flatMap((record) =>
      getAncestry(record)
        .slice(1)
        .filter(
          (one): one is EntryRecord => one.type === "entry",
        ),
    ),
  )

  const hiddenPhrases = new Set<string>()

  const drafts = new Map<EntryRecord, Draft>()

  const read = (entry: Classified) => {
    if (entry.isHidden) {
      return
    }

    const draft = readEntry(entry, {
      canRead,
      owners: drafts,
      pass,
    })

    if (draft) {
      drafts.set(entry.record, draft)
    }
  }

  // The places under each entry, so a masking entry's are noted as
  // soon as it is read.
  const placesByEntry = new Map<
    EntryRecord,
    AgentNodeRecord[]
  >()

  for (const record of nodes) {
    if (record.type === "place") {
      for (const one of getAncestry(record)) {
        if (one.type === "entry") {
          placesByEntry.set(one, [
            ...(placesByEntry.get(one) ?? []),
            record,
          ])
        }
      }
    }
  }

  // Pass one for every entry, in depth order. An owner is named and
  // read at once. Then each place under an entry whose value no output
  // shows, or a hidden one, is masked: its label is never read under
  // the default policy, so the hidden text it would read, such as a
  // panel heading's, is kept from the place's element instead. Text
  // whose own source outside its control sits inside it is withheld
  // when the pass finishes, once every masked place is known, so a
  // place masked late changes nothing an earlier read sampled. Decided
  // from pass one, never from the policy, so what a value must not
  // spell, and what a name may say, never depends on it.
  const unnamed: Unnamed[] = []

  for (const record of byDepth) {
    const entry = classifyEntry(
      record,
      history,
      pass,
      hiddenPhrases,
    )

    if (ownerRecords.has(record)) {
      read(nameEntry(entry, pass, hiddenPhrases))
    } else {
      unnamed.push(entry)
    }

    if (
      entry.isHidden ||
      getIsValueUnshown(toValueFacts(entry))
    ) {
      for (const place of placesByEntry.get(record) ?? []) {
        pass.noteHiddenFragments(place)

        pass.noteMasked(place)
      }
    }
  }

  // Every leaf's name, then pass two, in depth order. Nothing after
  // this masks a place.
  for (const entry of unnamed) {
    read(nameEntry(entry, pass, hiddenPhrases))
  }

  const scrub = createScrubber(history.secretHistory)

  // Computed names and whole place paths are checked against the
  // private text every read kept too, not only the hidden choices and
  // hidden entries' names.
  const guard = createTextGuard(
    history.secretHistory,
    new Set([...hiddenPhrases, ...getHiddenTexts()]),
  )

  // Every masked place is known now: a name, or any free text, whose
  // own source outside its control sits in one is withheld here.
  const finishing = {
    getIsMasked: (sources: readonly AgentElement[]) =>
      sources.some(pass.getIsMaskedPlace),
    guard,
    hiddenTexts: [...getHiddenTexts()],
    history,
    scrub,
  }

  const owners = new Map<EntryRecord, ReadableEntry>()

  for (const [record, draft] of drafts) {
    owners.set(record, finishEntry(draft, finishing))
  }

  // Back in mount order.
  const entries = records.flatMap((record) => {
    const readable = owners.get(record)

    return readable ? [readable] : []
  })

  return {
    commit: history.commit,
    entries,
    guard,
  }
}

/** A pass is running, on any registry: see `selectReadableEntries`. */
let isPassRunning = false

/**
 * Steps 1 to 3: which entries exist for an agent at all, and their
 * safe view. Everything after this works only from the list it
 * returns.
 *
 * **A read started inside another read is refused**, on any registry:
 * from `canRead`, or from any descriptor callback. It returns `null`
 * and calls nothing. A nested read could change state the outer read
 * holds between two of its callbacks, such as a composite's part
 * marks, so the engine supports none.
 *
 * `hasPageChanged` says the page changed while the pass ran: in a DOM,
 * any synchronous mutation of the document; elsewhere, a mark the pass
 * sampled, for an entry, a place, a composite's anchor, or a part. The
 * caller throws such a pass away, as it does one that spans a registry
 * change, and calls `commit` only for a pass it keeps.
 */
export const selectReadableEntries = (
  nodes: readonly AgentNodeRecord[],
  canRead:
    | ((entry: AgentReadContext) => boolean)
    | undefined,
  state: ProjectionState,
): {
  commit: () => void
  entries: ReadableEntry[]
  guard: TextGuard
  hasPageChanged: boolean
} | null => {
  if (isPassRunning) {
    return null
  }

  isPassRunning = true

  try {
    const { hasPageChanged, value } = watchPage(() =>
      readPass(nodes, canRead, state),
    )

    return { ...value, hasPageChanged }
  } finally {
    isPassRunning = false
  }
}

const getIsEmpty = (value: unknown) =>
  value === undefined ||
  value === null ||
  value === "" ||
  (Array.isArray(value) && value.length === 0)

/**
 * The value is a hidden choice, or the choice list that would say so
 * could not be read. Fails closed: a list that could not be read
 * might hide the value. Compared as is, blanks included: a hidden
 * choice may be `""`.
 */
const getIsHiddenChoiceValue = (entry: ValueFacts) => {
  const raw = entry.value.isOk
    ? entry.value.value
    : undefined

  return (
    !entry.isSecret &&
    raw !== undefined &&
    (entry.isChoiceListUnknown ||
      toValueStrings(raw).some((value) =>
        entry.hiddenChoiceValues.has(value),
      ))
  )
}

/** No output shows the value: a hidden choice, or hidden text it spells. */
const getIsValueWithheld = (entry: ReadableEntry) =>
  getIsHiddenChoiceValue(entry) ||
  entry.hasHiddenTextInValue

/**
 * No output shows the entry's value **as a choice**: it is secret, a
 * hidden choice, or could not be read. A place it owns would tell
 * which choice anyway, through its name and whether it is shown. A
 * value withheld only because it spells hidden text does not count:
 * the place shows the choice's public name, never the value.
 */
const getIsValueUnshown = (entry: ValueFacts) =>
  entry.isSecret ||
  !entry.value.isOk ||
  entry.isChoiceListUnknown ||
  getIsHiddenChoiceValue(entry)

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

  const isValueWithheld = getIsValueWithheld(entry)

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
    ...(isPlaceShown && entry.isPlaceWithheld
      ? { isPlaceWithheld: true }
      : {}),
    ...(isPlaceShown && entry.isPlacePartlyWithheld
      ? { isPlacePartlyWithheld: true }
      : {}),
    ...(entry.context.row
      ? { row: entry.context.row }
      : {}),
    ...(entry.isRowWithheld ? { isRowWithheld: true } : {}),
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
