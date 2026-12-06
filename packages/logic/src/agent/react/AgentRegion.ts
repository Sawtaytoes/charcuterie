import type { ComponentPropsWithoutRef } from "react"
import {
  createElement,
  useContext,
  useMemo,
  useRef,
} from "react"

import { AgentMarksContext } from "./AgentMarksContext.ts"
import { AgentScopeContext } from "./AgentScopeContext.ts"
import {
  useChildScope,
  useScopeNode,
} from "./useScopeNode.ts"
import { useSeamLayoutEffect } from "./useSeamEffects.ts"

export type AgentRegionProps =
  ComponentPropsWithoutRef<"div"> & {
    /**
     * The closed shadow roots a component inside made, so a mark in
     * one covers what its slots render. Return the roots as they are
     * when it is called, and throw when it cannot tell: a throw
     * withholds everything inside, and a stale list exposes it. See
     * `AgentRegionDescriptor`. A new function re-registers the region,
     * so keep it stable.
     */
    getShadowRoots?: () => readonly ShadowRoot[]
    /** Everything inside is left out of every output, as if it were not there. */
    isHidden?: boolean
    /** Every value inside is redacted. An agent can still fill it. */
    isSecret?: boolean
  }

/**
 * A `div` with the marks as data attributes, which cover its DOM
 * descendants, **and** as context, which covers content it portals
 * elsewhere: a dialog opened from inside a hidden region stays hidden
 * though its DOM sits under `<body>`. A plain `data-agent-hidden`
 * attribute covers DOM descendants only.
 *
 * Changing a mark re-registers the region under the same identity, so
 * entries inside keep their refs. Outside `AgentRegistryProvider`, it
 * is only the `div`.
 */
export const AgentRegion = ({
  children,
  getShadowRoots,
  isHidden = false,
  isSecret = false,
  ...divProps
}: AgentRegionProps) => {
  const scope = useContext(AgentScopeContext)

  const elementRef = useRef<HTMLDivElement>(null)

  const node = useScopeNode(scope)

  useSeamLayoutEffect(() => {
    if (!scope || !node) {
      return undefined
    }

    return scope.registry.registerRegion(
      {
        getElement: () => elementRef.current,
        ...(getShadowRoots ? { getShadowRoots } : {}),
      },
      {
        marks: { isHidden, isSecret },
        node,
        parent: scope.parent,
      },
    ).release
  }, [scope, node, isHidden, isSecret, getShadowRoots])

  const childScope = useChildScope(scope, node)

  const outerMarks = useContext(AgentMarksContext)

  const isHiddenBelow = outerMarks.isHidden || isHidden

  const isSecretBelow = outerMarks.isSecret || isSecret

  const marksBelow = useMemo(
    () => ({
      isHidden: isHiddenBelow,
      isSecret: isSecretBelow,
    }),
    [isHiddenBelow, isSecretBelow],
  )

  return createElement(
    AgentMarksContext.Provider,
    { value: marksBelow },
    createElement(
      AgentScopeContext.Provider,
      { value: childScope },
      createElement(
        "div",
        {
          ...divProps,
          "data-agent-hidden": isHidden ? "" : undefined,
          "data-agent-secret": isSecret ? "" : undefined,
          ref: elementRef,
        },
        children,
      ),
    ),
  )
}
