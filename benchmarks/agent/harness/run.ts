import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { parseArgs } from "node:util"
import {
  type Agent,
  claude,
  type Measurement,
} from "./claude.ts"
import { openScreen } from "./screen.ts"
import { isCorrect } from "./task.ts"
import { toolSets } from "./toolSets.ts"

const agents: Record<string, Agent> = { claude }
const { values } = parseArgs({
  options: {
    agent: { type: "string", default: "claude" },
    tools: { type: "string", default: "playwright" },
    runs: { type: "string", default: "3" },
    out: { type: "string" },
  },
})
const { agent: agentName, tools: toolName } = values
const rounds = Number(values.runs)
if (!Number.isSafeInteger(rounds) || rounds < 1) {
  throw new Error("--runs must be a positive integer.")
}
if (!Object.hasOwn(agents, agentName))
  throw new Error(`Unknown agent: ${agentName}`)
if (!Object.hasOwn(toolSets, toolName))
  throw new Error(`Unknown tool set: ${toolName}`)
const agent = agents[agentName]
const toolSet = toolSets[toolName]
const versions = {
  node: process.version,
  agent: agent.version(),
  model: agent.model,
  ...toolSet.versions(),
}

const stop = new AbortController()
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => {
    stop.abort()
  })
}
const runs: (Measurement & {
  run: number
  isCorrect: boolean
  saves: number
})[] = []
for (
  let run = 1;
  run <= rounds && !stop.signal.aborted;
  run++
) {
  console.log(`Starting run ${run}/${rounds}`)
  const cwd = await mkdtemp(
    join(tmpdir(), "charcuterie-agent-"),
  )
  try {
    const screen = await openScreen()
    try {
      const signal = AbortSignal.any([
        stop.signal,
        AbortSignal.timeout(180_000),
      ])
      const measurement = await agent.run(
        screen.url,
        toolSet.configure(screen.url),
        cwd,
        signal,
      )
      runs.push({
        run,
        ...measurement,
        isCorrect: isCorrect(screen.saves),
        saves: screen.saves.length,
      })
    } finally {
      await screen.close()
    }
  } finally {
    await rm(cwd, { recursive: true })
  }
}

function median(key: Exclude<keyof Measurement, "status">) {
  const sorted = runs
    .map((run) => run[key])
    .sort((first, second) => (first ?? 0) - (second ?? 0))
  const middle = Math.floor(sorted.length / 2)
  if (
    sorted.length === 0 ||
    sorted.some((value) => value === null)
  )
    return null
  const lower = sorted[middle - 1]
  const upper = sorted[middle]
  return sorted.length % 2 === 0 &&
    lower !== null &&
    upper !== null
    ? (lower + upper) / 2
    : upper
}

const medians = {
  toolCalls: median("toolCalls"),
  toolErrors: median("toolErrors"),
  toolOutputChars: median("toolOutputChars"),
  wallMs: median("wallMs"),
  inputTokens: median("inputTokens"),
  outputTokens: median("outputTokens"),
  totalTokens: median("totalTokens"),
  costUsd: median("costUsd"),
}
const correct = runs.filter((run) => run.isCorrect).length

console.table([
  ...runs,
  {
    run: "median",
    ...medians,
    isCorrect: `${correct}/${runs.length}`,
  },
])
const report = {
  date: new Date().toISOString().slice(0, 10),
  agent: agentName,
  tools: toolName,
  versions,
  runs,
  medians,
  correct,
}
const output =
  values.out ??
  join(
    await mkdtemp(join(tmpdir(), "charcuterie-results-")),
    "results.json",
  )
await writeFile(
  output,
  `${JSON.stringify(report, null, 2)}\n`,
)
console.log(`Results written to ${output}`)
if (
  runs.length !== rounds ||
  runs.some(({ status }) => status !== "completed")
)
  process.exitCode = 1
