import { agentDescriptorKeys } from "../descriptorKeys.ts"
import { getDomMarks, getPassToken } from "../marks.ts"
import type {
  AgentElement,
  AgentEntryDescriptor,
  AgentKind,
} from "../types.ts"

type DescriptorKey = keyof AgentEntryDescriptor

/**
 * A field read once, with a callback bound to its source: a class
 * whose methods use `this`, or private fields, works through a live or
 * merged descriptor as it does registered directly.
 */
const readField = (
  source: AgentEntryDescriptor,
  key: DescriptorKey,
): unknown => {
  const value: unknown = source[key]

  return typeof value === "function"
    ? Function.prototype.bind.call(value, source)
    : value
}

/**
 * A descriptor whose every field reads `read()` when the engine reads
 * it — the latest-ref, field by field. Registered once, it follows
 * every render without re-registering, so its ref never changes while
 * the component stays mounted.
 */
export const createLiveDescriptor = (
  read: () => AgentEntryDescriptor,
  fixed: Partial<AgentEntryDescriptor> = {},
): AgentEntryDescriptor => {
  const live = {}

  for (const key of agentDescriptorKeys) {
    Object.defineProperty(live, key, {
      enumerable: true,
      // A fixed field is read without calling `read`.
      get: Object.hasOwn(fixed, key)
        ? () => fixed[key]
        : () => readField(read(), key),
    })
  }

  return live as AgentEntryDescriptor
}

type Fields = Partial<Record<DescriptorKey, unknown>>

/**
 * Every field but `getElement`, each read once. A getter that throws
 * throws here, and fails the whole capture.
 */
const captureFields = (
  source: AgentEntryDescriptor,
): Fields => {
  const fields: Fields = {}

  for (const key of agentDescriptorKeys) {
    if (key !== "getElement") {
      fields[key] = readField(source, key)
    }
  }

  return fields
}

type Marks = { isHidden: boolean; isSecret: boolean }

/** What a part gives when its marks cannot be read. */
const UNREADABLE_MARKS: Marks = {
  isHidden: true,
  isSecret: false,
}

/** One part, captured whole: its marks and its fields, from one moment. */
type PartCapture = { fields: Fields; marks: Marks }

/**
 * A part's own DOM marks, read where it sits, and then its fields,
 * with no page callback between them: a commit inside the part's
 * `getElement` happens before both. A part with no element — no
 * `getElement`, one that returns `null`, or one that throws — counts
 * as hidden: nothing shows it is outside a hidden region, and failing
 * closed costs a field where guessing could expose one.
 */
const capturePart = (
  part: AgentEntryDescriptor,
): PartCapture => {
  const marks = (() => {
    try {
      const getElement = readField(part, "getElement")

      const element =
        typeof getElement === "function"
          ? ((getElement() as AgentElement | null) ?? null)
          : null

      return element === null
        ? UNREADABLE_MARKS
        : getDomMarks(element)
    } catch {
      return UNREADABLE_MARKS
    }
  })()

  // A hidden part gives nothing, so its fields are never read: a
  // getter that throws there cannot fail a composite it is not in.
  return {
    fields: marks.isHidden ? {} : captureFields(part),
    marks,
  }
}

/**
 * The fields that describe a kind's value. A composite takes one from
 * a part only when its own kind uses it: a `button` composite that
 * holds a picker takes none of the picker's, and stays a button.
 */
const VALUE_FIELDS_BY_KIND: Record<
  AgentKind,
  ReadonlySet<DescriptorKey>
> = {
  button: new Set(),
  checkbox: new Set(["read"]),
  link: new Set(["read"]),
  multiplePicker: new Set(["getChoices", "read"]),
  number: new Set(["getRange", "read"]),
  option: new Set(),
  singlePicker: new Set([
    "getChoices",
    "isClearable",
    "read",
  ]),
  status: new Set(["getTransitions", "isMovable", "read"]),
  text: new Set(["read"]),
  visibility: new Set(["hasOpener", "read"]),
  visibilityGroup: new Set(["getChoices", "read"]),
}

const VALUE_FIELDS: ReadonlySet<DescriptorKey> = new Set(
  Object.values(VALUE_FIELDS_BY_KIND).flatMap((fields) => [
    ...fields,
  ]),
)

/**
 * Whether a composite of `kind` takes `key` from a part. Any field but
 * a value field, yes; a value field only when the composite's kind
 * uses it. A part's own kind does not matter: a part that registers as
 * a `button` may still give a picker composite its read and its
 * choices, as since 2.17.0. A kind the engine does not know takes no
 * value field.
 */
const getIsTakenFromPart = (
  kind: unknown,
  key: DescriptorKey,
) =>
  !VALUE_FIELDS.has(key) ||
  (Object.hasOwn(VALUE_FIELDS_BY_KIND, kind as string) &&
    VALUE_FIELDS_BY_KIND[kind as AgentKind].has(key))

/**
 * A composite's one descriptor, from captures: its own fields win, and
 * each field it leaves out comes from the first part, in the order the
 * parts first mounted, that sets it, as its kind allows (see
 * `getIsTakenFromPart`). `Picker` gives the label and the
 * read, `Listbox` the choices, and `Button` the disabled state.
 *
 * Each part's own DOM marks apply before its fields merge: a part
 * under `data-agent-hidden`, or with no element, gives nothing, and a
 * part under `data-agent-secret`, or a password field, makes the whole
 * entry secret. `getElement` never comes from a part: see
 * `createCompositeDescriptor`. Every value here was read once, in its
 * capture, so nothing is read twice.
 */
