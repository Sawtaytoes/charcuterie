import { useContext } from "react"

import type {
  AgentEntryDescriptor,
  AgentNode,
} from "../types.ts"
import type { AgentScope } from "./AgentScopeContext.ts"
import { AgentScopeContext } from "./AgentScopeContext.ts"
import { createLiveDescriptor } from "./liveDescriptor.ts"
import { useScopeNode } from "./useScopeNode.ts"
import {
  useScopedLatestRef,
  useSeamLayoutEffect,
} from "./useSeamEffects.ts"

/**
 * The one registration both entry hooks share: the descriptor read
 * through a latest-ref, registered in a layout effect, or contributed
 * to an enclosing composite. `node` is the entry's identity, when the
 * caller made one.
 */
const useEntryRegistration = (
  scope: AgentScope | null,
  descriptor: AgentEntryDescriptor,
  node: AgentNode | null,
) => {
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
      ...(node ? { node } : {}),
      parent: scope.parent,
    }).release
  }, [scope, latest, node])
}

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
 * Returns nothing. A component that renders places it owns, such as
 * a tab panel, uses `useAgentEntryNode`, which registers the same way
 * and returns the entry's node.
 */
export const useAgentEntry = (
  descriptor: AgentEntryDescriptor,
): void => {
  const scope = useContext(AgentScopeContext)

  useEntryRegistration(scope, descriptor, null)
}

/**
 * `useAgentEntry`, returning the entry's node, made in render, so a
 * place the component renders can belong to it: pass it to
 * `AgentOwnedPlaceScope`'s `owner`, as `Tabs` does for each panel.
 * Inside a composite, where no entry of its own registers, it returns
 * the node the composite gives its parts' places, so the places
 * belong to the one entry the composite registers. `null` outside a
 * provider.
 */
export const useAgentEntryNode = (
  descriptor: AgentEntryDescriptor,
): AgentNode | null => {
  const scope = useContext(AgentScopeContext)

  // A part registers nothing, so it makes no node.
  const node = useScopeNode(scope?.composite ? null : scope)

  useEntryRegistration(scope, descriptor, node)

  return scope?.composite ? scope.composite.owner : node
}
