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
  AgentKind,
  AgentNode,
  AgentRegistry,
} from "../types.ts"
import type { AgentScope } from "./AgentScopeContext.ts"
import { AgentScopeContext } from "./AgentScopeContext.ts"
import {
  createCompositeDescriptor,
  createLiveDescriptor,
  createPassRead,
} from "./liveDescriptor.ts"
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

type CompositeParts = {
  active: Map<object, AgentEntryDescriptor>
  nextPosition: number
  node: AgentNode | null
  /**
   * The composite's own fields, read through its latest-ref, with
   * `kind` read through `readOwnKind`.
   */
  own: AgentEntryDescriptor
  positions: WeakMap<object, number>
  /**
   * The composite's own `kind`, read once a pass, so a part that asks
   * for it while the composite merges reads the same call the merge
   * does.
   */
  readOwnKind: () => AgentKind | undefined
  registry: AgentRegistry | null
}

const createParts = (
  registry: AgentRegistry | null,
  latest: { current: AgentEntryDescriptor },
): CompositeParts => {
  const readOwnKind = createPassRead(
    (): AgentKind | undefined => latest.current.kind,
  )

  return {
    active: new Map(),
    nextPosition: 0,
    node: registry?.createNode() ?? null,
    own: createLiveDescriptor(() => latest.current, {
      get kind() {
        return readOwnKind() as AgentKind
      },
    }),
    positions: new WeakMap(),
    readOwnKind,
    registry,
  }
}

/**
 * A nested composite's anchor, for the region that carries its marks
 * to its places. A missing anchor throws, so the read drops what is
 * under it: as with an outermost composite, nothing then shows the
 * places are outside a hidden region.
 */
const requireAnchor = (
  element: AgentElement | null,
): AgentElement => {
  if (element === null) {
    throw new Error("no anchor")
  }

  return element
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
 * composite's entry: `useAgentEntryNode` returns the composite's node, so
 * a composite that is read-denied or hidden withholds them too. A
 * nested composite still registers no entry, but its places sit under
 * a region its own anchor marks, under the outer owner: an inner
 * anchor that is hidden or secret covers its own places, and the
 * outer entry's privacy covers them all.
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

  // Each part's place is the order it first mounted in — React runs
  // layout effects in tree order — and it keeps that place while the
  // composite stays mounted. A part that Suspense hides leaves
  // `active`, so reads skip it, and comes back to the same place.
  //
  // `node` is made in render, so the places inside can name it before
  // it registers: the entry's node for an outermost composite, and for
  // a nested one, the node of the region its anchor marks. A new
  // registry makes new parts.
  const registry = scope?.registry ?? null

  const [kept, setParts] = useState(() =>
    createParts(registry, latest),
  )

  const parts =
    kept.registry === registry
      ? kept
      : createParts(registry, latest)

  if (parts !== kept) {
    setParts(parts)
  }

  const { node } = parts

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

    // One call a pass, shared by the outer composite's capture of
    // this one and by the region below, failures included.
    const readAnchor = createPassRead(
      () => latest.current.getElement() ?? null,
    )

    const live = createCompositeDescriptor(
      () => parts.own,
      getOrderedParts,
      readAnchor,
    )

    if (scope.composite) {
      const release = scope.composite.contribute(
        latest,
        live,
      )

      // One entry still: this composite's anchor marks only its own
      // places, through a region under the outer composite's owner.
      const region = node
        ? scope.registry.registerRegion(
            {
              getElement: () => requireAnchor(readAnchor()),
            },
            { node, parent: scope.composite.owner },
          )
        : null

      return () => {
        region?.release()

        release()
      }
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
              owner: node,
              view: {
                getKind: parts.readOwnKind,
                outer: scope.composite?.view ?? null,
              },
            },
          }
        : null,
    [scope, parts, node],
  )

  return createElement(
    AgentScopeContext.Provider,
    { value: childScope },
    children,
  )
}
