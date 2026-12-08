/**
 * Builds each screen named on the command line with Vite in production
 * mode, as an app would ship it, and prints its JavaScript's size,
 * uncompressed and gzipped at level 9. With `--source`, the library
 * packages resolve to their `src`, so a size taken after editing one
 * component needs no library build. With `--without-seam`,
 * `@charcuterie/logic/agent/react` resolves to `size/noSeam.ts`, which
 * does nothing, so the difference from a plain build is what the seam,
 * and the agent code only the seam's calls reach, cost a page that
 * renders no provider.
 *
 *   node size/measure.ts index.html size/controls.html
 *   node size/measure.ts --without-seam index.html
 */

import {
  mkdtemp,
  readdir,
  readFile,
  rm,
} from "node:fs/promises"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { gzipSync } from "node:zlib"
import tailwindcss from "@tailwindcss/vite"
import { build, defaultClientConditions } from "vite"

const root = resolve(import.meta.dirname, "..")

const isSource = process.argv.includes("--source")

const isWithoutSeam = process.argv.includes(
  "--without-seam",
)

const screens = process.argv
  .slice(2)
  .filter((argument) => !argument.startsWith("--"))

if (screens.length === 0) {
  throw new Error(
    "Name at least one screen, such as size/controls.html.",
  )
}

const measure = async (screen: string) => {
  const outDir = await mkdtemp(
    join(tmpdir(), "agent-size-"),
  )

  try {
    await build({
      build: {
        emptyOutDir: true,
        outDir,
        rollupOptions: { input: resolve(root, screen) },
      },
      configFile: false,
      logLevel: "error",
      mode: "production",
      plugins: [tailwindcss()],
      resolve: {
        ...(isWithoutSeam
          ? {
              alias: {
                "@charcuterie/logic/agent/react": resolve(
                  root,
                  "size/noSeam.ts",
                ),
              },
            }
          : {}),
        ...(isSource
          ? {
              conditions: [
                "source",
                ...defaultClientConditions,
              ],
            }
          : {}),
      },
      root,
    })

    const assets = join(outDir, "assets")

    const scripts = (await readdir(assets)).filter((file) =>
      file.endsWith(".js"),
    )

    const contents = await Promise.all(
      scripts.map((file) => readFile(join(assets, file))),
    )

    return {
      bytes: contents.reduce(
        (sum, content) => sum + content.length,
        0,
      ),
      gzipBytes: contents.reduce(
        (sum, content) =>
          sum + gzipSync(content, { level: 9 }).length,
        0,
      ),
      screen,
      ...(isWithoutSeam ? { isWithoutSeam } : {}),
    }
  } finally {
    await rm(outDir, { force: true, recursive: true })
  }
}

for (const screen of screens) {
  console.log(JSON.stringify(await measure(screen)))
}
