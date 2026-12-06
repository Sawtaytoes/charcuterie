import type { ReactNode } from "react"
import {
  createElement,
  useContext,
  useMemo,
  useState,
} from "react"

import { createAgentRegistry } from "../createAgentRegistry.ts"
import type { AgentRegistry } from "../types.ts"
import {
  AgentMarksContext,
  NO_MARKS,
} from "./AgentMarksContext.ts"
import type { AgentScope } from "./AgentScopeContext.ts"
import { AgentScopeContext } from "./AgentScopeContext.ts"
import { installElementTracking } from "./agentElements.ts"
import { ELEMENT_TRACKING } from "./elementTracking.ts"
import { PROVIDED_SEAM } from "./providedSeam.ts"
import { useScopeNode } from "./useScopeNode.ts"
import { useSeamLayoutEffect } from "./useSeamEffects.ts"

export type AgentRegistryProviderProps = {
  children?: ReactNode
  /**
   * A registry made by the app, so it can hand the same one to
   * `createAgentBridge` — even one loaded later with
   * `import("@charcuterie/logic/agent")`. Without it, the provider
   * makes its own, and `useAgentRegistry` returns it.
   */
  registry?: AgentRegistry
}

/**
 * The opt-in. **Nothing registers outside it**: every `useAgentEntry`
 * and scope below it is a no-op without one, so an app that never
 * renders it pays for nothing but the seam's code.
 *
 * Registration happens in effects, which a server render never runs,
 * so a server render registers nothing either.
 *
 * Nested inside another provider, it keeps what the enclosing scope
 * says about privacy. Given the same registry, it changes nothing:
 * entries below keep their logical parent, so content portaled out of
 * a hidden `AgentRegion` stays hidden. With a new registry, below
 * another provider or an `AgentRegion`, it registers one region there
 * that carries the marks of every `AgentRegion` above it, and
 * everything below sits under that region.
 *
 * Render it from the first render. Adding or removing it above a
 * component that is already mounted remounts the content that
 * component's agent places own, such as a `Tabs` panel or an
 * `Accordion` section.
 */
export const AgentRegistryProvider = ({
  children,
  registry,
}: AgentRegistryProviderProps) => {
  // Before anything below can have a node, and only on a page that
  // renders a provider: see `trackAgentElement`.
  installElementTracking(ELEMENT_TRACKING)

  const outerScope = useContext(AgentScopeContext)

  // Made once, and cheap: a `Map` and twelve random bytes. Used only
  // when the app passes no registry of its own.
  const [ownRegistry] = useState(() =>
    createAgentRegistry(),
  )

  const activeRegistry = registry ?? ownRegistry

  const isReused = outerScope?.registry === activeRegistry

  const inheritedMarks = useContext(AgentMarksContext)

  // Decided by where the provider sits, never by the marks' values,
  // so lifting a mark does not change the scope and re-register the
  // entries below: `NO_MARKS` itself means no region is above.
  const isCarryingMarks =
    !isReused &&
    (outerScope !== null || inheritedMarks !== NO_MARKS)

  // The new registry's stand-in for the regions above, made in render
  // so children can name it as their parent before it registers.
  const carrierNode = useScopeNode(
    isCarryingMarks
      ? {
          composite: null,
          parent: null,
          registry: activeRegistry,
          seam: PROVIDED_SEAM,
        }
      : null,
  )

  const { isHidden, isSecret } = inheritedMarks

  useSeamLayoutEffect(() => {
    if (!isCarryingMarks || !carrierNode) {
      return undefined
    }

    return activeRegistry.registerRegion(
      {},
      {
        marks: { isHidden, isSecret },
        node: carrierNode,
        parent: null,
      },
    ).release
  }, [
    activeRegistry,
    carrierNode,
    isCarryingMarks,
    isHidden,
    isSecret,
  ])

  const newScope = useMemo(
    (): AgentScope => ({
      composite: null,
      parent: isCarryingMarks ? carrierNode : null,
      registry: activeRegistry,
      // The work the seam's hooks do inside a provider, which a page
      // with no provider never loads.
      seam: PROVIDED_SEAM,
    }),
    [activeRegistry, carrierNode, isCarryingMarks],
  )

  return createElement(
    AgentScopeContext.Provider,
    { value: isReused ? outerScope : newScope },
    children,
  )
}

/** The registry the nearest provider holds, or `null` outside one. */
export const useAgentRegistry = (): AgentRegistry | null =>
  useContext(AgentScopeContext)?.registry ?? null
