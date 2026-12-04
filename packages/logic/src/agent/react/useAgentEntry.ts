import { useContext } from "react"

import type {
  AgentEntryDescriptor,
  AgentNode,
} from "../types.ts"
import { AgentScopeContext } from "./AgentScopeContext.ts"
import { createLiveDescriptor } from "./liveDescriptor.ts"
import { useScopeNode } from "./useScopeNode.ts"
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
 *
 * Returns the entry's node, made in render, so a place the component
 * renders can belong to it: pass it to `AgentOwnedPlaceScope`'s `owner`,
 * as `Tabs` does for each panel. Inside a composite, where no entry of
 * its own registers, it returns the composite's node, so the places
 * belong to the one entry the composite registers. `null` outside a
 * provider.
 */
export const useAgentEntry = (
  descriptor: AgentEntryDescriptor,
): AgentNode | null => {
  const scope = useContext(AgentScopeContext)

  // Also this component's identity as a composite's part, for its
  // whole life: the ref object never changes, so it costs nothing more.
  const latest = useScopedLatestRef(scope, descriptor)

  // A part registers nothing, so it makes no node.
  const node = useScopeNode(scope?.composite ? null : scope)

  useSeamLayoutEffect(() => {
    if (!scope) {
      return undefined
    }

    const live = createLiveDescriptor(() => latest.current)

    if (scope.composite) {
      return scope.composite.contribute(latest, live)
    }

    return scope.registry.register(live, {
      ...(node ? { node } : {}),
      parent: scope.parent,
    }).release
  }, [scope, latest, node])

  return scope?.composite ? scope.composite.owner : node
}
