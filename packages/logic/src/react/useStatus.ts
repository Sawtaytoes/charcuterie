import { useState } from "react"

import type { StatusOptions } from "../core/createStatus.ts"
import { createStatus } from "../core/createStatus.ts"
import { useLatestRef } from "./useLatestRef.ts"
import { useStoreValue } from "./useStoreValue.ts"

/**
 * The Status kind — a typed finite state machine.
 *
 * `transitions` is read once, when the core is built. That is
 * deliberate: a machine whose legal edges change underneath a
 * running instance is not a state machine, and every real caller
 * passes a module-level constant anyway.
 *
 * ```ts
 * const { status, transitionTo } = useStatus({
 *   initialState: "connecting",
 *   transitions: connectionTransitions,
 * })
 * ```
 */
export const useStatus = <State extends string>({
  onChange,
  ...statusOptions
}: StatusOptions<State>) => {
  const onChangeRef = useLatestRef(onChange)

  const [core] = useState(() =>
    createStatus<State>({
      ...statusOptions,
      onChange: (nextStatus) => {
        onChangeRef.current?.(nextStatus)
      },
    }),
  )

  const { status } = useStoreValue(core)

  // `getState` reads the core directly, so a caller — the agent
  // bridge's engine — sees a command's result before React re-renders.
  return {
    can: core.can,
    getState: core.getState,
    is: core.is,
    reset: core.reset,
    status,
    transitionTo: core.transitionTo,
  }
}
