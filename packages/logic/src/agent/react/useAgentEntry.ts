import { useContext } from "react"

import type { AgentEntryDescriptor } from "../types.ts"
import { AgentScopeContext } from "./AgentScopeContext.ts"
import { createLiveDescriptor } from "./liveDescriptor.ts"
import {
  useScopedLatestRef,
  useSeamLayoutEffect,
} from "./useSeamEffects.ts"

/**
 * Registers what a component offers an agent, in a layout effect, and
 * releases it on unmount, and while a Suspense fallback hides it.
 *
 * The descriptor is read through a latest-ref, field by field, so a
 * prop change never re-registers and the entry's ref stays the same
 * while the component stays mounted. The ref is refreshed in the
 * layout phase, so a snapshot taken in an ancestor's layout effect
 * already sees the new props.
 *
 * Inside an `AgentCompositeScope`, the descriptor is **contributed**
 * to the composite instead, so one control is one entry. Outside an
 * `AgentRegistryProvider`, it does nothing, and React schedules no
 * work for it after the first commit.
 */
export const useAgentEntry = (
  descriptor: AgentEntryDescriptor,
) => {
  const scope = useContext(AgentScopeContext)

  // Also this component's identity as a composite's part, for its
  // whole life: the ref object never changes, so it costs nothing more.
  const latest = useScopedLatestRef(scope, descriptor)

  useSeamLayoutEffect(() => {
    if (!scope) {
      return undefined
    }

    const live = createLiveDescriptor(() => latest.current)

    if (scope.composite) {
      return scope.composite.contribute(latest, live)
    }

    return scope.registry.register(live, {
      parent: scope.parent,
    }).release
  }, [scope, latest])
}
