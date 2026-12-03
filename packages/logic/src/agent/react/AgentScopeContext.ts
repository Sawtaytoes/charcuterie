import { createContext } from "react"

import type {
  AgentEntryDescriptor,
  AgentNode,
  AgentRegistry,
} from "../types.ts"

/** An enclosing composite: inner entries contribute here instead of registering. */
export type AgentCompositeSink = {
  contribute: (
    descriptor: AgentEntryDescriptor,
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
}

export const AgentScopeContext =
  createContext<AgentScope | null>(null)
