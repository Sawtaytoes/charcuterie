import { createContext } from "react"

import type {
  AgentEntryDescriptor,
  AgentNode,
  AgentRegistry,
} from "../types.ts"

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

/** The logical marks every `AgentRegion` above a component adds up to. */
export type AgentScopeMarks = {
  isHidden: boolean
  isSecret: boolean
}

export const NO_MARKS: AgentScopeMarks = {
  isHidden: false,
  isSecret: false,
}

/**
 * The marks of every `AgentRegion` above, apart from the scope so that
 * lifting a mark does not change the scope and re-register the entries
 * below. Only a nested `AgentRegistryProvider` with a new registry
 * reads it, to carry the marks into that registry.
 */
export const AgentMarksContext =
  createContext<AgentScopeMarks>(NO_MARKS)
