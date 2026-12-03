import { expect, test } from "vitest"

import { type Run, summarize } from "./summary.ts"

const completed: Run = {
  run: 1,
  status: "completed",
  modelKeys: ["claude-sonnet-4-6"],
  toolCalls: 2,
  toolErrors: 0,
  toolOutputChars: 100,
  wallMs: 500,
  uncachedInputTokens: 100,
  cacheReadInputTokens: 0,
  cacheWriteInputTokens: 0,
  inputTokens: 100,
  outputTokens: 50,
  totalTokens: 150,
  costUsd: 0.01,
  isCorrect: true,
  saves: 1,
}

test("excludes a failed run from medians and correctness even if it saved", () => {
  const failure: Run = {
    ...completed,
    run: 2,
    status: "timeout",
    wallMs: 300_000,
    inputTokens: null,
  }
  const result = summarize([completed, failure])
  expect(result.completed).toEqual([completed])
  expect(result.failed).toEqual([failure])
  expect(result.correct).toBe(1)
  expect(result.medians.wallMs).toBe(500)
  expect(result.medians.inputTokens).toBe(100)
  expect(summarize([failure]).correct).toBe(0)
  expect(summarize([failure]).medians.wallMs).toBeNull()
})
