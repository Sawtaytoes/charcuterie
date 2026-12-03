import type { ReactNode } from "react"
import {
  createElement,
  useContext,
  useMemo,
  useState,
} from "react"

import { createAgentRegistry } from "../createAgentRegistry.ts"
import type { AgentRegistry } from "../types.ts"
import type { AgentScope } from "./AgentScopeContext.ts"
import { AgentScopeContext } from "./AgentScopeContext.ts"

export type AgentRegistryProviderProps = {
  children?: ReactNode
  /**
   * A registry made by the app, so it can hand the same one to
   * `createAgentBridge` — even one loaded later with
   * `import("@charcuterie/logic/agent")`. Without it, the provider
   * makes its own, and `useAgentRegistry` returns it.
   */
  registry?: AgentRegistry
}

/**
 * The opt-in. **Nothing registers outside it**: every `useAgentEntry`
 * and scope below it is a no-op without one, so an app that never
 * renders it pays for nothing but the seam's code.
 *
 * Registration happens in effects, which a server render never runs,
 * so a server render registers nothing either.
 */
export const AgentRegistryProvider = ({
  children,
  registry,
}: AgentRegistryProviderProps) => {
  // Made once, and cheap: a `Map` and twelve random bytes. Used only
  // when the app passes no registry of its own.
  const [ownRegistry] = useState(() =>
    createAgentRegistry(),
  )

  const activeRegistry = registry ?? ownRegistry

  const scope = useMemo(
    (): AgentScope => ({
      composite: null,
      parent: null,
      registry: activeRegistry,
    }),
    [activeRegistry],
  )

  return createElement(
    AgentScopeContext.Provider,
    { value: scope },
    children,
  )
}

/** The registry the nearest provider holds, or `null` outside one. */
export const useAgentRegistry = (): AgentRegistry | null =>
  useContext(AgentScopeContext)?.registry ?? null
