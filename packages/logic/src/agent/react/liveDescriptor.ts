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

/**
 * A composite's one descriptor: its own fields win, and each field it
 * leaves out comes from the first contribution, in mount order, that
 * sets it. `Picker` gives the label and the read, `Listbox` the
 * choices, and `Button` the element and the disabled state.
 */
export const mergeDescriptors = (
  own: AgentEntryDescriptor,
  contributions: Iterable<AgentEntryDescriptor>,
): AgentEntryDescriptor => {
  const merged: Partial<
    Record<keyof AgentEntryDescriptor, unknown>
  > = {}

  for (const contribution of contributions) {
    for (const key of descriptorKeys) {
      if (merged[key] === undefined) {
        merged[key] = contribution[key]
      }
    }
  }

  for (const key of descriptorKeys) {
    if (own[key] !== undefined) {
      merged[key] = own[key]
    }
  }

  return merged as AgentEntryDescriptor
}
