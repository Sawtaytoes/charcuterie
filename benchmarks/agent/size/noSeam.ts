/**
 * `@charcuterie/logic/agent/react` with nothing in it, for
 * `measure.ts --without-seam`. Each export keeps the shape `ui` calls
 * and does what the real one does outside a provider, and no more: a
 * control hook returns the caller's ref, an entry hook registers
 * nothing, a scope renders its children, and a reader reads nothing.
 * Every function here is free of side effects, so the bundler drops a
 * call whose result is unused, with the descriptor builder passed to
 * it, and with any `ui` helper only that builder reached. What remains
 * is the code a component runs whatever the seam does, such as passing
 * a ref through or choosing a row scope.
 *
 * A screen built with it does not run as a page; it is measured only.
 */

import type { ReactNode, Ref } from "react"

type Children = { children?: ReactNode }

const renderChildren = ({
  children,
}: Children): ReactNode => children

const passRef = <Value>(ref: Ref<Value> | undefined) => ref

const nothing = (): undefined => undefined

const noElement = (): null => null

export const AgentCompositeScope = renderChildren

export const AgentOwnedPlaceScope = renderChildren

export const AgentPlaceScope = renderChildren

export const AgentRegion = renderChildren

export const AgentRegistryProvider = renderChildren

export const AgentRowScope = renderChildren

export const attachAgentElement = nothing

export const createAgentRegistry = nothing

export const findAgentElement = noElement

export const getIsAgentChange = (): boolean => false

export const readAgentControlParts = nothing

export const readAgentMark = nothing

export const readAgentName = nothing

export const readAgentNameExcluding = nothing

export const requireAgentElement = noElement

export const trackAgentControlPart = nothing

export const trackAgentElement = () => nothing

export const useAgentControl = passRef

export const useAgentEntry = nothing

export const useAgentEntryNode = noElement

export const useAgentRegistry = noElement

export const useBuiltAgentControl = passRef

export const useBuiltAgentEntry = nothing

export const useBuiltAgentEntryInComposite = nothing

export const useBuiltAgentEntryNode = noElement

export const useBuiltAgentEntryNodeInComposite = noElement

export const useNativeAgentControl = passRef
