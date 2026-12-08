/**
 * A strict consumer of what `@charcuterie/logic` 2.15.0 added to the
 * seam: `useAgentEntryNode`, `AgentOwnedPlaceScope`, and its props. It
 * compiles against those published declarations, and
 * `publishedTypes.test.ts` checks it still compiles against this head,
 * as `oldConsumer.tsx` does for 2.14.0 and 4.31.1.
 *
 * Each usage is in a shape a consumer writes: a wrapper with its
 * return type annotated, an `interface` that extends the props type,
 * a hook passed where its published type is expected, a type taken
 * from a hook's parameters, a scope value built from the fields each
 * scope's published return type names, and the element tracking
 * `@charcuterie/ui` 4.32.0 exported from its source path.
 */

import type { AgentEntryDescriptor } from "@charcuterie/logic/agent"
import type {
  AgentName,
  AgentNode,
  AgentOwnedPlaceScopeProps,
  AgentRegistry,
} from "@charcuterie/logic/agent/react"
import {
  type AgentCompositeScope,
  AgentOwnedPlaceScope,
  type AgentPlaceScope,
  type AgentRegistryProvider,
  type AgentRowScope,
  readAgentName,
  type useAgentEntry,
  useAgentEntryNode,
} from "@charcuterie/logic/agent/react"
import {
  requireAgentElement,
  trackAgentElement,
} from "@charcuterie/ui/src/agentNames.ts"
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

/**
 * `readAgentName` passed straight to `map`, which also passes each
 * index and the array: it takes the element alone.
 */
export const readNames = (
  elements: readonly Element[],
): AgentName[] => elements.map(readAgentName)

export const isNameHidden = (element: Element): boolean => {
  const { hasHiddenText, text }: AgentName =
    readAgentName(element)

  return hasHiddenText && text === ""
}

/** The kind a hook's descriptor takes, read from its parameters. */
export type EntryKind = Parameters<
  typeof useAgentEntry
>[0]["kind"]

export type NodeEntryKind = Parameters<
  typeof useAgentEntryNode
>[0]["kind"]

export const entryKinds: readonly [
  EntryKind,
  NodeEntryKind,
] = ["button", "singlePicker"]

/** The value a scope's element provides, from its return type. */
type ScopeValue<
  Scope extends (...args: never[]) => {
    props: { value: unknown }
  },
> = ReturnType<Scope>["props"]["value"]

/** A scope value built from the fields 2.15.0 published. */
const toScope = (registry: AgentRegistry) => ({
  composite: null,
  parent: null,
  registry,
})

export const toScopeValues = (
  registry: AgentRegistry,
): [
  ScopeValue<typeof AgentRegistryProvider>,
  ScopeValue<typeof AgentCompositeScope>,
  ScopeValue<typeof AgentPlaceScope>,
  ScopeValue<typeof AgentRowScope>,
  ScopeValue<typeof AgentOwnedPlaceScope>,
] => [
  toScope(registry),
  toScope(registry),
  toScope(registry),
  toScope(registry),
  toScope(registry),
]

/** The element tracking, at the source path 4.32.0 exported it from. */
export const trackPanel: (
  node: AgentNode,
  instanceId: string,
  key: string,
) => (element: Element | null) => (() => void) | undefined =
  trackAgentElement

export const requirePanel: (
  node: AgentNode,
  instanceId: string,
  key: string,
) => Element = requireAgentElement

/** `true` only when `Actual` and `Expected` are exactly one type. */
type IsExact<Actual, Expected> =
  (<Probe>() => Probe extends Actual ? 1 : 2) extends <
    Probe,
  >() => Probe extends Expected ? 1 : 2
    ? true
    : false

/** The element tracking's exact 4.32.0 signatures, not only assignable ones. */
export const isTrackExact: IsExact<
  typeof trackAgentElement,
  (
    node: AgentNode,
    instanceId: string,
    key: string,
  ) => (element: Element | null) => (() => void) | undefined
> = true

export const isRequireExact: IsExact<
  typeof requireAgentElement,
  (
    node: AgentNode,
    instanceId: string,
    key: string,
  ) => Element
> = true

export const isRequireNodeExact: IsExact<
  Parameters<typeof requireAgentElement>[0],
  AgentNode
> = true
