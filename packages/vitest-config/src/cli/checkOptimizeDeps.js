#!/usr/bin/env node

/**
 * CI step: assert a package's `optimizeDeps.include` still matches what
 * Vite's optimizer actually optimized.
 *
 * Run it AFTER the test suite in the same job — the optimizer writes its
 * metadata as it discovers, so before a run there is nothing to compare
 * and mid-run the picture is incomplete:
 *
 *   - run: pnpm vitest run
 *   - run: pnpm charcuterie-check-optimize-deps ./optimizeDeps.js
 *
 * The argument is a module that exports the SAME array the Vitest config
 * spreads into `optimizeDeps.include`. Exporting the list from its own
 * module — rather than inlining it in `vitest.config.ts` — is what lets a
 * plain Node process read it without loading a Vite config.
 *
 * A cache in another layout, such as the one Storybook's
 * `storybookTest()` owns, is read with `--metadata-file <path>`. A list
 * module may also export `pluginOptimizeDepsInclude`: entries a plugin
 * adds to the same `include`, which count as declared.
 *
 * Exits 1 with the names to add when the list has drifted.
 */

import { resolve } from "node:path"
import process from "node:process"
import { pathToFileURL } from "node:url"

import {
  checkOptimizeDepsParity,
  formatOptimizeDepsParityReport,
} from "../checkOptimizeDeps.js"

const args = process.argv.slice(2)

const getFlag = (name, fallback) => {
  const index = args.indexOf(`--${name}`)

  return index === -1 ? fallback : args[index + 1]
}

const positional = args.filter(
  (arg, index) =>
    !arg.startsWith("--") &&
    !args[index - 1]?.startsWith("--"),
)

const listModule = positional[0]

if (!listModule) {
  console.error(
    "Usage: charcuterie-check-optimize-deps <path-to-list-module> [--cache-dir <dir> | --metadata-file <file>] [--allow-extra]",
  )
  process.exit(2)
}

const cacheDir = resolve(
  getFlag("cache-dir", "node_modules/.vite"),
)
const metadataFlag = getFlag("metadata-file", undefined)
const metadataFile =
  metadataFlag === undefined
    ? undefined
    : resolve(metadataFlag)
const isExtraAllowed = args.includes("--allow-extra")

const imported = await import(
  pathToFileURL(resolve(listModule)).href
)
const include =
  imported.optimizeDepsInclude ?? imported.default

const pluginInclude =
  imported.pluginOptimizeDepsInclude ?? []

if (
  !Array.isArray(include) ||
  !Array.isArray(pluginInclude)
) {
  console.error(
    `${listModule} must export an array as \`optimizeDepsInclude\` or as its default export, and \`pluginOptimizeDepsInclude\`, when given, must be an array.`,
  )
  process.exit(2)
}

let result

try {
  result = checkOptimizeDepsParity({
    cacheDir,
    include,
    metadataFile,
    pluginInclude,
  })
} catch (error) {
  console.error(
    error instanceof Error ? error.message : error,
  )
  process.exit(2)
}

const isDrifted =
  result.missing.length > 0 ||
  (result.extra.length > 0 && !isExtraAllowed)

console[isDrifted ? "error" : "log"](
  formatOptimizeDepsParityReport(result),
)

process.exit(isDrifted ? 1 : 0)
