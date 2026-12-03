import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { parseArgs } from "node:util"
import { type Agent, claude } from "./claude.ts"
import { openScreen } from "./screen.ts"
import { type Run, summarize } from "./summary.ts"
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
const runs: Run[] = []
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
        AbortSignal.timeout(300_000),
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
        isCorrect:
          measurement.status === "completed" &&
          isCorrect(screen.saves),
        saves: screen.saves.length,
      })
    } finally {
      await screen.close()
    }
  } finally {
    await rm(cwd, { recursive: true })
  }
}

const { completed, failed, medians, correct } =
  summarize(runs)
console.log("Completed runs")
console.table([
  ...completed,
  {
    run: "median",
    ...medians,
    isCorrect: `${correct}/${completed.length}`,
  },
])
if (failed.length > 0) {
  console.log("Failed runs")
  console.table(failed)
}
const report = {
  date: new Date().toISOString().slice(0, 10),
  agent: agentName,
  tools: toolName,
  versions,
  runs,
  medians,
  correct,
  failedRuns: failed.map(({ run }) => run),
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
