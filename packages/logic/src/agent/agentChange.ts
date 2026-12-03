/**
 * `getIsAgentChange()` reads `true` while the bridge commits.
 *
 * Commands and DOM events reach `onChange` synchronously, so an app's
 * `onChange` can ask it and tell an agent's change from a person's.
 * We add no `details.cancel()`: it would change every core's
 * `onChange` signature and turn an observer into a gate. An app
 * refuses up front, in `allow`.
 *
 * Module state on purpose, and framework-free: the seam exports the
 * reader, and the engine's `act` (phase 7) is the only writer. Both
 * import this one module, so they share one flag.
 */

let commitDepth = 0

export const getIsAgentChange = () => commitDepth > 0

/**
 * Runs `commit` with `getIsAgentChange()` reading `true`, and restores
 * it even when `commit` throws. Nested commits stay `true` until the
 * outermost one ends. Not exported from any entry point.
 */
export const runAsAgentChange = <Value>(
  commit: () => Value,
): Value => {
  commitDepth += 1

  try {
    return commit()
  } finally {
    commitDepth -= 1
  }
}
