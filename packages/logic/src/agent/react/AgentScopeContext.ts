import type { ReactNode } from "react"
import { createContext } from "react"

import type {
  AgentEntryDescriptor,
  AgentNode,
  AgentRegistry,
} from "../types.ts"
import type { AgentOwnedPlaceScopeProps } from "./AgentOwnedPlaceScope.ts"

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
  /**
   * Where a part's places go. The node of the one entry an outermost
   * composite registers; for a nested composite, the node of the
   * region its anchor marks, under its outer composite's owner. So
   * every composite's privacy covers the places below it.
   */
  owner: AgentNode | null
}

/** An entry's latest-ref: the descriptor its last commit rendered. */
export type AgentEntryRef = {
  current: AgentEntryDescriptor
}

/**
 * The work the seam's hooks do only inside a provider. The provider
 * puts it on the scope it makes, and every scope below carries it on,
 * so `useAgentEntry`, `useAgentEntryNode`, and `AgentOwnedPlaceScope`
 * reach it only through a scope: a page that renders no provider never
 * loads the live descriptor, the node bookkeeping, or the place scope.
 */
export type AgentProvidedSeam = {
  /** The place `AgentOwnedPlaceScope` renders inside a provider. */
  OwnedPlace: (
    props: AgentOwnedPlaceScopeProps,
  ) => ReactNode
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
}

/**
 * Where a component sits for the bridge: the registry, its logical
 * parent (a place, a row, or a region), and an enclosing composite.
 * `null` outside `AgentRegistryProvider`, where nothing registers.
 */
export type AgentScope = {
  composite: AgentCompositeSink | null
  parent: AgentNode | null
  registry: AgentRegistry
  /** What only a provider's page pays for. */
  seam: AgentProvidedSeam
}

export const AgentScopeContext =
  createContext<AgentScope | null>(null)
