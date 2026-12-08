import { createElement, useContext } from "react"

import type { AgentNode, AgentRegistry } from "../types.ts"
import type { AgentOwnedPlaceScopeProps } from "./AgentOwnedPlaceScope.ts"
import type { AgentRowScopeProps } from "./AgentRowScope.ts"
import type {
  AgentEntryRef,
  AgentProvidedSeam,
} from "./AgentScopeContext.ts"
import { AgentScopeContext } from "./AgentScopeContext.ts"
import { CONTROL_TRACKING } from "./controlTracking.ts"
import { ELEMENT_TRACKING } from "./elementTracking.ts"
import { createLiveDescriptor } from "./liveDescriptor.ts"
import { usePlaceScope } from "./usePlaceScope.ts"
import {
  useChildScope,
  useScopeNode,
} from "./useScopeNode.ts"
import {
  useScopedLatestRef,
  useSeamLayoutEffect,
} from "./useSeamEffects.ts"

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
 * `AgentRowScope` inside a provider: a row node under the enclosing
 * scope, registered in a layout effect, with its label read when the
 * engine reads. A new `rowKey` is a new node, so the entries inside
 * get new refs.
 */
const AgentRow = (props: AgentRowScopeProps) => {
  const scope = useContext(AgentScopeContext)

  const latest = useScopedLatestRef(scope, props)

  const node = useScopeNode(scope, props.rowKey)

  const { rowKey } = props

  useSeamLayoutEffect(() => {
    if (!scope || !node) {
      return undefined
    }

    return scope.registry.registerRow(
      {
        get isLabelChecked() {
          return latest.current.isLabelChecked
        },
        rowKey,
        get rowLabel() {
          return latest.current.rowLabel
        },
      },
      { node, parent: scope.parent },
    ).release
  }, [scope, node, latest, rowKey])

  const childScope = useChildScope(scope, node)

  return createElement(
    AgentScopeContext.Provider,
    { value: childScope },
    props.children,
  )
}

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
  Row: AgentRow,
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
