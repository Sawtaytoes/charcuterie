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

type AgentPlaceLabel =
  | {
      getLabel?: never
      /**
       * **Author text**: a tab's title, a legend, a dialog's title.
       * Never text from inside a hidden region, and never user data.
       */
      label: string
    }
  | {
      /**
       * The label read when the engine reads, for a place named by
       * an element it renders, such as a tab panel named by its tab:
       * `() => readAgentName(tab).text`. Read inside the read, so the read
       * checks every source of the name again at its end.
       */
      getLabel: () => string
      label?: never
    }

export type AgentPlaceScopeProps = AgentPlaceLabel & {
  children?: ReactNode
  getElement?: () => AgentElement | null
  /** `false` while a tab panel or an accordion section is closed. */
  getIsShown?: () => boolean
  /**
   * The entry this place belongs to, from `useAgentEntry`: a tab
   * panel belongs to its `Tabs`, a section to its `Accordion`. Whether
   * the place is shown, and its name, tell the entry's value, so the
   * engine keeps the place out of every output that entry's privacy
   * would refuse. Left out, the place sits under the enclosing scope.
   * **`null` inside a provider means an owner that cannot be found**,
   * and the place is hidden, with everything in it: it fails closed.
   */
  owner?: AgentNode | null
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

  const owner = props.owner ?? null

  // Owned, but the owner is unknown: withheld, never left to the
  // enclosing scope, whose privacy may be looser.
  const isOwnerMissing = "owner" in props && owner === null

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
          const current = latest.current

          return current.getLabel
            ? current.getLabel()
            : current.label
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
  }, [scope, node, latest, owner, isOwnerMissing])

  const childScope = useChildScope(scope, node)

  return createElement(
    AgentScopeContext.Provider,
    { value: childScope },
    props.children,
  )
}
