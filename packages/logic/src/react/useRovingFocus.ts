import { useState } from "react"

import type { RovingFocusOptions } from "../core/createRovingFocus.ts"
import { createRovingFocus } from "../core/createRovingFocus.ts"
import { useLatestRef } from "./useLatestRef.ts"
import { useStoreValue } from "./useStoreValue.ts"

/**
 * Kind 5 — which member is tabbable.
 *
 * Pair with `selectTabIndex` to implement the roving-tabindex
 * pattern: exactly one member of the group carries `tabIndex={0}`
 * and the rest carry `-1`, so Tab enters and leaves the group
 * once while the arrow keys move within it.
 *
 * Moving focus deliberately does **not** move selection. Compose
 * with `useSinglePicker` when Enter should choose the focused
 * option — the conformance suite asserts the two never disturb
 * each other.
 */
export const useRovingFocus = <Value = string>({
  activeValue: initialActiveValue = null,
  onChange,
  ...rovingOptions
}: RovingFocusOptions<Value> = {}) => {
  const onChangeRef = useLatestRef(onChange)

  const [core] = useState(() =>
    createRovingFocus<Value>({
      ...rovingOptions,
      activeValue: initialActiveValue,
      onChange: (nextActiveValue) => {
        onChangeRef.current?.(nextActiveValue)
      },
    }),
  )

  const {
    activeIndex,
    activeValue,
    pendingValue,
    registeredValues,
  } = useStoreValue(core)

  // `getState` reads the core directly, so a caller — the agent
  // bridge's engine — sees a command's result before React re-renders.
  return {
    activeIndex,
    activeValue,
    first: core.first,
    getState: core.getState,
    last: core.last,
    next: core.next,
    pendingValue,
    previous: core.previous,
    register: core.register,
    registeredValues,
    setActiveValue: core.setActiveValue,
  }
}
