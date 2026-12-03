import type { ReactNode } from "react"
import { createElement, useContext } from "react"

import { AgentScopeContext } from "./AgentScopeContext.ts"
import {
  useChildScope,
  useScopeNode,
} from "./useScopeNode.ts"
import {
  useScopedLatestRef,
  useSeamLayoutEffect,
} from "./useSeamEffects.ts"

export type AgentRowScopeProps = {
  children?: ReactNode
  /** The row's own key. A new key is a new row, and its entries get new refs. */
  rowKey: string
  /** The row's full name, under the same contract as a place's label. */
  rowLabel?: string
}

/**
 * A repeated row, made explicit: `DataTable`, `GroupedList`, and
 * `Board` will provide one per row, and an app that renders its own
 * rows wraps each one. Entries inside carry `row` and bind to the
 * `rowKey`, never to nearby text.
 */
export const AgentRowScope = (
  props: AgentRowScopeProps,
) => {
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
