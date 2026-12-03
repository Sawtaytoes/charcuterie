/**
 * The agent bridge's shared types.
 *
 * Phase 2 of the [agent bridge
 * design](../../../../docs/2026-12-03-agent-bridge-design.md): the
 * registry, `snapshot`, `query`, and the output projection. Read only.
 * Nothing here can change a page; `act` arrives with write policy in a
 * later phase.
 *
 * Every wire field follows the house `is`/`has` rule, which has no
 * external-API carve-out, so a snapshot says `isDisabled` where the
 * UI SDK says `disabled`.
 */

import type { Unsubscribe } from "../core/types.ts"

export type AgentKind =
  | "button"
  | "checkbox"
  | "link"
  | "multiplePicker"
  | "number"
  | "option"
  | "singlePicker"
  | "status"
  | "text"
  | "visibility"
  | "visibilityGroup"

/**
 * Where an entry's value is read from — the design's "authoritative
 * read". Phase 2 only reports it; the commit paths that depend on it
 * arrive with `act`.
 */
export type AgentOwnership = "caller" | "component" | "dom"

/**
 * The two members of `Element` the bridge reads. Structural, so the
 * engine has no DOM dependency and its tests can build fake trees; a
 * real `Element` satisfies it.
 */
export type AgentElement = {
  closest: (selectors: string) => AgentElement | null
  getAttribute: (name: string) => string | null
}

/**
 * Marks that a node carries without an element — what an
 * `AgentRegion` provides to portaled content, whose DOM ancestors do
 * not include the region.
 */
export type AgentMarks = {
  isHidden?: boolean
  isSecret?: boolean
}

export type AgentChoice = {
  isDisabled?: boolean
  isHidden?: boolean
  label: string
  value: string
}

export type AgentRange = {
  max?: number
  min?: number
  step?: number
}

export type AgentEntryDescriptor = {
  component: string
  getChoices?: () => readonly AgentChoice[]
  getDescription?: () => string | undefined
  getElement?: () => AgentElement | null
  getError?: () => string | undefined
  getIsDisabled?: () => boolean
  getIsReadOnly?: () => boolean
  /** A computed name, used when `label` is absent. */
  getLabel?: () => string | undefined
  getRange?: () => AgentRange
  /** Status only: the machine's transition table. */
  getTransitions?: () => Readonly<
    Record<string, readonly string[]>
  >
  /** `visibility` only: a real opener exists, so `open` is offered. */
  hasOpener?: boolean
  /** `singlePicker` only: `null` is a legal value, so `clear` is offered. */
  isClearable?: boolean
  /** `status` only: the app lets an agent move it. */
  isMovable?: boolean
  isSecret?: boolean
  kind: AgentKind
  /** A string label prop, when the component has one. */
  label?: string
  ownership: AgentOwnership
  /** The authoritative read. */
  read?: () => unknown
}

export type AgentPlaceDescriptor = {
  getElement?: () => AgentElement | null
  /** `false` for a closed tab panel or accordion section. */
  getIsShown?: () => boolean
  label: string
}

export type AgentRowDescriptor = {
  getElement?: () => AgentElement | null
  rowKey: string
  rowLabel?: string
}

/** Opaque: a registered entry, place, or row, usable as a parent. */
export type AgentNode = {
  readonly nodeId: number
}

export type AgentRegisterOptions = {
  marks?: AgentMarks
  parent?: AgentNode | null
}

export type AgentRegistration = {
  node: AgentNode
  release: () => void
}

export type AgentEntryRegistration = AgentRegistration & {
  ref: string
  update: (descriptor: AgentEntryDescriptor) => void
}

export type AgentRegistry = {
  /** Random for each registry, so a ref from an earlier page load never resolves. */
  generation: string
  register: (
    descriptor: AgentEntryDescriptor,
    options?: AgentRegisterOptions,
  ) => AgentEntryRegistration
  registerPlace: (
    descriptor: AgentPlaceDescriptor,
    options?: AgentRegisterOptions,
  ) => AgentRegistration
  registerRow: (
    descriptor: AgentRowDescriptor,
    options?: AgentRegisterOptions,
  ) => AgentRegistration
  subscribe: (listener: () => void) => Unsubscribe
}

/** What `canRead` sees: an entry before projection. */
export type AgentReadContext = {
  component: string
  kind: AgentKind
  label: string
  place: string
  ref: string
  row?: string
  rowKey?: string
}

export type AgentBridgeOptions = {
  canRead?: (entry: AgentReadContext) => boolean
}

export type AgentOutputChoice = {
  isDisabled?: true
  label: string
  value: string
}

export type AgentSnapshotEntry = {
  actions: readonly string[]
  choiceCount?: number
  choices?: readonly AgentOutputChoice[]
  component: string
  description?: string
  error?: string
  hasError?: true
  isDisabled?: true
  isReadOnly?: true
  isSecret?: true
  isShown?: false
  isValueWithheld?: true
  kind: AgentKind
  label: string
  max?: number
  min?: number
  next?: readonly string[]
  place?: string
  ref: string
  row?: string
  states?: readonly string[]
  step?: number
  value?: unknown
}

export type AgentMoreEntry = {
  count: number
  ref: "more"
  use: "query"
}

export type AgentOutputEntry =
  | AgentMoreEntry
  | AgentSnapshotEntry

export type AgentQuery = {
  /** With `within`: skip this many choices. */
  from?: number
  kind?: AgentKind
  /** Every word must appear in the entry's place. */
  place?: string
  /** Whole words of a label or row, or text in a choice. */
  text?: string
  /** One entry, by ref or name, returned with its choices. */
  within?: string
}

export type AgentQueryResult =
  | readonly AgentOutputEntry[]
  | { error: string }

export type AgentBridge = {
  query: (query: AgentQuery) => Promise<AgentQueryResult>
  snapshot: () => readonly AgentOutputEntry[]
}
