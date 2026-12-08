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
  /** Read only for an entry that is not secret. */
  getError?: () => string | undefined
  /**
   * Whether the field has an error, as a fact. For a secret entry the
   * engine reads only this, and never calls `getError`. Without it, a
   * secret reports no error state.
   */
  getHasError?: () => boolean
  getIsDisabled?: () => boolean
  getIsReadOnly?: () => boolean
  /**
   * A computed name, used when `label` is absent: the accessible name,
   * with hidden text removed. The engine cannot see where a computed
   * name's text came from, so it withholds one that contains a secret
   * value or hidden text it knows, at any length.
   */
  getLabel?: () => string | undefined
  getRange?: () => AgentRange
  /** Status only: the machine's transition table. Never read for a secret entry. */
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
  /**
   * A string label prop, when the component has one. **Author text**:
   * it must hold no user data and no text from a hidden region. The
   * engine still withholds a secret entry's name that contains the
   * entry's own value, and scrubs longer secret values from it.
   */
  label?: string
  ownership: AgentOwnership
  /** The authoritative read. */
  read?: () => unknown
}

export type AgentPlaceDescriptor = {
  getElement?: () => AgentElement | null
  /** `false` for a closed tab panel or accordion section. */
  getIsShown?: () => boolean
  /**
   * **Author text**, such as a tab's title or a legend: never text
   * from inside a hidden region and never user data. The engine
   * scrubs secret values of 4 or more characters from it as a
   * backstop only.
   */
  label: string
}

/**
 * A region with marks and no name: what `AgentRegion` registers, so
 * portaled content inherits `isHidden` or `isSecret` through the
 * logical chain. Not a place; it never appears in `place`.
 */
export type AgentRegionDescriptor = {
  getElement?: () => AgentElement | null
  /**
   * The **closed** shadow roots the component made, so a mark inside
   * one, such as a hidden wrapper around a slot, covers the nodes that
   * slot renders, and a name built from one leaves out what it hides.
   * Code outside a closed root cannot find its slots. An open root
   * needs no entry.
   *
   * Each read calls it once, before any other callback, and every
   * mark, part mark, and name in that read uses what it returns. It
   * must return the roots **as they are when it is called**, and
   * **throw when it cannot tell**: a throw withholds every entry under
   * the region. A stale list is worse than a throw. A root it leaves
   * out is read as if it were not there, so the nodes its slots hide
   * read as shown, and the entries under them can be read.
   *
   * A read cannot see a closed root that one of its own callbacks
   * attaches; callbacks must not attach shadow roots.
   */
  getShadowRoots?: () => readonly ShadowRoot[]
}

export type AgentRowDescriptor = {
  getElement?: () => AgentElement | null
  /**
   * `true` withholds `rowLabel` from every output, with
   * `isRowWithheld`, when it spells private text that a control's name
   * left out in the same read, as a place's label is withheld. It does
   * not search the rest of the page, so never pass a secret or hidden
   * text. A secret value in it is scrubbed either way. Off by
   * default, as in 3.0.0; `@charcuterie/ui`'s lists turn it on.
   */
  isLabelChecked?: boolean
  rowKey: string
  /** The row's full name, under the same contract as a place's `label`. */
  rowLabel?: string
}

/** Opaque: a registered entry, place, or row, usable as a parent. */
export type AgentNode = {
  readonly nodeId: number
}

export type AgentRegisterOptions = {
  marks?: AgentMarks
  /**
   * An identity from `createNode`, so children can name this node as
   * their parent before it registers: React runs a child's effects
   * before its parent's. A node may register again after release.
   */
  node?: AgentNode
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
  /**
   * A node identity, with no registration and no notification. Safe
   * in a render: an identity that never registers is never read.
   */
  createNode: () => AgentNode
  /** Random for each registry, so a ref from an earlier page load never resolves. */
  generation: string
  /**
   * Says a registered descriptor's fields changed without `update`, as
   * a live descriptor's do when its component commits. A read that
   * spans a change is thrown away, so it never pairs the marks it read
   * before the change with fields it reads after. It does not notify
   * subscribers.
   */
  markChanged: () => void
  register: (
    descriptor: AgentEntryDescriptor,
    options?: AgentRegisterOptions,
  ) => AgentEntryRegistration
  registerPlace: (
    descriptor: AgentPlaceDescriptor,
    options?: AgentRegisterOptions,
  ) => AgentRegistration
  registerRegion: (
    descriptor: AgentRegionDescriptor,
    options?: AgentRegisterOptions,
  ) => AgentRegistration
  registerRow: (
    descriptor: AgentRowDescriptor,
    options?: AgentRegisterOptions,
  ) => AgentRegistration
  subscribe: (listener: () => void) => Unsubscribe
}

/**
 * What `canRead` sees: an entry before projection, with the page's own
 * names, trimmed and never scrubbed, so a secret elsewhere on the page
 * cannot change what the policy decides.
 */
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
  /**
   * The value spells text the page hid, so `value` is `"[redacted]"`
   * (`REDACTED`). Choose the choice by its label.
   */
  isValueWithheld?: true
  label: string
  /** `"[redacted]"` when `isValueWithheld`. */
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
  /** A descriptor callback threw. What it would have read is left out, and so is its message. */
  hasReadFailure?: true
  isDisabled?: true
  /** The entry's name held a secret value or hidden text, so `label` is empty. Use the ref. */
  isNameWithheld?: true
  /**
   * Places below an owner whose value no output shows, such as a secret
   * `Tabs`, are left out; `place` keeps the ones above, so a step can
   * still name them. Never set together with `isPlaceWithheld`.
   */
  isPlacePartlyWithheld?: true
  /**
   * The place path, whole, held a secret or hidden text, so `place` is
   * left out. A path whose every place sits below an owner whose value
   * no output shows is withheld the same way. Never set together with
   * `place`.
   */
  isPlaceWithheld?: true
  isReadOnly?: true
  /**
   * The row's name spelled private text that a control's name left out
   * in the same read, or text the read's guard holds back, such as a
   * hidden entry's name, so `row` is left out. Only for a row that
   * checks its name: see `AgentRowDescriptor.isLabelChecked`. Never set
   * together with `row`.
   */
  isRowWithheld?: true
  isSecret?: true
  isShown?: false
  /**
   * `value` is left out: it is a hidden choice, the choice list that
   * would say so could not be read, or it spells text the page hid.
   */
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
  | {
      error: string
      /**
       * When `within` names more than one entry: the ref of each entry
       * the name fits, every one, in mount order. Refs are the
       * engine's own text, so they are given even when the message
       * leaves out page text.
       */
      refs?: readonly string[]
    }

export type AgentBridge = {
  query: (query: AgentQuery) => Promise<AgentQueryResult>
  snapshot: () => readonly AgentOutputEntry[]
}
