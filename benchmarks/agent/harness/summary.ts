import type { Measurement } from "./claude.ts"

export type Run = Measurement & {
  run: number
  isCorrect: boolean
  saves: number
}

type NumericMetric = Exclude<
  keyof Measurement,
  "status" | "modelKeys"
>

export function summarize(runs: readonly Run[]) {
  const completed = runs.filter(
    ({ status }) => status === "completed",
  )
  const failed = runs.filter(
    ({ status }) => status !== "completed",
  )

  function median(key: NumericMetric) {
    const values = completed.map((run) => run[key])
    const sorted = values
      .filter((value) => value !== null)
      .sort((first, second) => first - second)
    if (
      sorted.length === 0 ||
      sorted.length !== values.length
    )
      return null
    const middle = Math.floor(sorted.length / 2)
    return sorted.length % 2 === 0
      ? (sorted[middle - 1] + sorted[middle]) / 2
      : sorted[middle]
  }

  return {
    completed,
    failed,
    medians: {
      toolCalls: median("toolCalls"),
      toolErrors: median("toolErrors"),
      toolOutputChars: median("toolOutputChars"),
      wallMs: median("wallMs"),
      uncachedInputTokens: median("uncachedInputTokens"),
      cacheReadInputTokens: median("cacheReadInputTokens"),
      cacheWriteInputTokens: median(
        "cacheWriteInputTokens",
      ),
      inputTokens: median("inputTokens"),
      outputTokens: median("outputTokens"),
      totalTokens: median("totalTokens"),
      costUsd: median("costUsd"),
    },
    correct: completed.filter((run) => run.isCorrect)
      .length,
  }
}
