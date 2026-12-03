import { useEffect, useLayoutEffect, useRef } from "react"

import type { AgentScope } from "./AgentScopeContext.ts"

/**
 * `useLayoutEffect` in a browser, `useEffect` on a server, where
 * neither runs. The seam registers and refreshes in the **layout**
 * phase for two reasons:
 *
 * - Suspense hides committed content by destroying its layout effects
 *   and leaves its passive effects running. Registering in the layout
 *   phase withdraws a control while a fallback hides it.
 * - A child's layout effects run before an ancestor's, so an ancestor
 *   that reads a snapshot in its own layout effect sees the props the
 *   DOM already shows.
 */
export const useSeamLayoutEffect =
  typeof document === "undefined"
    ? useEffect
    : useLayoutEffect

/**
 * The latest value, refreshed in the layout phase and never in a
 * render, which React may throw away. Each refresh marks the registry
 * changed, so a read that a commit lands inside is thrown away rather
 * than pairing what it read before the commit with what it reads after.
 *
 * Outside a provider (`scope` is `null`), the effect's dependency
 * never changes, so React schedules no work for it after the first
 * commit: the opt-out path costs a ref and a context read.
 */
export const useScopedLatestRef = <Value>(
  scope: AgentScope | null,
  value: Value,
) => {
  const ref = useRef(value)

  const tracked = scope
    ? { registry: scope.registry, value }
    : null

  useSeamLayoutEffect(() => {
    if (tracked) {
      ref.current = tracked.value

      tracked.registry.markChanged()
    }
  }, [tracked])

  return ref
}
