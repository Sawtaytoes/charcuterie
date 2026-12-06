/**
 * `trackAgentElement` and `requireAgentElement` at the source path
 * `@charcuterie/ui` 4.32.0 exported them from work on their own, as
 * they did there: in a fresh Node process, where no provider has ever
 * rendered and nothing but these imports has run.
 */

import { execFileSync } from "node:child_process"
import { dirname, join } from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"

import { expect, test } from "vitest"

const sourceDirectory = dirname(
  fileURLToPath(import.meta.url),
)

const SCRIPT = `
const { createAgentRegistry } = await import("@charcuterie/logic/agent/react")
const { requireAgentElement, trackAgentElement } = await import(${JSON.stringify(
  pathToFileURL(join(sourceDirectory, "agentNames.ts"))
    .href,
)})
const node = createAgentRegistry().createNode()
const element = { tagName: "SECTION" }
const cleanup = trackAgentElement(node, "one", "panel")(element)
const isKept = requireAgentElement(node, "one", "panel") === element
cleanup?.()
let isRemoved = false
try {
  requireAgentElement(node, "one", "panel")
} catch {
  isRemoved = true
}
console.log(JSON.stringify({ isKept, isRemoved }))
`

test("in a fresh process with no provider rendered, the source path's tracking keeps an element, reads it back, and lets it go", () => {
  const output = execFileSync(
    process.execPath,
    ["--input-type=module", "--eval", SCRIPT],
    { cwd: join(sourceDirectory, ".."), encoding: "utf8" },
  )

  expect(JSON.parse(output)).toEqual({
    isKept: true,
    isRemoved: true,
  })
})
