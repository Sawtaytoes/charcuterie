import type {
  FunctionComponentElement,
  ProviderProps,
  ReactNode,
} from "react"
import { createElement, useContext } from "react"

import type { AgentElement, AgentNode } from "../types.ts"
import type { AgentScope } from "./AgentScopeContext.ts"
import {
  AgentScopeContext,
  readProvidedSeam,
} from "./AgentScopeContext.ts"

export type AgentOwnedPlaceScopeProps = {
  children?: ReactNode
  getElement?: () => AgentElement | null
  /** `false` while a tab panel or an accordion section is closed. */
  getIsShown?: () => boolean
  /**
   * The label, read when the engine reads, for a place named by an
   * element it renders, such as a tab panel named by its tab:
   * `() => readAgentName(tab).text`. Read inside the read, so the read
   * checks every source of the name again at its end.
   */
  getLabel: () => string
  /**
   * The entry this place belongs to, from `useAgentEntryNode`: a tab
   * panel belongs to its `Tabs`, a section to its `Accordion`.
   * **`null` inside a provider means an owner that cannot be found**,
   * and the place is hidden, with everything in it: it fails closed.
   */
  owner: AgentNode | null
}

/**
 * A place a control renders and owns: a tab panel, an accordion
 * section. Whether it is shown, and its name, tell the owner's value,
 * so the engine keeps the place out of every output the owner's
 * privacy would refuse. An owner that is hidden, read-denied, or
 * unreadable takes everything in the place along. Otherwise it is
 * `AgentPlaceScope`.
 *
 * Outside a provider it registers nothing, as before. Inside one, it
 * renders the place the provider brought, so a page with no provider
 * never loads the place scope's code. Adding or removing a provider
 * above it remounts its children.
 */
export const AgentOwnedPlaceScope = (
  props: AgentOwnedPlaceScopeProps,
): FunctionComponentElement<
  ProviderProps<AgentScope | null>
> => {
  const scope = useContext(AgentScopeContext)

  return createElement(
    AgentScopeContext.Provider,
    { value: scope },
    scope
      ? createElement(readProvidedSeam().OwnedPlace, props)
      : props.children,
  )
}
