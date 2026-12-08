import type { ReactNode } from "react"
import { createContext } from "react"

import type {
  AgentEntryDescriptor,
  AgentKind,
  AgentNode,
  AgentRegistry,
} from "../types.ts"
import type { AgentOwnedPlaceScopeProps } from "./AgentOwnedPlaceScope.ts"
import type { AgentRowScopeProps } from "./AgentRowScope.ts"
import type {
  AgentControl,
  AgentControlPart,
  AgentControlParts,
  AgentNativeControlKind,
} from "./useAgentControl.ts"

/**
 * An enclosing composite: inner entries contribute here instead of
 * registering. `part` is the contributor's own identity, kept for its
 * whole life, so a part that Suspense hides and shows again keeps the
 * place it first took.
 */
export type AgentCompositeSink = {
  contribute: (
    part: object,
    descriptor: AgentEntryDescriptor,
  ) => () => void
  /** What a part's builder is told about the composite. */
  view: AgentComposite
  /**
   * Where a part's places go. The node of the one entry an outermost
   * composite registers; for a nested composite, the node of the
   * region its anchor marks, under its outer composite's owner. So
   * every composite's privacy covers the places below it.
   */
  owner: AgentNode | null
}

/**
 * The composite a part's builder is inside: see
 * `useBuiltAgentEntryInComposite`. `getKind` reads the composite's own
 * `kind`, from its latest render, once a read pass: call it from a
 * descriptor callback or getter, so a read sees the kind the composite
 * has then. It is `undefined` when the composite leaves its kind to
 * its parts. `outer` is the composite this one contributes to, when it
 * is nested, or `null`: only the outermost composite registers an
 * entry, so a part's field reaches it only through every composite on
 * the way.
 */
export type AgentComposite = {
  getKind: () => AgentKind | undefined
  outer: AgentComposite | null
}

/** An entry's latest-ref: the descriptor its last commit rendered. */
export type AgentEntryRef = {
  current: AgentEntryDescriptor
}

/**
 * The work the seam does only inside a provider: the place and row
 * scopes, the node bookkeeping, the registration, and the element
 * tracking.
 * `AgentRegistryProvider` installs it when it renders, which is before
 * anything below it reads a scope, so `useAgentEntry`,
 * `AgentOwnedPlaceScope`, `AgentRowScope`, and `trackAgentElement` reach it only where
 * a scope exists, and a page that renders no provider never loads it,
 * as it never loads the name computation.
 */
export type AgentProvidedSeam = {
  /**
   * A DOM-owned control's descriptor, read from the elements its ref
   * callbacks hold for `getLatest()`: see `useAgentControl`.
   */
  describeControl: (
    control: AgentControl,
    getLatest: () => AgentEntryRef,
  ) => AgentEntryDescriptor
  /** See `readAgentControlParts`. */
  readControlParts: (element: Element) => AgentControlParts
  /** The place `AgentOwnedPlaceScope` renders inside a provider. */
  OwnedPlace: (
    props: AgentOwnedPlaceScopeProps,
  ) => ReactNode
  /** The row `AgentRowScope` renders inside a provider. */
  Row: (props: AgentRowScopeProps) => ReactNode
  /**
   * The entry's node in `registry`, made the first time it is asked
   * and never replaced: see `useAgentEntryNode`.
   */
  readEntryNode: (
    latest: AgentEntryRef,
    registry: AgentRegistry,
  ) => AgentNode
  /**
   * Registers the entry `latest` holds, or contributes it to the
   * enclosing composite, and returns what releases it.
   */
  registerEntry: (
    scope: AgentScope,
    latest: AgentEntryRef,
    node: AgentNode | null,
  ) => () => void
  /**
   * The ref callback that holds a control's element and passes it on
   * to `ref`, the same one while `ref` stays the same.
   */
  trackControl: (
    latest: AgentEntryRef,
    ref: unknown,
  ) => (element: Element | null) => undefined
  /** See `useNativeAgentControl`. */
  toNativeControlKind: (
    control: unknown,
    slotProps: object | undefined,
  ) => AgentNativeControlKind | null
  /** See `trackAgentControlPart`. */
  trackControlPart: (
    control: unknown,
    part: AgentControlPart,
  ) => ((element: Element | null) => undefined) | undefined
  /** See `requireAgentElement`. */
  requireElement: (
    node: AgentNode | null,
    instanceId: string,
    key: string,
  ) => Element
  /**
   * See `trackAgentElement`. Its callback returns `undefined`, never a
   * cleanup, so it still fits a ref typed to return a cleanup or
   * `undefined`, such as `AccordionSection`'s `trackHeader`.
   */
  trackElement: (
    node: AgentNode,
    instanceId: string,
    key: string,
  ) => (element: Element | null) => undefined
}

let provided: AgentProvidedSeam | null = null

export const installProvidedSeam = (
  seam: AgentProvidedSeam,
) => {
  provided = seam
}

/**
 * The installed seam. None means no provider has rendered, which a
 * scope or a node rules out. Its message is `@charcuterie/ui`'s for
 * any missing part, so a page that loads both pays for the words once.
 */
export const readProvidedSeam = (): AgentProvidedSeam => {
  if (!provided) {
    throw new Error("An agent read is missing a part.")
  }

  return provided
}

/**
 * The installed seam, or `null` when no provider has rendered: for a
 * call that does nothing without one, such as `trackAgentControlPart`.
 */
export const peekProvidedSeam =
  (): AgentProvidedSeam | null => provided

/**
 * Where a component sits for the bridge: the registry, its logical
 * parent (a place, a row, or a region), and an enclosing composite.
 * `null` outside `AgentRegistryProvider`, where nothing registers.
 */
export type AgentScope = {
  composite: AgentCompositeSink | null
  parent: AgentNode | null
  registry: AgentRegistry
}

export const AgentScopeContext =
  createContext<AgentScope | null>(null)
