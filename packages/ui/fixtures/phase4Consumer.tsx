/**
 * A strict consumer of what `@charcuterie/logic` 2.15.0 added to the
 * seam: `useAgentEntryNode`, `AgentOwnedPlaceScope`, and its props. It
 * compiles against those published declarations, and
 * `publishedTypes.test.ts` checks it still compiles against this head,
 * as `oldConsumer.tsx` does for 2.14.0 and 4.31.1.
 *
 * Each usage is in a shape a consumer writes: a wrapper with its
 * return type annotated, an `interface` that extends the props type,
 * and a hook passed where its published type is expected.
 */

import type { AgentEntryDescriptor } from "@charcuterie/logic/agent"
import type {
  AgentName,
  AgentNode,
  AgentOwnedPlaceScopeProps,
} from "@charcuterie/logic/agent/react"
import {
  AgentOwnedPlaceScope,
  readAgentName,
  useAgentEntryNode,
} from "@charcuterie/logic/agent/react"
import type { ReactElement, ReactNode } from "react"

/** A wrapper whose return type says what the published hook returns. */
export const useOwnerNode = (
  entry: AgentEntryDescriptor,
): AgentNode | null => useAgentEntryNode(entry)

/** The hook, kept where its published type is expected. */
export const ownerHook: (
  descriptor: AgentEntryDescriptor,
) => AgentNode | null = useAgentEntryNode

export interface PanelPlaceProps
  extends AgentOwnedPlaceScopeProps {
  panelKey: string
}

/** The place, rendered by a wrapper whose return type is annotated. */
export const renderPanelPlace = ({
  panelKey,
  ...props
}: PanelPlaceProps): ReactNode => (
  <AgentOwnedPlaceScope {...props}>
    {panelKey}
  </AgentOwnedPlaceScope>
)

/** The place called as a function, its result kept as an element. */
export const callPanelPlace = (
  props: AgentOwnedPlaceScopeProps,
): ReactElement => AgentOwnedPlaceScope(props)

/** A name read by a function typed as the published one. */
export const readName: (element: Element) => AgentName =
  readAgentName

export const isNameHidden = (element: Element): boolean => {
  const { hasHiddenText, text }: AgentName =
    readAgentName(element)

  return hasHiddenText && text === ""
}
