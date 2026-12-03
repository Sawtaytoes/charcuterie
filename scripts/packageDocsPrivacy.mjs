import { readdirSync, readFileSync } from "node:fs"
import { isIP } from "node:net"
import { join, relative } from "node:path"
import { fileURLToPath } from "node:url"

export const assertPublicPackageDocs = (contents, file) => {
  const locations = [
    [
      /\.octen\b|\bocten\.dev\b/i.test(contents),
      "private hostname",
    ],
    [/\/mnt\//i.test(contents), "private mount path"],
    [
      [
        ...contents.matchAll(
          /\b\d{1,3}(?:\.\d{1,3}){3}\b/g,
        ),
      ].some(([address]) => {
        if (isIP(address) !== 4) return false
        const [first, second] = address
          .split(".")
          .map(Number)
        return (
          first === 10 ||
          (first === 172 && second >= 16 && second <= 31) ||
          (first === 192 && second === 168)
        )
      }),
      "RFC1918 address",
    ],
  ]
  const found = locations
    .filter(([match]) => match)
    .map(([, reason]) => reason)
  if (found.length)
    throw new Error(
      `${file}: generated package documentation contains ${found.join(", ")}`,
    )
}

export const checkPackageDocsDirectory = (directory) => {
  for (const entry of readdirSync(directory, {
    recursive: true,
    withFileTypes: true,
  })) {
    if (!entry.isFile()) continue
    const file = join(entry.parentPath, entry.name)
    assertPublicPackageDocs(
      readFileSync(file, "utf8"),
      relative(directory, file),
    )
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const directories = process.argv.slice(2)
  if (!directories.length)
    throw new Error(
      "Pass at least one unpacked docs or skills directory.",
    )
  for (const directory of directories)
    checkPackageDocsDirectory(directory)
}
