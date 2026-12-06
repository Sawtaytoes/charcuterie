import type { AgentNode, AgentRegistry } from "../types.ts"
import type { AgentOwnedPlaceScopeProps } from "./AgentOwnedPlaceScope.ts"
import type {
  AgentEntryRef,
  AgentProvidedSeam,
} from "./AgentScopeContext.ts"
import { createLiveDescriptor } from "./liveDescriptor.ts"
import { usePlaceScope } from "./usePlaceScope.ts"

/** The latest-ref, which also keeps the entry's node in each registry. */
type NodeKeepingRef = AgentEntryRef & {
  nodes?: WeakMap<AgentRegistry, AgentNode>
}

/**
 * The entry's node in `registry`, made the first time it is asked.
 *
 * **One node per registry, made once.** A render may be thrown away,
 * such as a transition to another registry that suspends, so a render
 * never replaces a node: it only adds the first node for a registry it
 * has not seen. A committed render in the old registry then finds the
 * node it already registered, and the entry keeps its ref.
 */
const readEntryNode = (
  latest: NodeKeepingRef,
  registry: AgentRegistry,
): AgentNode => {
  latest.nodes ??= new WeakMap()

  const known = latest.nodes.get(registry)

  if (known) {
    return known
  }

  const node = registry.createNode()

  latest.nodes.set(registry, node)

  return node
}

const readOwnedLabel = (props: AgentOwnedPlaceScopeProps) =>
  props.getLabel()

/** `AgentOwnedPlaceScope` inside a provider: a place its owner keeps. */
const AgentOwnedPlace = (
  props: AgentOwnedPlaceScopeProps,
) =>
  usePlaceScope(props, readOwnedLabel, {
    isOwned: true,
    owner: props.owner,
  })

/**
 * The seam's work inside a provider. Only `AgentRegistryProvider`
 * imports it, so a page with no provider never loads it: see
 * `AgentProvidedSeam`.
 */
export const PROVIDED_SEAM: AgentProvidedSeam = {
  OwnedPlace: AgentOwnedPlace,
  readEntryNode,
  registerEntry: (scope, latest, node) => {
    const live = createLiveDescriptor(() => latest.current)

    if (scope.composite) {
      return scope.composite.contribute(latest, live)
    }

    return scope.registry.register(live, {
      ...(node ? { node } : {}),
      parent: scope.parent,
    }).release
  },
}
