import { execFileSync } from "node:child_process"
import { createHash } from "node:crypto"
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join, posix, resolve } from "node:path"

import { expect, test } from "vitest"
import {
  createPackageDocs,
  markdownLinks,
} from "../../../scripts/packageDocs.mjs"
import { assertPublicPackageDocs } from "../../../scripts/packageDocsPrivacy.mjs"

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
      ...(name === "ui"
        ? new Set([
            ...skillFiles,
            ...[...packedPaths].filter((file) =>
              file.startsWith("skills/"),
            ),
          ])
        : []),
    ]) {
      if (!packedPaths.has(file)) {
        failures.push(`Tarball is missing ${file}`)
        continue
      }
      const contents = readFileSync(
        join(directory, file),
        "utf8",
      )
      // Exercise the default guard on the current generated docs and skills.
      assertPublicPackageDocs(contents, file)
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

const withFixture = (declarations, checkFixture) => {
  const directory = mkdtempSync(
    join(tmpdir(), "charcuterie-package-docs-"),
  )
  try {
    mkdirSync(join(directory, "src"))
    mkdirSync(join(directory, "dist"))
    writeFileSync(
      join(directory, "package.json"),
      JSON.stringify({
        name: "@charcuterie/fixture",
        version: "1.0.0",
        exports: { ".": { types: "./dist/index.d.ts" } },
      }),
    )
    if (declarations)
      writeFileSync(
        join(directory, "dist/index.d.ts"),
        declarations,
      )
    return checkFixture(directory)
  } finally {
    rmSync(directory, { recursive: true })
  }
}

test.each([
  ["Memoed", "MemoExoticComponent"],
  ["Forwarded", "ForwardRefExoticComponent"],
])(
  "requires a page for %s and prefers the default story",
  (name, wrapper) => {
    withFixture(
      `type ${wrapper}<Props> = (props: Props) => null
export declare const ${name}: ${wrapper}<{ label: string }>`,
      (directory) => {
        expect(() => createPackageDocs(directory)).toThrow(
          `Add documentation for ${name}`,
        )
        writeFileSync(
          join(directory, "src", `${name}.mdx`),
          `# ${name}

Example component.

\`\`\`tsx
<${name} label={undefinedFixture} />
\`\`\`
`,
        )
        writeFileSync(
          join(directory, "src", `${name}.stories.tsx`),
          `
export const ContextMenu = { render: () => <${name} label="Edge" /> }
export const Disabled = { render: () => <${name} label="Disabled" /> }
export const Other = { render: () => <${name} label="Other" /> }
export const Default = { render: () => <${name} label="Preferred" /> }
`,
        )
        const page = createPackageDocs(directory).get(
          `components/${name}.md`,
        )
        expect(page).toContain('label="Preferred"')
        expect(page).not.toMatch(
          /undefinedFixture|label="(?:Other|Disabled|Edge)"/,
        )
      },
    )
  },
)

test("requires an index-only exception for a new utility export", () => {
  withFixture(
    "export declare const unknownUtility: () => void",
    (directory) => {
      expect(() => createPackageDocs(directory)).toThrow(
        "Add a documentation page or an index-only entry for unknownUtility",
      )
    },
  )
})

test("tells contributors to build before testing missing declarations", () => {
  withFixture(undefined, (directory) => {
    expect(() => createPackageDocs(directory)).toThrow(
      "Run pnpm build first",
    )
  })
})

test("rejects generated prose and code containing private locations", () => {
  const blocked = [
    ["", "mnt", "example"].join("/"),
    [10, 0, 0, 1].join("."),
    [172, 31, 0, 1].join("."),
    [192, 168, 0, 1].join("."),
  ]
  const rejected = blocked.map((value) => {
    try {
      assertPublicPackageDocs(
        ["```ts", value, "```"].join("\n"),
        "example.md",
      )
      return false
    } catch {
      return true
    }
  })
  expect(rejected).toEqual(blocked.map(() => true))
  expect(() =>
    assertPublicPackageDocs(
      "1.2.3.4 and /docs/",
      "example.md",
    ),
  ).not.toThrow()
})

test("matches injected private suffix hashes case-insensitively", () => {
  const privateSuffixHashes = [
    "example",
    "example.test",
  ].map((suffix) =>
    createHash("sha256").update(suffix).digest("hex"),
  )
  for (const hostname of [
    "build.EXAMPLE",
    "cdn.Example.Test",
    "example.test",
  ]) {
    expect(() =>
      assertPublicPackageDocs(
        `See https://${hostname}/docs.`,
        "example.md",
        { privateSuffixHashes },
      ),
    ).toThrow("private hostname")
  }
  for (const hostname of [
    "example.test.invalid",
    "unrelated.test",
    "notexample.test",
  ]) {
    expect(() =>
      assertPublicPackageDocs(hostname, "example.md", {
        privateSuffixHashes,
      }),
    ).not.toThrow()
  }
})

test("refuses to generate a page containing private prose", () => {
  withFixture(
    "export declare const PrivateNote: () => null",
    (directory) => {
      const fence = "```"
      writeFileSync(
        join(directory, "src", "PrivateNote.mdx"),
        [
          "# PrivateNote",
          "",
          ["", "mnt", "private"].join("/"),
          "",
          `${fence}tsx`,
          "<PrivateNote />",
          fence,
        ].join("\n"),
      )
      expect(() => createPackageDocs(directory)).toThrow(
        "private mount path",
      )
    },
  )
})

test("skips an export the package refuses with null", () => {
  withFixture("export {}", (directory) => {
    writeFileSync(
      join(directory, "package.json"),
      JSON.stringify({
        name: "@charcuterie/fixture",
        version: "1.0.0",
        exports: {
          ".": { types: "./dist/index.d.ts" },
          "./src/*": "./src/*",
          "./src/internal/*": null,
        },
      }),
    )
    const index =
      createPackageDocs(directory).get("README.md")
    expect(index).toContain("@charcuterie/fixture/src/*")
    expect(index).not.toContain("src/internal")
  })
})
