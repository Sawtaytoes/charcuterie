import type { ReactNode } from "react"
import { createElement, useContext } from "react"

import type { AgentElement, AgentNode } from "../types.ts"
import { AgentScopeContext } from "./AgentScopeContext.ts"
import {
  useChildScope,
  useScopeNode,
} from "./useScopeNode.ts"
import {
  useScopedLatestRef,
  useSeamLayoutEffect,
} from "./useSeamEffects.ts"

/** What every place scope takes, whatever names it. */
export type PlaceScopeProps = {
  children?: ReactNode
  getElement?: () => AgentElement | null
  getIsShown?: () => boolean
}

/**
 * Where a place sits: under the enclosing scope, or under the entry
 * that owns it. An owned place whose owner is `null` cannot be placed
 * under it, so it is hidden, never left to the enclosing scope, whose
 * privacy may be looser.
 */
export type PlaceParent =
  | { isOwned: false }
  | { isOwned: true; owner: AgentNode | null }

/**
 * The one place scope `AgentPlaceScope` and `AgentOwnedPlaceScope`
 * share: it registers a place whose label `readLabel` reads, through
 * the latest props, when the engine reads.
 */
export const usePlaceScope = <
  Props extends PlaceScopeProps,
>(
  props: Props,
  readLabel: (props: Props) => string,
  placeParent: PlaceParent,
) => {
  const scope = useContext(AgentScopeContext)

  const latest = useScopedLatestRef(scope, props)

  const node = useScopeNode(scope)

  const owner = placeParent.isOwned
    ? placeParent.owner
    : null

  const isOwnerMissing =
    placeParent.isOwned && owner === null

  useSeamLayoutEffect(() => {
    if (!scope || !node) {
      return undefined
    }

    return scope.registry.registerPlace(
      {
        getElement: () =>
          latest.current.getElement?.() ?? null,
        getIsShown: () =>
          latest.current.getIsShown?.() ?? true,
        get label() {
          return readLabel(latest.current)
        },
      },
      {
        node,
        parent: owner ?? scope.parent,
        ...(isOwnerMissing
          ? { marks: { isHidden: true } }
          : {}),
      },
    ).release
  }, [
    scope,
    node,
    latest,
    readLabel,
    owner,
    isOwnerMissing,
  ])

  const childScope = useChildScope(scope, node)

  return createElement(
    AgentScopeContext.Provider,
    { value: childScope },
    props.children,
  )
}
