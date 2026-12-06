import { useContext } from "react"

import type {
  AgentEntryDescriptor,
  AgentNode,
} from "../types.ts"
import type { AgentScope } from "./AgentScopeContext.ts"
import { AgentScopeContext } from "./AgentScopeContext.ts"
import {
  useScopedLatestRef,
  useSeamLayoutEffect,
} from "./useSeamEffects.ts"

/**
 * A descriptor, or a function that builds one. A function is called
 * only inside a provider, once a render, so a component that renders
 * outside one builds no descriptor and none of its callbacks.
 */
type DescriptorInput =
  | AgentEntryDescriptor
  | (() => AgentEntryDescriptor)

/**
 * The one registration both entry hooks share: the descriptor read
 * through a latest-ref, registered in a layout effect, or contributed
 * to an enclosing composite. With `isNodeKept`, the entry has a node
 * identity, made in render so the places it renders can name it, and
 * kept on the latest-ref: no hook of its own. Returns the node.
 *
 * Outside a provider (`scope` is `null`), it calls a context read, a
 * ref, and two layout effects, and does nothing else: a function
 * descriptor is never called, and the work a provider needs is
 * reached only through the scope, so a page with no provider never
 * loads it.
 */
const useEntryRegistration = (
  scope: AgentScope | null,
  input: DescriptorInput,
  isNodeKept: boolean,
): AgentNode | null => {
  const descriptor =
    scope && typeof input === "function" ? input() : input

  // Also this component's identity as a composite's part, for its
  // whole life: the ref object never changes, so it costs nothing more.
  // Outside a provider it is never read.
  const latest = useScopedLatestRef(
    scope,
    descriptor as AgentEntryDescriptor,
  )

  // A part registers nothing, so it makes no node.
  const node =
    isNodeKept && scope && !scope.composite
      ? scope.seam.readEntryNode(latest, scope.registry)
      : null

  useSeamLayoutEffect(
    () => scope?.seam.registerEntry(scope, latest, node),
    [scope, latest, node],
  )

  return node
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
 * Pass a function that returns the descriptor to build it only inside
 * a provider: it is called once a render there, and never outside
 * one.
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
  descriptor: DescriptorInput,
): void => {
  const scope = useContext(AgentScopeContext)

  useEntryRegistration(scope, descriptor, false)
}

/**
 * `useAgentEntry`, returning the entry's node, made in render, so a
 * place the component renders can belong to it: pass it to
 * `AgentOwnedPlaceScope`'s `owner`, as `Tabs` does for each panel.
 * Inside a composite, where no entry of its own registers, it returns
 * the node the composite gives its parts' places, so the places
 * belong to the one entry the composite registers. `null` outside a
 * provider, where it calls the same hooks as `useAgentEntry` and does
 * no more work.
 *
 * **One node per registry, made once.** A render may be thrown away,
 * such as a transition to another registry that suspends, so a render
 * never replaces a node: it only adds the first node for a registry it
 * has not seen. A committed render in the old registry then finds the
 * node it already registered, and the entry keeps its ref.
 */
export const useAgentEntryNode = (
  descriptor: DescriptorInput,
): AgentNode | null => {
  const scope = useContext(AgentScopeContext)

  const node = useEntryRegistration(scope, descriptor, true)

  return scope?.composite ? scope.composite.owner : node
}
