import { execFileSync } from "node:child_process"
import { readdirSync, readFileSync } from "node:fs"
import { dirname, join, posix, resolve } from "node:path"

import { expect, test } from "vitest"
import {
  createPackageDocs,
  markdownLinks,
} from "../../../scripts/packageDocs.mjs"

const packages = resolve(import.meta.dirname, "../..")

test.each(["ui", "logic", "tokens"])(
  "%s ships current offline docs and resolves their links",
  (name) => {
    const directory = join(packages, name)
    const expectedDocs = createPackageDocs(directory)
    const [pack] = JSON.parse(
      execFileSync(
        "npm",
        ["pack", "--dry-run", "--json", "--ignore-scripts"],
        {
          cwd: directory,
          encoding: "utf8",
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

    for (const [file, expected] of expectedDocs) {
      expect(
        readFileSync(join(directory, "docs", file), "utf8"),
        `Rebuild stale docs/${file}`,
      ).toBe(`${expected}\n`)
    }

    const skillFiles =
      name === "ui"
        ? [
            "skills/charcuterie/SKILL.md",
            ...readdirSync(
              join(
                directory,
                "skills/charcuterie/references",
              ),
            ).map(
              (file) =>
                `skills/charcuterie/references/${file}`,
            ),
          ]
        : []
    if (name === "ui") expect(skillFiles).toHaveLength(3)
    for (const file of [...expectedPaths, ...skillFiles]) {
      expect(packedPaths.has(file), file).toBe(true)
      const text = readFileSync(
        join(directory, file),
        "utf8",
      )
      for (const [, , , , , target] of text.matchAll(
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
        expect(
          packedPaths.has(path),
          `${file} links to missing ${path}`,
        ).toBe(true)
      }
    }
  },
  20_000,
)
