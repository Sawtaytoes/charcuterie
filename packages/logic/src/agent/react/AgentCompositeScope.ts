import type { ReactNode } from "react"
import {
  createElement,
  useContext,
  useMemo,
  useState,
} from "react"

import type {
  AgentElement,
  AgentEntryDescriptor,
} from "../types.ts"
import type { AgentScope } from "./AgentScopeContext.ts"
import { AgentScopeContext } from "./AgentScopeContext.ts"
import { createCompositeDescriptor } from "./liveDescriptor.ts"
import { useScopeNode } from "./useScopeNode.ts"
import {
  useScopedLatestRef,
  useSeamLayoutEffect,
} from "./useSeamEffects.ts"

export type AgentCompositeScopeProps = {
  children?: ReactNode
  /**
   * The composite's own fields; they win over every contribution.
   * `getElement` is required: it is the composite's **anchor**, such as
   * its trigger's element, and the whole entry takes the marks around
   * it. A composite whose anchor is missing or `null` is withheld.
   */
  descriptor: AgentEntryDescriptor & {
    getElement: () => AgentElement | null
  }
}

/**
 * One control, one entry. `Picker` renders `Listbox`, which clones a
 * `Button`: three registrations with one name, which the duplicate
 * rule would make ambiguous. The outer component opens this scope,
 * and every `useAgentEntry` inside it contributes instead of
 * registering. The composite registers **one** descriptor: its own
 * fields, then each missing field from the first contribution that
 * sets it, in mount order.
 *
 * A composite inside another composite contributes its merged
 * descriptor to the outer one.
 *
 * A part's places, such as a `Tabs` part's panels, belong to the
 * composite's entry: `useAgentEntry` returns the composite's node, so
 * a composite that is read-denied or hidden withholds them too.
 *
 * Only entries in the composite's **own** scope contribute. A place, a
 * row, or a region inside the composite starts a new scope, and the
 * entries inside it register on their own, under it. So a portaled
 * list inside a hidden region stays hidden: its choices never merge
 * into a composite that sits outside the region.
 */
export const AgentCompositeScope = ({
  children,
  descriptor,
}: AgentCompositeScopeProps) => {
  const scope = useContext(AgentScopeContext)

  // Also this composite's identity as a part of an outer composite.
  const latest = useScopedLatestRef(scope, descriptor)

  // Only an outermost composite registers, so only it makes a node.
  const node = useScopeNode(scope?.composite ? null : scope)

  const owner = scope?.composite
    ? scope.composite.owner
    : node

  // Each part's place is the order it first mounted in — React runs
  // layout effects in tree order — and it keeps that place while the
  // composite stays mounted. A part that Suspense hides leaves
  // `active`, so reads skip it, and comes back to the same place.
  const [parts] = useState(() => ({
    active: new Map<object, AgentEntryDescriptor>(),
    nextPosition: 0,
    positions: new WeakMap<object, number>(),
  }))

  useSeamLayoutEffect(() => {
    if (!scope) {
      return undefined
    }

    const getOrderedParts = () =>
      [...parts.active]
        .sort(
          ([first], [second]) =>
            (parts.positions.get(first) ?? 0) -
            (parts.positions.get(second) ?? 0),
        )
        .map(([, contribution]) => contribution)

    const live = createCompositeDescriptor(
      () => latest.current,
      getOrderedParts,
    )

    if (scope.composite) {
      return scope.composite.contribute(latest, live)
    }

    return scope.registry.register(live, {
      ...(node ? { node } : {}),
      parent: scope.parent,
    }).release
  }, [scope, latest, parts, node])

  const childScope = useMemo(
    (): AgentScope | null =>
      scope
        ? {
            ...scope,
            composite: {
              contribute: (contributor, contribution) => {
                if (!parts.positions.has(contributor)) {
                  parts.positions.set(
                    contributor,
                    parts.nextPosition,
                  )

                  parts.nextPosition += 1
                }

                parts.active.set(contributor, contribution)

                // A contribution is a change to the composite's entry.
                scope.registry.markChanged()

                return () => {
                  if (
                    parts.active.get(contributor) ===
                    contribution
                  ) {
                    parts.active.delete(contributor)

                    scope.registry.markChanged()
                  }
                }
              },
              owner,
            },
          }
        : null,
    [scope, parts, owner],
  )

  return createElement(
    AgentScopeContext.Provider,
    { value: childScope },
    children,
  )
}
