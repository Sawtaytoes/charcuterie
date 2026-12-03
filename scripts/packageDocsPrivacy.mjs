import { createHash } from "node:crypto"
import { readdirSync, readFileSync } from "node:fs"
import { isIP } from "node:net"
import { join, relative } from "node:path"
import { fileURLToPath } from "node:url"

// Store private suffixes as hashes so this repository does not name them.
const defaultPrivateSuffixHashes = [
  "8adc0a1c227545b433a8fe4ff9109e55948b146f8a6a3d4f13e996459a9956a7",
  "c3e1da0d36fd9cb15409145d11fb6837957ab8efb001cedc4d3ec6c62743dff0",
]

const hasPrivateHostname = (contents, hashes) => {
  for (const [hostname] of contents.matchAll(
    /[a-z0-9-]+(?:\.[a-z0-9-]+)+/gi,
  )) {
    const labels = hostname.toLowerCase().split(".")
    for (const suffix of [
      labels.at(-1),
      labels.slice(-2).join("."),
    ]) {
      const digest = createHash("sha256")
        .update(suffix)
        .digest("hex")
      if (hashes.includes(digest)) return true
    }
  }
  return false
}

export const assertPublicPackageDocs = (
  contents,
  file,
  { privateSuffixHashes = defaultPrivateSuffixHashes } = {},
) => {
  const locations = [
    [
      hasPrivateHostname(contents, privateSuffixHashes),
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
