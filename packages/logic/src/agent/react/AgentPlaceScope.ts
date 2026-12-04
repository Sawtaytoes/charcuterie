import type { ReactNode } from "react"

import type { AgentElement } from "../types.ts"
import { usePlaceScope } from "./usePlaceScope.ts"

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

const readLabel = (props: AgentPlaceScopeProps) =>
  props.label

const UNOWNED = { isOwned: false } as const

/**
 * A named region an entry sits in: a tab panel, an accordion section,
 * a dialog. Entries inside carry its label in `place`, through the
 * **logical** tree, so a portaled dialog's fields stay in the dialog's
 * place even though their DOM sits under `<body>`.
 *
 * A place a control renders and owns, such as a tab panel, uses
 * `AgentOwnedPlaceScope` instead.
 */
export const AgentPlaceScope = (
  props: AgentPlaceScopeProps,
) => usePlaceScope(props, readLabel, UNOWNED)
