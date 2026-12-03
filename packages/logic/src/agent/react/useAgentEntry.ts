import { useContext, useEffect } from "react"

import { useLatestRef } from "../../react/useLatestRef.ts"
import type { AgentEntryDescriptor } from "../types.ts"
import { AgentScopeContext } from "./AgentScopeContext.ts"
import { createLiveDescriptor } from "./liveDescriptor.ts"

/**
 * Registers what a component offers an agent, in an effect, and
 * releases it on unmount.
 *
 * The descriptor is read through a latest-ref, field by field, so a
 * prop change never re-registers and the entry's ref stays the same
 * while the component stays mounted.
 *
 * Inside an `AgentCompositeScope`, the descriptor is **contributed**
 * to the composite instead, so one control is one entry. Outside an
 * `AgentRegistryProvider`, it does nothing.
 */
export const useAgentEntry = (
  descriptor: AgentEntryDescriptor,
) => {
  const scope = useContext(AgentScopeContext)

  const latest = useLatestRef(descriptor)

  useEffect(() => {
    if (!scope) {
      return undefined
    }

    const live = createLiveDescriptor(() => latest.current)

    if (scope.composite) {
      return scope.composite.contribute(live)
    }

    return scope.registry.register(live, {
      parent: scope.parent,
    }).release
  }, [scope, latest])
}
