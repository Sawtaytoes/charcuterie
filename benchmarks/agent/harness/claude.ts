import { execFileSync, spawn } from "node:child_process"
import { createInterface } from "node:readline"

import { systemPrompt, task } from "./task.ts"
import { type ToolSet, telemetryOff } from "./toolSets.ts"

export type Measurement = {
  status:
    | "completed"
    | "agent-error"
    | "timeout"
    | "launch-error"
  toolCalls: number
  toolErrors: number
  toolOutputChars: number
  wallMs: number
  modelKeys: string[] | null
  uncachedInputTokens: number | null
  cacheReadInputTokens: number | null
  cacheWriteInputTokens: number | null
  inputTokens: number | null
  outputTokens: number | null
  totalTokens: number | null
  costUsd: number | null
}

export type Agent = {
  model: string
  version: () => string
  run: (
    url: string,
    configuration: ReturnType<ToolSet["configure"]>,
    cwd: string,
    signal: AbortSignal,
  ) => Promise<Measurement>
}

type Block = {
  type: string
  id?: string
  tool_use_id?: string
  content?: string | { type: string; text?: string }[]
  is_error?: boolean
}

type Event = {
  type: string
  message?: { content: Block[] }
  is_error?: boolean
  total_cost_usd?: number
  modelUsage?: Record<string, unknown>
  usage?: {
    input_tokens: number
    cache_read_input_tokens?: number
    cache_creation_input_tokens?: number
    output_tokens: number
  }
}

const env = {
  ...process.env,
  ...telemetryOff,
  ENABLE_TOOL_SEARCH: "false",
}
// Claude Code rejects a nested invocation when this marker is inherited.
delete (env as NodeJS.ProcessEnv).CLAUDECODE

export const claude: Agent = {
  model: "claude-sonnet-4-6",
  version: () => {
    const version = execFileSync("claude", ["--version"], {
      env,
      encoding: "utf8",
    }).match(/\b\d+\.\d+\.\d+\b/)?.[0]
    if (!version)
      throw new Error(
        "Could not read the Claude Code version.",
      )
    return version
  },
  async run(
    url,
    { mcpServers, allowedTools, promptAddendum },
    cwd,
    signal,
  ) {
    const started = performance.now()
    const child = spawn(
      "claude",
      [
        "-p",
        `Project settings URL: ${url}/\n\n${task}`,
        "--model",
        claude.model,
        "--effort",
        "medium",
        "--output-format",
        "stream-json",
        "--verbose",
        "--system-prompt",
        systemPrompt(promptAddendum),
        "--setting-sources",
        "",
        "--settings",
        JSON.stringify({ disableAllHooks: true }),
        "--no-session-persistence",
        "--disable-slash-commands",
        "--tools",
        "",
        "--strict-mcp-config",
        "--mcp-config",
        JSON.stringify({ mcpServers }),
        "--permission-mode",
        "dontAsk",
        "--allowedTools",
        allowedTools.join(","),
        "--max-turns",
        "60",
        "--max-budget-usd",
        "1",
      ],
      {
        cwd,
        env,
        signal,
        stdio: ["ignore", "pipe", "ignore"],
      },
    )

    let hasLaunchError = false
    const exit = new Promise<number | null>((resolve) => {
      child.once("error", (error) => {
        hasLaunchError = error.name !== "AbortError"
      })
      child.once("close", resolve)
    })
    const calls = new Set<string>()
    const results = new Set<string>()
    let toolOutputChars = 0
    let toolErrors = 0
    let result: Event | undefined

    for await (const line of createInterface({
      input: child.stdout,
      crlfDelay: Infinity,
    })) {
      let event: Event
      try {
        event = JSON.parse(line) as Event
      } catch {
        continue
      }
      if (event.type === "result") result = event
      if (
        event.type !== "assistant" &&
        event.type !== "user"
      )
        continue

      for (const block of event.message?.content ?? []) {
        if (block.type === "tool_use" && block.id)
          calls.add(block.id)
        if (
          block.type !== "tool_result" ||
          !block.tool_use_id ||
          results.has(block.tool_use_id)
        )
          continue
        results.add(block.tool_use_id)
        if (block.is_error) toolErrors++
        if (typeof block.content === "string") {
          toolOutputChars += block.content.length
        } else {
          for (const item of block.content ?? []) {
            if (item.type === "text")
              toolOutputChars += item.text?.length ?? 0
          }
        }
      }
    }

    const code = await exit
    let status: Measurement["status"] = "completed"
    if (signal.aborted) status = "timeout"
    else if (hasLaunchError) status = "launch-error"
    else if (code !== 0 || !result || result.is_error)
      status = "agent-error"
    const usage = result?.usage
    const uncachedInputTokens = usage?.input_tokens ?? null
    const cacheReadInputTokens =
      usage?.cache_read_input_tokens ?? null
    const cacheWriteInputTokens =
      usage?.cache_creation_input_tokens ?? null
    const inputTokens =
      uncachedInputTokens === null
        ? null
        : uncachedInputTokens +
          (cacheReadInputTokens ?? 0) +
          (cacheWriteInputTokens ?? 0)
    const outputTokens = usage?.output_tokens ?? null

    return {
      status,
      toolCalls: calls.size,
      toolErrors,
      toolOutputChars,
      wallMs: Math.round(performance.now() - started),
      modelKeys: result?.modelUsage
        ? Object.keys(result.modelUsage).sort()
        : null,
      uncachedInputTokens,
      cacheReadInputTokens,
      cacheWriteInputTokens,
      inputTokens,
      outputTokens,
      totalTokens:
        inputTokens === null || outputTokens === null
          ? null
          : inputTokens + outputTokens,
      costUsd: result?.total_cost_usd ?? null,
    }
  },
}
