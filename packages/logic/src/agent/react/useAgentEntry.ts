import { useContext } from "react"

import type {
  AgentEntryDescriptor,
  AgentNode,
} from "../types.ts"
import type { AgentComposite } from "./AgentScopeContext.ts"
import {
  AgentScopeContext,
  readProvidedSeam,
} from "./AgentScopeContext.ts"
import {
  useScopedLatestRef,
  useSeamLayoutEffect,
} from "./useSeamEffects.ts"

/**
 * The one registration every entry hook shares: the descriptor read
 * through a latest-ref, registered in a layout effect, or contributed
 * to an enclosing composite. With `isNodeKept`, the entry has a node
 * identity, made in render so the places it renders can name it, and
 * kept by the provided seam: no hook of its own. Returns the node, or,
 * inside a composite, the node the composite gives its parts' places.
 *
 * With `build`, `input` is a function that builds the descriptor,
 * called once a render inside a provider and never outside one: with
 * no argument for `"plain"`, and with the enclosing composite, or
 * `null`, for `"composite"`. A descriptor is never called, even one
 * that is a function.
 *
 * Outside a provider (`scope` is `null`), it calls a context read, a
 * ref, and two layout effects, and does nothing else: the work a
 * provider needs is reached only where a scope exists, so a page with
 * no provider never loads it.
 */
const useEntryRegistration = (
  input:
    | AgentEntryDescriptor
    | (() => AgentEntryDescriptor)
    | AgentEntryBuilder,
  isNodeKept: boolean,
  build: "composite" | "none" | "plain",
): AgentNode | null => {
  const scope = useContext(AgentScopeContext)

  // A plain builder is called with no argument, as in 2.17.0, so its
  // `arguments` and its defaulted parameters see what they did.
  const descriptor = (
    scope && build === "plain"
      ? (input as () => AgentEntryDescriptor)()
      : scope && build === "composite"
        ? (input as AgentEntryBuilder)(
            scope.composite?.view ?? null,
          )
        : input
  ) as AgentEntryDescriptor

  // Also this component's identity as a composite's part, for its
  // whole life: the ref object never changes, so it costs nothing more.
  // Outside a provider it is never read.
  const latest = useScopedLatestRef(scope, descriptor)

  // A part registers nothing, so it makes no node.
  const node =
    isNodeKept && scope && !scope.composite
      ? readProvidedSeam().readEntryNode(
          latest,
          scope.registry,
        )
      : null

  useSeamLayoutEffect(
    () =>
      scope
        ? readProvidedSeam().registerEntry(
            scope,
            latest,
            node,
          )
        : undefined,
    [scope, latest, node],
  )

  return scope?.composite ? scope.composite.owner : node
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
 * The descriptor is never called, even one that is a function: to
 * build it only inside a provider, use `useBuiltAgentEntry`.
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
  useEntryRegistration(descriptor, false, "none")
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
  descriptor: AgentEntryDescriptor,
): AgentNode | null =>
  useEntryRegistration(descriptor, true, "none")

/**
 * A function that builds a descriptor, for
 * `useBuiltAgentEntryInComposite`. It is given the
 * `AgentCompositeScope` its entry contributes to, or `null` when the
 * entry registers on its own.
 */
export type AgentEntryBuilder = (
  composite: AgentComposite | null,
) => AgentEntryDescriptor

/**
 * `useAgentEntry`, with a function that builds the descriptor in
 * place of the descriptor. Inside a provider, it is called once a
 * render, with no argument; outside one, never, so a component that
 * renders outside a provider builds no descriptor and none of its
 * callbacks.
 */
export const useBuiltAgentEntry = (
  build: () => AgentEntryDescriptor,
): void => {
  useEntryRegistration(build, false, "plain")
}

/** `useAgentEntryNode`, with a builder: see `useBuiltAgentEntry`. */
export const useBuiltAgentEntryNode = (
  build: () => AgentEntryDescriptor,
): AgentNode | null =>
  useEntryRegistration(build, true, "plain")

/**
 * `useBuiltAgentEntry`, whose builder is given the composite its entry
 * contributes to, or `null`, so a part can choose what it gives:
 * `Picker` gives its value only when every composite up to the entry,
 * through `outer`, has a kind that takes it.
 */
export const useBuiltAgentEntryInComposite = (
  build: AgentEntryBuilder,
): void => {
  useEntryRegistration(build, false, "composite")
}

/**
 * `useBuiltAgentEntryNode`, whose builder is given the composite: see
 * `useBuiltAgentEntryInComposite`.
 */
export const useBuiltAgentEntryNodeInComposite = (
  build: AgentEntryBuilder,
): AgentNode | null =>
  useEntryRegistration(build, true, "composite")
