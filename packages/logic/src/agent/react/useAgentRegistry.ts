import { useContext } from "react"

import type { AgentRegistry } from "../types.ts"
import { AgentScopeContext } from "./AgentScopeContext.ts"

/**
 * The registry the nearest provider holds, or `null` outside one. In
 * its own module, so a component that asks whether a provider is
 * there, such as `DataTable` before it renders its row scopes, does
 * not reach the provider's code.
 */
export const useAgentRegistry = (): AgentRegistry | null =>
  useContext(AgentScopeContext)?.registry ?? null
