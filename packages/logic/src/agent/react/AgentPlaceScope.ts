import type { ReactNode } from "react"
import { createElement, useContext } from "react"

import type { AgentElement } from "../types.ts"
import { AgentScopeContext } from "./AgentScopeContext.ts"
import {
  useChildScope,
  useScopeNode,
} from "./useScopeNode.ts"
import {
  useScopedLatestRef,
  useSeamLayoutEffect,
} from "./useSeamEffects.ts"

export type AgentPlaceScopeProps = {
  children?: ReactNode
  getElement?: () => AgentElement | null
  /** `false` while a tab panel or an accordion section is closed. */
  getIsShown?: () => boolean
  /**
   * **Author text**: a tab's title, a legend, a dialog's title. Never
   * text from inside a hidden region, and never user data.
   */
  label: string
}

/**
 * A named region an entry sits in: a tab panel, an accordion section,
 * a dialog. Entries inside carry its label in `place`, through the
 * **logical** tree, so a portaled dialog's fields stay in the dialog's
 * place even though their DOM sits under `<body>`.
 */
export const AgentPlaceScope = (
  props: AgentPlaceScopeProps,
) => {
  const scope = useContext(AgentScopeContext)

  const latest = useScopedLatestRef(scope, props)

  const node = useScopeNode(scope)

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
          return latest.current.label
        },
      },
      { node, parent: scope.parent },
    ).release
  }, [scope, node, latest])

  const childScope = useChildScope(scope, node)

  return createElement(
    AgentScopeContext.Provider,
    { value: childScope },
    props.children,
  )
}
