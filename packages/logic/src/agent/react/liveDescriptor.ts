import { getDomMarks } from "../marks.ts"
import type { AgentEntryDescriptor } from "../types.ts"

/**
 * Every descriptor field, checked against the type: a field added to
 * `AgentEntryDescriptor` and not here fails to compile, so a live
 * descriptor can never silently drop it.
 */
const DESCRIPTOR_KEYS = {
  component: true,
  getChoices: true,
  getDescription: true,
  getElement: true,
  getError: true,
  getHasError: true,
  getIsDisabled: true,
  getIsReadOnly: true,
  getLabel: true,
  getRange: true,
  getTransitions: true,
  hasOpener: true,
  isClearable: true,
  isMovable: true,
  isSecret: true,
  kind: true,
  label: true,
  ownership: true,
  read: true,
} satisfies Record<keyof AgentEntryDescriptor, true>

const descriptorKeys = Object.keys(
  DESCRIPTOR_KEYS,
) as (keyof AgentEntryDescriptor)[]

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

  for (const key of descriptorKeys) {
    Object.defineProperty(live, key, {
      enumerable: true,
      // A fixed field is read without calling `read`.
      get: Object.hasOwn(fixed, key)
        ? () => fixed[key]
        : () => read()[key],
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

    for (const key of descriptorKeys) {
      if (
        key !== "getElement" &&
        merged[key] === undefined
      ) {
        merged[key] = part[key]
      }
    }
  }

  for (const key of descriptorKeys) {
    if (key !== "getElement" && own[key] !== undefined) {
      merged[key] = own[key]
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
 * field, so that call also reads every part's marks once, and the
 * fields of that read merge from that one answer. A part whose element
 * changes between calls cannot be merged in one field and dropped in
 * the next.
 */
export const createCompositeDescriptor = (
  getOwn: () => AgentEntryDescriptor,
  getParts: () => readonly AgentEntryDescriptor[],
): AgentEntryDescriptor => {
  let partMarks = new Map<AgentEntryDescriptor, PartMarks>()

  const getMarks = (part: AgentEntryDescriptor) => {
    const known = partMarks.get(part)

    if (known) {
      return known
    }

    const read = readPartMarks(part)

    partMarks.set(part, read)

    return read
  }

  const getElement = () => {
    partMarks = new Map()

    for (const part of getParts()) {
      getMarks(part)
    }

    const anchor = getOwn().getElement?.() ?? null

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
    () => mergeDescriptors(getOwn(), getParts(), getMarks),
    { getElement },
  )
}
