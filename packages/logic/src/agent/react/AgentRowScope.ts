import type {
  FunctionComponentElement,
  ProviderProps,
  ReactNode,
} from "react"
import { createElement, useContext } from "react"

import type { AgentScope } from "./AgentScopeContext.ts"
import {
  AgentScopeContext,
  readProvidedSeam,
} from "./AgentScopeContext.ts"

export type AgentRowScopeProps = {
  children?: ReactNode
  /**
   * `true` withholds `rowLabel` from every output, with
   * `isRowWithheld`, when it spells private text that a control's name
   * left out in the same read, as a place's label is withheld. It does
   * not search the rest of the page, so never pass a secret or hidden
   * text. A secret value in it is scrubbed either way. Off by
   * default, as in 3.0.0.
   * `@charcuterie/ui`'s `DataTable`, `GroupedList`, `Board`, and
   * `ReorderList` turn it on. The next major turns it on for every row.
   */
  isLabelChecked?: boolean
  /** The row's own key. A new key is a new row, and its entries get new refs. */
  rowKey: string
  /** The row's full name, under the same contract as a place's label. */
  rowLabel?: string
}

/**
 * A repeated row, made explicit: `DataTable`, `GroupedList`, `Board`,
 * and `ReorderList` provide one per row, and an app that renders its
 * own rows wraps each one. Entries inside carry `row` and bind to the
 * `rowKey`, never to nearby text.
 *
 * Outside a provider it registers nothing, as before. Inside one, it
 * renders the row the provider brought, so a page with no provider
 * never loads the row's registration code.
 */
export const AgentRowScope = (
  props: AgentRowScopeProps,
): FunctionComponentElement<
  ProviderProps<AgentScope | null>
> => {
  const scope = useContext(AgentScopeContext)

  return createElement(
    AgentScopeContext.Provider,
    { value: scope },
    scope
      ? createElement(readProvidedSeam().Row, props)
      : props.children,
  )
}
