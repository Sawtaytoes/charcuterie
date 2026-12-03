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
): AgentEntryDescriptor => {
  const live = {}

  for (const key of descriptorKeys) {
    Object.defineProperty(live, key, {
      enumerable: true,
      get: () => read()[key],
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

/**
 * A composite's one descriptor: its own fields win, and each field it
 * leaves out comes from the first part, in the order the parts first
 * mounted, that sets it. `Picker` gives the label and the read,
 * `Listbox` the choices, and `Button` the element and the disabled
 * state.
 *
 * The engine reads marks from the merged entry's one element, so each
 * part's own DOM marks apply here, before its fields merge: a part
 * under `data-agent-hidden`, or with no element, gives nothing, and a part under
 * `data-agent-secret`, or a password field, makes the whole entry
 * secret.
 */
export const mergeDescriptors = (
  own: AgentEntryDescriptor,
  parts: Iterable<AgentEntryDescriptor>,
): AgentEntryDescriptor => {
  const merged: Partial<
    Record<keyof AgentEntryDescriptor, unknown>
  > = {}

  let hasSecretPart = false

  for (const part of parts) {
    const marks = readPartMarks(part)

    if (marks.isHidden) {
      continue
    }

    if (marks.isSecret || part.isSecret === true) {
      hasSecretPart = true
    }

    for (const key of descriptorKeys) {
      if (merged[key] === undefined) {
        merged[key] = part[key]
      }
    }
  }

  for (const key of descriptorKeys) {
    if (own[key] !== undefined) {
      merged[key] = own[key]
    }
  }

  if (hasSecretPart) {
    merged.isSecret = true
  }

  return merged as AgentEntryDescriptor
}
