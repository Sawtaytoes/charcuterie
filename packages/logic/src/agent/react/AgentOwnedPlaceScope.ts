import type { ReactNode } from "react"

import type { AgentElement, AgentNode } from "../types.ts"
import { usePlaceScope } from "./usePlaceScope.ts"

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

const readLabel = (props: AgentOwnedPlaceScopeProps) =>
  props.getLabel()

/**
 * A place a control renders and owns: a tab panel, an accordion
 * section. Whether it is shown, and its name, tell the owner's value,
 * so the engine keeps the place out of every output the owner's
 * privacy would refuse. An owner that is hidden, read-denied, or
 * unreadable takes everything in the place along. Otherwise it is
 * `AgentPlaceScope`.
 */
export const AgentOwnedPlaceScope = (
  props: AgentOwnedPlaceScopeProps,
) =>
  usePlaceScope(props, readLabel, {
    isOwned: true,
    owner: props.owner,
  })