const mergeCaptures = (
  own: Fields,
  parts: readonly PartCapture[],
): AgentEntryDescriptor => {
  const merged: Fields = {}

  let hasSecretPart = false

  const shown = parts.filter(({ marks }) => !marks.isHidden)

  // The composite's kind: its own, or else the first part's that sets
  // one.
  const kind =
    own.kind ??
    shown.find(({ fields }) => fields.kind !== undefined)
      ?.fields.kind

  for (const { fields, marks } of shown) {
    if (marks.isSecret || fields.isSecret === true) {
      hasSecretPart = true
    }

    for (const key of agentDescriptorKeys) {
      if (
        merged[key] === undefined &&
        getIsTakenFromPart(kind, key)
      ) {
        merged[key] = fields[key]
      }
    }
  }

  for (const key of agentDescriptorKeys) {
    if (own[key] !== undefined) {
      merged[key] = own[key]
    }
  }

  if (hasSecretPart) {
    merged.isSecret = true
  }

  return merged as AgentEntryDescriptor
}

/**
 * A composite descriptor merged from fresh captures, outside a read:
 * the engine always calls `getElement` first.
 */
const mergeDescriptors = (
  own: AgentEntryDescriptor,
  parts: Iterable<AgentEntryDescriptor>,
): AgentEntryDescriptor =>
  mergeCaptures(
    captureFields(own),
    Array.from(parts, capturePart),
  )

type Attempted<Value> =
  | { isOk: true; value: Value }
  | { error: unknown; isOk: false }

/**
 * `read`, called at most once a pass: each later call in the same pass
 * gives the first one's result, a throw included. Outside a read it
 * calls `read` every time. A nested composite's anchor is read through
 * one of these, so the outer composite's capture and the region that
 * marks the nested composite's places share one call.
 */
export const createPassRead = <Value>(
  read: () => Value,
) => {
  const results = new WeakMap<object, Attempted<Value>>()

  return (): Value => {
    const token = getPassToken()

    if (token === null) {
      return read()
    }

    let result = results.get(token)

    if (!result) {
      try {
        result = { isOk: true, value: read() }
      } catch (error) {
        result = { error, isOk: false }
      }

      results.set(token, result)
    }

    if (!result.isOk) {
      throw result.error
    }

    return result.value
  }
}

/** Fields of a composite whose capture failed: every one throws. */
const FAILED = Symbol("failed")

/**
 * A composite's live descriptor. Its element is its **anchor**, the
 * composite's own `getElement`, such as its trigger's: the engine reads
 * the whole entry's marks from it, so a composite under a hidden
 * region is hidden even when every part is dropped. An anchor that is
 * missing, `null`, or throws makes `getElement` throw, and the engine
 * withholds an entry whose marks it cannot read.
 *
 * The engine calls `getElement` once per read, before any other
 * field. That call captures each part whole — its marks, then its
 * fields — calls the anchor, captures the composite's own fields, and
 * merges, all from its own local state. It keeps only that one call's
 * whole merge, so no shared state is read across a callback, and every
 * field is read once. A part that fails its capture fails the whole
 * entry: every field throws, and the engine withholds it.
 *
 * A callback that commits a change partway through still makes the
 * merge stale. The registry's version catches that: the seam marks
 * every commit, and the engine throws away a read that spans one.
 */
export const createCompositeDescriptor = (
  getOwn: () => AgentEntryDescriptor,
  getParts: () => readonly AgentEntryDescriptor[],
  /** The anchor; by default, the own descriptor's `getElement`. */
  readAnchor?: () => AgentElement | null,
): AgentEntryDescriptor => {
  let latest: AgentEntryDescriptor | typeof FAILED | null =
    null

  const getElement = () => {
    const own = getOwn()

    let parts: PartCapture[]

    try {
      parts = getParts().map(capturePart)
    } catch (error) {
      latest = FAILED

      throw error
    }

    let anchor: AgentElement | null = null

    try {
      if (readAnchor) {
        anchor = readAnchor() ?? null
      } else {
        const getAnchor = readField(own, "getElement")

        anchor =
          typeof getAnchor === "function"
            ? ((getAnchor() as AgentElement | null) ?? null)
            : null
      }
    } finally {
      // Even when the anchor fails, so the engine still learns the
      // fields of an entry it withholds, such as a secret's value.
      try {
        latest = mergeCaptures(captureFields(own), parts)
      } catch {
        latest = FAILED
      }
    }

    if (latest === FAILED) {
      throw new Error("The composite could not be read.")
    }

    if (anchor === null) {
      throw new Error(
        "A composite needs an anchor element.",
      )
    }

    return anchor
  }

  // `getElement` is fixed, so reading the field does not merge, and
  // the call itself is where a read begins.
  return createLiveDescriptor(
    () => {
      if (latest === FAILED) {
        throw new Error("The composite could not be read.")
      }

      // Before any `getElement` call, a merge of its own.
      return (
        latest ?? mergeDescriptors(getOwn(), getParts())
      )
    },
    { getElement },
  )
}
