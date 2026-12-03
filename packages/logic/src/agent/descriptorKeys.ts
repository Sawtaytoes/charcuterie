import type { AgentEntryDescriptor } from "./types.ts"

/**
 * Every descriptor field, checked against the type: a field added to
 * `AgentEntryDescriptor` and not here fails to compile, so a copy of a
 * descriptor can never silently drop it.
 *
 * Framework-free: the engine copies each entry's fields with it once
 * per read, and the React seam builds its live descriptors from it.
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

export const agentDescriptorKeys = Object.keys(
  DESCRIPTOR_KEYS,
) as (keyof AgentEntryDescriptor)[]
