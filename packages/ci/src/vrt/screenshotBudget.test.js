import { execFileSync } from "node:child_process"
import {
  mkdir,
  mkdtemp,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { afterEach, expect, it } from "vitest"

import {
  assertScreenshotBudget,
  pngDimensions,
} from "./screenshotBudget.js"

const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=",
  "base64",
)
const oversizedPng = Buffer.from(png.subarray(0, 24))
oversizedPng.writeUInt32BE(1248, 16)
oversizedPng.writeUInt32BE(111141, 20)

it("enforces the pixel budget using only PNG dimensions", () => {
  expect(() =>
    assertScreenshotBudget("allowed.png", {
      width: 2000,
      height: 5000,
    }),
  ).not.toThrow()
  expect(() =>
    assertScreenshotBudget(
      "large.png",
      pngDimensions(oversizedPng, "large.png"),
    ),
  ).toThrow(
    /large\.png is 1248 × 111141.*10000000-pixel budget/,
  )
  expect(() =>
    pngDimensions(Buffer.alloc(24), "bad.png"),
  ).toThrow("Invalid PNG header for bad.png")
})

let workDir
afterEach(async () => {
  if (workDir) await rm(workDir, { recursive: true })
})

it("publishes an over-budget baseline pair as changed without decoding it", async () => {
  workDir = await mkdtemp(
    join(tmpdir(), "vrt-budget-test-"),
  )
  const actual = join(workDir, "shots")
  const plugin = join(workDir, "fixture.cjs")
  await mkdir(actual)
  await writeFile(join(actual, "window.png"), png)
  await writeFile(join(actual, "unchanged.png"), png)
  await writeFile(join(actual, "new.png"), png)
  await writeFile(join(workDir, "legacy.png"), oversizedPng)
  await writeFile(
    plugin,
    `const { copyFile, mkdir } = require("node:fs/promises");
const { join } = require("node:path");
module.exports = () => ({
  keyGenerator: {
    init() {},
    async getExpectedKey() { return "old" },
    async getActualKey() { return "new" },
  },
  publisher: {
    init({ workingDirs }) { this.dirs = workingDirs },
    async fetch() {
      await mkdir(this.dirs.expectedDir, { recursive: true })
      await copyFile("legacy.png", join(this.dirs.expectedDir, "window.png"))
      await copyFile("shots/unchanged.png", join(this.dirs.expectedDir, "unchanged.png"))
    },
    async publish() {
      await copyFile(join(this.dirs.actualDir, "window.png"), "published.png")
      return { reportUrl: "https://reports.example.test/new/index.html" }
    },
  },
})`,
  )
  await writeFile(
    join(workDir, ".regconfig.json"),
    JSON.stringify({
      core: { actualDir: "shots", workingDir: ".reg" },
      plugins: { [plugin]: {} },
    }),
  )

  const output = execFileSync(
    process.execPath,
    [
      fileURLToPath(
        new URL(
          "../../../docs/scripts/vrtCompare.mjs",
          import.meta.url,
        ),
      ),
    ],
    { cwd: workDir, encoding: "utf8", timeout: 5000 },
  )

  expect(output).toContain(
    "Changed without pixel diff: window.png",
  )
  expect(output).toContain(
    "Report URL: https://reports.example.test/new/index.html",
  )
  const report = JSON.parse(
    await readFile(join(workDir, ".reg/out.json"), "utf8"),
  )
  expect(report.failedItems).toEqual(["window.png"])
  expect(report.passedItems).toEqual(["unchanged.png"])
  expect(report.newItems).toEqual(["new.png"])
  expect(report.deletedItems).toEqual([])
  expect(
    await readFile(join(workDir, "published.png")),
  ).toEqual(png)
  expect(
    await readFile(join(actual, "window.png")),
  ).toEqual(png)
  expect(
    await readFile(
      join(workDir, ".reg/expected/window.png"),
    ),
  ).toEqual(oversizedPng)
  expect(
    await readFile(
      join(workDir, ".reg/index.html"),
      "utf8",
    ),
  ).toContain("1 changed without pixel diff")
}, 10_000)
