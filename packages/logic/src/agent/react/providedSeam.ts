import type { AgentNode, AgentRegistry } from "../types.ts"
import type { AgentOwnedPlaceScopeProps } from "./AgentOwnedPlaceScope.ts"
import type {
  AgentEntryRef,
  AgentProvidedSeam,
} from "./AgentScopeContext.ts"
import { CONTROL_TRACKING } from "./controlTracking.ts"
import { ELEMENT_TRACKING } from "./elementTracking.ts"
import { createLiveDescriptor } from "./liveDescriptor.ts"
import { usePlaceScope } from "./usePlaceScope.ts"

/**
 * Each entry's node in each registry, by its latest-ref. Kept here,
 * never on the ref: React's development server renderer seals the
 * objects `useRef` returns, so a field added to one throws.
 */
const entryNodes = new WeakMap<
  AgentEntryRef,
  WeakMap<AgentRegistry, AgentNode>
>()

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
  latest: AgentEntryRef,
  registry: AgentRegistry,
): AgentNode => {
  const nodes =
    entryNodes.get(latest) ??
    new WeakMap<AgentRegistry, AgentNode>()

  entryNodes.set(latest, nodes)

  const node = nodes.get(registry) ?? registry.createNode()

  nodes.set(registry, node)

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
 * imports it, and installs it, so a page with no provider never loads
 * it: see `AgentProvidedSeam`.
 */
export const PROVIDED_SEAM: AgentProvidedSeam = {
  ...CONTROL_TRACKING,
  ...ELEMENT_TRACKING,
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
