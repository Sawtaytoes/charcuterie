import { execFileSync } from "node:child_process"
import { createRequire } from "node:module"
import { dirname, isAbsolute, join } from "node:path"

export const telemetryOff = {
  DISABLE_TELEMETRY: "1",
  CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1",
  DO_NOT_TRACK: "1",
  TURBO_TELEMETRY_DISABLED: "1",
}

type McpServer = {
  command: string
  args: string[]
  env?: Record<string, string>
}

export type ToolSet = {
  versions: () => Record<string, string>
  configure: (url: string) => {
    mcpServers: Record<string, McpServer>
    allowedTools: string[]
    promptAddendum: string
  }
}

const mcpPackage = createRequire(import.meta.url).resolve(
  "@playwright/mcp/package.json",
)
const mcpRequire = createRequire(mcpPackage)
const browser = process.env.CHROMIUM
const viewport = "1280x900"
const isSandboxDisabled =
  process.env.BENCHMARK_CHROMIUM_NO_SANDBOX === "1"

const playwright: ToolSet = {
  versions: () => {
    if (!browser || !isAbsolute(browser)) {
      throw new Error(
        "Set CHROMIUM to the absolute path of a Chromium executable.",
      )
    }
    const version = execFileSync(browser, ["--version"], {
      encoding: "utf8",
      env: {
        ...process.env,
        ...telemetryOff,
      },
    }).match(/\b\d+(?:\.\d+){2,3}\b/)?.[0]
    if (!version)
      throw new Error(
        "Could not read the Chromium version.",
      )

    return {
      chromium: version,
      chromiumSandbox: isSandboxDisabled
        ? "disabled"
        : "enabled",
      viewport,
      mcp: String(mcpRequire(mcpPackage).version),
      playwright: String(
        mcpRequire("playwright/package.json").version,
      ),
    }
  },
  configure: (url) => ({
    mcpServers: {
      playwright: {
        command: process.execPath,
        args: [
          join(dirname(mcpPackage), "cli.js"),
          "--headless",
          "--isolated",
          "--executable-path",
          browser ?? "",
          "--allowed-origins",
          url,
          "--viewport-size",
          viewport,
          "--snapshot-mode",
          "none",
          "--no-webmcp",
          ...(isSandboxDisabled ? ["--no-sandbox"] : []),
        ],
        env: telemetryOff,
      },
    },
    promptAddendum:
      "If an action does not return the updated interface inline, refresh the interface with a tool before acting on newly displayed controls.",
    allowedTools: [
      "navigate",
      "snapshot",
      "click",
      "type",
      "press_key",
    ].map((name) => `mcp__playwright__browser_${name}`),
  }),
}

export const toolSets: Record<string, ToolSet> = {
  playwright,
}
