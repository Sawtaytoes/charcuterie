import { expect, test } from "vitest"

import {
  getIsAgentChange,
  runAsAgentChange,
} from "./agentChange.ts"

test("getIsAgentChange reads true only inside a commit, nested or not, and recovers from a throw", () => {
  const seen: boolean[] = []

  seen.push(getIsAgentChange())

  runAsAgentChange(() => {
    seen.push(getIsAgentChange())

    runAsAgentChange(() => {
      seen.push(getIsAgentChange())
    })

    seen.push(getIsAgentChange())
  })

  expect(() =>
    runAsAgentChange(() => {
      throw new Error("commit failed")
    }),
  ).toThrow("commit failed")

  seen.push(getIsAgentChange())

  expect(seen).toEqual([false, true, true, true, false])

  expect(runAsAgentChange(() => 42)).toBe(42)
})
