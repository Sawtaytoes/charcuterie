import type { ReactNode } from "react"
import {
  createElement,
  useContext,
  useMemo,
  useState,
} from "react"

import type { AgentEntryDescriptor } from "../types.ts"
import type { AgentScope } from "./AgentScopeContext.ts"
import { AgentScopeContext } from "./AgentScopeContext.ts"
import {
  createLiveDescriptor,
  mergeDescriptors,
} from "./liveDescriptor.ts"
import {
  useScopedLatestRef,
  useSeamLayoutEffect,
} from "./useSeamEffects.ts"

export type AgentCompositeScopeProps = {
  children?: ReactNode
  /** The composite's own fields; they win over every contribution. */
  descriptor: AgentEntryDescriptor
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

  const latest = useScopedLatestRef(scope, descriptor)

  // Insertion order is mount order: React runs children's layout
  // effects in tree order.
  const [contributions] = useState(
    () => new Set<AgentEntryDescriptor>(),
  )

  useSeamLayoutEffect(() => {
    if (!scope) {
      return undefined
    }

    const live = createLiveDescriptor(() =>
      mergeDescriptors(latest.current, contributions),
    )

    if (scope.composite) {
      return scope.composite.contribute(live)
    }

    return scope.registry.register(live, {
      parent: scope.parent,
    }).release
  }, [scope, latest, contributions])

  const childScope = useMemo(
    (): AgentScope | null =>
      scope
        ? {
            ...scope,
            composite: {
              contribute: (contribution) => {
                contributions.add(contribution)

                return () => {
                  contributions.delete(contribution)
                }
              },
            },
          }
        : null,
    [scope, contributions],
  )

  return createElement(
    AgentScopeContext.Provider,
    { value: childScope },
    children,
  )
}
