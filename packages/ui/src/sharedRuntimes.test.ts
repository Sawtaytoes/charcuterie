/**
 * `packages/docs` hosts `ui`'s and `logic`'s tests, and lists the
 * runtimes it shares with them as its own dependencies, so each
 * suite's `optimizeDeps.include` resolves from its config's root. The
 * repo has no pnpm catalog, so nothing else keeps the two
 * declarations on one version: this check compares the versions each
 * package resolves, and fails on any difference. A host that runs a
 * second React, or another editor, tests something no consumer runs.
 */

import { readFile } from "node:fs/promises"
import { join, resolve } from "node:path"

import { expect, test } from "vitest"

const packagesDirectory = resolve(
  import.meta.dirname,
  "../..",
)

/** The packages whose runtimes `packages/docs` hosts. */
const HOSTED = ["ui", "logic"] as const

type Manifest = {
  dependencies?: Record<string, string>
  devDependencies?: Record<string, string>
  peerDependencies?: Record<string, string>
}

const readJson = async <Value>(path: string) =>
  JSON.parse(await readFile(path, "utf8")) as Value

const listDeclared = (manifest: Manifest) =>
  new Set(
    Object.keys({
      ...manifest.dependencies,
      ...manifest.devDependencies,
      ...manifest.peerDependencies,
    }).filter((name) => !name.startsWith("@charcuterie/")),
  )

/** The version `name` resolves to from `packageName`, or `null` when it is not installed there. */
const readResolvedVersion = async (
  packageName: string,
  name: string,
) => {
  try {
    return (
      await readJson<{ version: string }>(
        join(
          packagesDirectory,
          packageName,
          "node_modules",
          name,
          "package.json",
        ),
      )
    ).version
  } catch {
    return null
  }
}

type VersionMismatch = {
  docs: string
  name: string
  other: string
  packageName: string
}

/**
 * Every runtime `docs` and another package both declare that resolves
 * to two versions. A runtime the other package declares but does not
 * install, such as an uninstalled optional peer, is a mismatch too:
 * nothing then says the two agree.
 */
const findVersionMismatches = async (
  declared: {
    docs: ReadonlySet<string>
    others: ReadonlyMap<string, ReadonlySet<string>>
  },
  readVersion: (
    packageName: string,
    name: string,
  ) => Promise<string | null>,
): Promise<VersionMismatch[]> => {
  const mismatches: VersionMismatch[] = []

  for (const [packageName, names] of declared.others) {
    for (const name of [...declared.docs].sort()) {
      if (!names.has(name)) {
        continue
      }

      const docs = await readVersion("docs", name)

      const other = await readVersion(packageName, name)

      if (docs === null || docs !== other) {
        mismatches.push({
          docs: docs ?? "not installed",
          name,
          other: other ?? "not installed",
          packageName,
        })
      }
    }
  }

  return mismatches
}

test("a version mismatch, or a runtime one side does not install, is reported", async () => {
  const versions: Record<string, Record<string, string>> = {
    docs: { "left-pad": "1.3.0", react: "19.2.8" },
    ui: { react: "19.2.7" },
  }

  expect(
    await findVersionMismatches(
      {
        docs: new Set(["left-pad", "react", "vite"]),
        others: new Map([
          ["ui", new Set(["left-pad", "react"])],
        ]),
      },
      async (packageName, name) =>
        versions[packageName]?.[name] ?? null,
    ),
  ).toEqual([
    {
      docs: "1.3.0",
      name: "left-pad",
      other: "not installed",
      packageName: "ui",
    },
    {
      docs: "19.2.8",
      name: "react",
      other: "19.2.7",
      packageName: "ui",
    },
  ])
})

test("packages/docs resolves every runtime it shares with ui and logic to the same version", async () => {
  const docs = listDeclared(
    await readJson<Manifest>(
      join(packagesDirectory, "docs", "package.json"),
    ),
  )

  const others = new Map(
    await Promise.all(
      HOSTED.map(
        async (packageName) =>
          [
            packageName,
            listDeclared(
              await readJson<Manifest>(
                join(
                  packagesDirectory,
                  packageName,
                  "package.json",
                ),
              ),
            ),
          ] as const,
      ),
    ),
  )

  // The check covers the runtimes the docs suites prebundle.
  expect(others.get("ui")).toContain("react")

  expect(docs).toContain("react")

  expect(
    await findVersionMismatches(
      { docs, others },
      readResolvedVersion,
    ),
  ).toEqual([])
})
