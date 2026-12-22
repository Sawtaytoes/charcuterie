/**
 * A LOCAL SQUIRREL FEED, DOWNLOADED FROM ONE RELEASE.
 *
 * Squirrel.Windows can read its feed from a web address or from a
 * folder. Given a web address, it adds the app's package id, its
 * installed version, and the processor architecture to the
 * `RELEASES` request as a query string. GitHub, or an app's own
 * release server, serves the same static file without them, so they are information the request
 * does not need. This module downloads the release's `RELEASES`
 * file and full package with plain requests, checks the package
 * against the size and SHA-1 that `RELEASES` states, and writes
 * them to a folder. Squirrel then installs from the folder and
 * makes no request of its own.
 *
 * A failure is one of two kinds, because the caller treats them
 * differently:
 *
 * - `broken`: the release itself is wrong — no full package in
 *   `RELEASES`, a file the server does not have, or a package whose size
 *   or hash does not match. Asking again gets the same answer, so
 *   the caller skips that release.
 * - `failed`: the network or the disk failed. The next check tries
 *   the same release again.
 */

import { createHash } from "node:crypto"
import { createWriteStream } from "node:fs"
import { writeFile } from "node:fs/promises"
import { join } from "node:path"
import { Readable } from "node:stream"
import { pipeline } from "node:stream/promises"
import type { ReadableStream as NodeReadableStream } from "node:stream/web"

export type SquirrelPackageEntry = {
  /** The package's file name, such as `castkit-0.5.0-full.nupkg`. */
  readonly fileName: string
  /** The `RELEASES` line, without a byte-order mark. */
  readonly line: string
  /** Upper-case hexadecimal. */
  readonly sha1: string
  readonly sizeBytes: number
}

export type SquirrelFeedResult =
  | { readonly kind: "ready" }
  | {
      readonly kind: "broken"
      readonly reason: string
    }
  | {
      readonly kind: "failed"
      readonly reason: string
    }

const releasesLinePattern =
  /^([0-9A-Fa-f]{40})\s+(\S+)\s+(\d+)$/

const safeFileNamePattern = /^[A-Za-z0-9._-]+$/

const ONE_MINUTE_MS = 60_000

const INDEX_TIMEOUT_MS = ONE_MINUTE_MS

/** A full package is 100 to 200 MB; allow a slow connection. */
const PACKAGE_TIMEOUT_MS = 60 * ONE_MINUTE_MS

/**
 * The full package for `version` in a `RELEASES` file, or null when
 * it lists none. Delta packages are ignored: the local feed carries
 * the full package only.
 */
export const findFullPackage = ({
  packageId,
  releasesText,
  version,
}: {
  /**
   * Squirrel's package id, such as `castkit`. When given, a package
   * with any other id is ignored, so another app's package uploaded
   * by mistake is never installed.
   */
  packageId?: string
  releasesText: string
  version: string
}): SquirrelPackageEntry | null =>
  releasesText
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .flatMap((line): SquirrelPackageEntry[] => {
      const match = releasesLinePattern.exec(line)

      if (match === null) {
        return []
      }

      const [, sha1 = "", fileName = "", size = ""] = match

      return safeFileNamePattern.test(fileName) &&
        (packageId === undefined
          ? fileName.endsWith(`-${version}-full.nupkg`)
          : fileName ===
            `${packageId}-${version}-full.nupkg`)
        ? [
            {
              fileName,
              line,
              sha1: sha1.toUpperCase(),
              sizeBytes: Number(size),
            },
          ]
        : []
    })[0] ?? null

const describeError = (error: unknown): string =>
  error instanceof Error ? error.message : String(error)

/** A 404 means the server does not have the file: the release is broken. */
const describeRefusal = (
  fileName: string,
  status: number,
): SquirrelFeedResult => ({
  kind: status === 404 ? "broken" : "failed",
  reason: `The server answered ${status} for ${fileName}.`,
})

export const downloadSquirrelFeed = async ({
  baseUrl,
  directory,
  fetch,
  packageId,
  redirect = "follow",
  signal,
  version,
}: {
  /** The release's download folder, with no trailing slash. */
  baseUrl: string
  /**
   * An empty folder the caller owns. It receives `RELEASES` and the
   * package; the caller removes it when Squirrel is done with it, or
   * after any failure.
   */
  directory: string
  fetch: typeof globalThis.fetch
  /** Squirrel's package id; see `findFullPackage`. */
  packageId?: string
  /** `manual` refuses a redirect instead of following it. */
  redirect?: "follow" | "manual"
  /** Aborts both downloads, for example when the updater stops. */
  signal?: AbortSignal
  version: string
}): Promise<SquirrelFeedResult> => {
  const withTimeout = (timeoutMs: number): AbortSignal =>
    signal === undefined
      ? AbortSignal.timeout(timeoutMs)
      : AbortSignal.any([
          signal,
          AbortSignal.timeout(timeoutMs),
        ])

  try {
    const indexResponse = await fetch(
      `${baseUrl}/RELEASES`,
      {
        redirect,
        signal: withTimeout(INDEX_TIMEOUT_MS),
      },
    )

    if (!indexResponse.ok) {
      return describeRefusal(
        "RELEASES",
        indexResponse.status,
      )
    }

    const entry = findFullPackage({
      packageId,
      releasesText: await indexResponse.text(),
      version,
    })

    if (entry === null) {
      return {
        kind: "broken",
        reason: `RELEASES lists no full package${packageId === undefined ? "" : ` named ${packageId}`} for ${version}.`,
      }
    }

    // One deadline for the whole transfer, request and body.
    const packageSignal = withTimeout(PACKAGE_TIMEOUT_MS)
    const packageResponse = await fetch(
      `${baseUrl}/${encodeURIComponent(entry.fileName)}`,
      { redirect, signal: packageSignal },
    )

    if (
      !packageResponse.ok ||
      packageResponse.body === null
    ) {
      return describeRefusal(
        entry.fileName,
        packageResponse.status,
      )
    }

    const hash = createHash("sha1")
    let sizeBytes = 0

    await pipeline(
      Readable.fromWeb(
        packageResponse.body as NodeReadableStream<Uint8Array>,
      ),
      async function* countAndHash(
        source: AsyncIterable<Uint8Array>,
      ) {
        for await (const chunk of source) {
          hash.update(chunk)
          sizeBytes += chunk.byteLength

          yield chunk
        }
      },
      createWriteStream(join(directory, entry.fileName)),
      { signal: packageSignal },
    )

    const sha1 = hash.digest("hex").toUpperCase()

    if (
      sizeBytes !== entry.sizeBytes ||
      sha1 !== entry.sha1
    ) {
      return {
        kind: "broken",
        reason: `${entry.fileName} is ${sizeBytes} bytes with SHA-1 ${sha1}; RELEASES says ${entry.sizeBytes} bytes with SHA-1 ${entry.sha1}.`,
      }
    }

    await writeFile(
      join(directory, "RELEASES"),
      `${entry.line}\n`,
    )

    return { kind: "ready" }
  } catch (error) {
    return {
      kind: "failed",
      reason: describeError(error),
    }
  }
}
