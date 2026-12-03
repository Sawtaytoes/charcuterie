import { execFileSync } from "node:child_process"
import { readFileSync } from "node:fs"
import { dirname, join, posix, resolve } from "node:path"

import { expect, test } from "vitest"
import {
  createPackageDocs,
  markdownLinks,
} from "../../../scripts/packageDocs.mjs"

const packages = resolve(import.meta.dirname, "../..")
const skillFiles = [
  "skills/charcuterie/SKILL.md",
  "skills/charcuterie/references/build-a-screen.md",
  "skills/charcuterie/references/create-a-component.md",
]

// The UI pack check took 20.9s under the browser suite's CI load with
// npm's dry run. Keep at least four times that budget on the shared runner.
const ciTimeout = 90_000

test.each(["ui", "logic", "tokens"])(
  "%s ships current offline docs and resolves their links",
  (name) => {
    const directory = join(packages, name)
    const expectedDocs = createPackageDocs(directory)
    const pack = JSON.parse(
      execFileSync(
        "pnpm",
        ["pack", "--dry-run", "--json", "--ignore-scripts"],
        {
          cwd: directory,
          encoding: "utf8",
          timeout: process.env.CI ? 60_000 : 15_000,
        },
      ),
    )
    const packedPaths = new Set(
      pack.files.map(({ path }) => path),
    )
    const expectedPaths = Array.from(
      expectedDocs.keys(),
      (file) => `docs/${file}`,
    )
    expect(
      [...packedPaths]
        .filter((file) => file.startsWith("docs/"))
        .sort(),
    ).toEqual(expectedPaths.sort())

    const failures = []
    for (const file of [
      ...expectedPaths,
      ...(name === "ui" ? skillFiles : []),
    ]) {
      if (!packedPaths.has(file)) {
        failures.push(`Tarball is missing ${file}`)
        continue
      }
      const contents = readFileSync(
        join(directory, file),
        "utf8",
      )
      const expected = expectedDocs.get(
        file.slice("docs/".length),
      )
      if (
        expected !== undefined &&
        contents !== `${expected}\n`
      ) {
        failures.push(`Rebuild stale ${file}`)
      }
      for (const [, , , , , target] of contents.matchAll(
        markdownLinks,
      )) {
        if (
          !target ||
          target.startsWith("#") ||
          /^(?:https?:|mailto:)/.test(target)
        )
          continue
        const path = posix.join(
          dirname(file),
          target.split("#")[0],
        )
        if (!packedPaths.has(path))
          failures.push(`${file} links to missing ${path}`)
      }
    }
    expect(failures).toEqual([])
  },
  process.env.CI ? ciTimeout : 20_000,
)
