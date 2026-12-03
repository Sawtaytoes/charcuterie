import { agentDescriptorKeys } from "../descriptorKeys.ts"
import { getDomMarks } from "../marks.ts"
import type {
  AgentElement,
  AgentEntryDescriptor,
} from "../types.ts"

/**
 * A descriptor whose every field reads `read()` when the engine reads
 * it — the latest-ref, field by field. Registered once, it follows
 * every render without re-registering, so its ref never changes while
 * the component stays mounted.
 */
/**
 * A field of `source`, with a callback bound to it: a class whose
 * methods use `this`, or private fields, works through a live or
 * merged descriptor as it does registered directly.
 */
const withReceiver = (
  source: AgentEntryDescriptor,
  key: keyof AgentEntryDescriptor,
): unknown => {
  const value: unknown = source[key]

  return typeof value === "function"
    ? Function.prototype.bind.call(value, source)
    : value
}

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
        : () => withReceiver(read(), key),
    })
  }

  return live as AgentEntryDescriptor
}

/** What a part gives when its marks cannot be read. */
const UNREADABLE_MARKS = { isHidden: true, isSecret: false }

/**
 * A part's own DOM marks, read where it sits. A part with no element —
 * no `getElement`, one that returns `null`, or one that throws —
 * counts as hidden: nothing shows it is outside a hidden region, and
 * failing closed costs a field where guessing could expose one.
 */
const readPartMarks = (part: AgentEntryDescriptor) => {
  try {
    const element = part.getElement?.() ?? null

    return element === null
      ? UNREADABLE_MARKS
      : getDomMarks(element)
  } catch {
    return UNREADABLE_MARKS
  }
}

type PartMarks = { isHidden: boolean; isSecret: boolean }

/**
 * A composite's one descriptor: its own fields win, and each field it
 * leaves out comes from the first part, in the order the parts first
 * mounted, that sets it. `Picker` gives the label and the read,
 * `Listbox` the choices, and `Button` the disabled state.
 *
 * Each part's own DOM marks apply before its fields merge: a part
 * under `data-agent-hidden`, or with no element, gives nothing, and a
 * part under `data-agent-secret`, or a password field, makes the whole
 * entry secret. `getElement` never comes from a part: see
 * `createCompositeDescriptor`.
 */
export const mergeDescriptors = (
  own: AgentEntryDescriptor,
  parts: Iterable<AgentEntryDescriptor>,
  getMarks: (
    part: AgentEntryDescriptor,
  ) => PartMarks = readPartMarks,
): AgentEntryDescriptor => {
  const merged: Partial<
    Record<keyof AgentEntryDescriptor, unknown>
  > = {}

  let hasSecretPart = false

  for (const part of parts) {
    const marks = getMarks(part)

    if (marks.isHidden) {
      continue
    }

    if (marks.isSecret || part.isSecret === true) {
      hasSecretPart = true
    }

    for (const key of agentDescriptorKeys) {
      if (
        key !== "getElement" &&
        merged[key] === undefined
      ) {
        merged[key] = withReceiver(part, key)
      }
    }
  }

  for (const key of agentDescriptorKeys) {
    if (key !== "getElement" && own[key] !== undefined) {
      merged[key] = withReceiver(own, key)
    }
  }

  if (hasSecretPart) {
    merged.isSecret = true
  }

  return merged as AgentEntryDescriptor
}

/**
 * A composite's live descriptor. Its element is its **anchor**, the
 * composite's own `getElement`, such as its trigger's: the engine reads
 * the whole entry's marks from it, so a composite under a hidden
 * region is hidden even when every part is dropped. An anchor that is
 * missing, `null`, or throws makes `getElement` throw, and the engine
 * withholds an entry whose marks it cannot read.
 *
 * The engine calls `getElement` once per read, before any other
 * field. That call reads each part's marks once, calls the anchor, and
 * then merges the fields, all from its own local state, and the merged
 * fields it keeps are only ever one call's whole answer. A part whose
 * element changes between calls cannot be merged in one field and
 * dropped in the next. A read started from inside a part's or the
 * anchor's `getElement` cannot change the marks of the call it runs
 * inside: that call merges last, from the marks it read itself. The
 * engine refuses such a read anyway.
 */
export const createCompositeDescriptor = (
  getOwn: () => AgentEntryDescriptor,
  getParts: () => readonly AgentEntryDescriptor[],
): AgentEntryDescriptor => {
  // The latest `getElement` call's merge, set whole, after its last
  // page callback.
  let latest: AgentEntryDescriptor | null = null

  const getElement = () => {
    const own = getOwn()

    const parts = getParts()

    const marks = new Map(
      parts.map((part) => [part, readPartMarks(part)]),
    )

    let anchor: AgentElement | null = null

    try {
      anchor = own.getElement?.() ?? null
    } finally {
      // Even when the anchor fails, so the engine still learns the
      // fields of an entry it withholds, such as a secret's value.
      latest = mergeDescriptors(
        own,
        parts,
        (part) => marks.get(part) ?? UNREADABLE_MARKS,
      )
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
    // Before any `getElement` call, a merge of its own.
    () => latest ?? mergeDescriptors(getOwn(), getParts()),
    { getElement },
  )
}
