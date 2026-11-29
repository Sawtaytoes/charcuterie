/**
 * ONE PROCESS OF AN APP AT A TIME DOWNLOADS AND INSTALLS AN UPDATE.
 *
 * Image Viewer can run several processes, and each one checks for
 * updates. The lock is a file, `update.lock`, created with an
 * exclusive create, so only one process can make it. It holds the
 * owner's process id and the time it was taken.
 *
 * ## Taking over a stale lock without a race
 *
 * A process that crashes leaves its lock behind. A lock is stale
 * when its process has ended, or when it is older than
 * `staleAgeMs` (Windows reuses process ids). The obvious recovery
 * — "the lock is stale, so delete it and create mine" — is a race:
 * two processes read the same stale lock, the first deletes it and
 * creates its own, and the second then deletes the FIRST process's
 * new lock, because it decided on what it read earlier. Both then
 * download.
 *
 * So the right to remove a stale lock is itself claimed with an
 * exclusive create: a marker file named after that exact lock's
 * contents. One contender creates the marker; the rest give up and
 * check again later. The winner reads the lock once more and removes
 * it only if it is still the very lock judged stale, then competes
 * for a new lock with an exclusive create like anyone else.
 *
 * A marker left by a process that crashed mid-takeover is itself
 * removed once it is older than `staleAgeMs`.
 */

import { createHash, randomUUID } from "node:crypto"
import {
  mkdir,
  readFile,
  rm,
  stat,
  writeFile,
} from "node:fs/promises"
import { join } from "node:path"

export type UpdateLock = {
  /** True when this process now holds the lock. */
  readonly acquire: () => Promise<boolean>
  /** Remove the lock, if this process still holds it. */
  readonly release: () => Promise<void>
}

const LOCK_FILE_NAME = "update.lock"

const TAKEOVER_PREFIX = "update.lock.takeover-"

const getHasCode = (
  error: unknown,
  code: string,
): boolean =>
  error instanceof Error &&
  "code" in error &&
  error.code === code

const readText = async (
  path: string,
): Promise<string | null> => {
  try {
    return await readFile(path, "utf8")
  } catch (error) {
    if (getHasCode(error, "ENOENT")) {
      return null
    }

    throw error
  }
}

/** Create `path` only if it does not exist. False when it does. */
const createExclusive = async (
  path: string,
  text: string,
): Promise<boolean> => {
  try {
    await writeFile(path, text, { flag: "wx" })

    return true
  } catch (error) {
    if (getHasCode(error, "EEXIST")) {
      return false
    }

    throw error
  }
}

const parseHolder = (
  text: string,
): { atMs: number; processId: number } | null => {
  try {
    const holder: unknown = JSON.parse(text)

    return typeof holder === "object" &&
      holder !== null &&
      "atMs" in holder &&
      "pid" in holder &&
      typeof holder.atMs === "number" &&
      typeof holder.pid === "number"
      ? { atMs: holder.atMs, processId: holder.pid }
      : null
  } catch {
    return null
  }
}

export const createUpdateLock = ({
  directory,
  getIsProcessAlive,
  now,
  processId = process.pid,
  staleAgeMs,
}: {
  /** A folder the app owns; created when missing. */
  directory: string
  getIsProcessAlive: (processId: number) => boolean
  now: () => number
  /** Injected for tests. */
  processId?: number
  staleAgeMs: number
}): UpdateLock => {
  const lockPath = join(directory, LOCK_FILE_NAME)

  /** What this process wrote, while it holds the lock. */
  let heldText: string | null = null

  const tryCreate = async (): Promise<boolean> => {
    // The random token makes every lock's text unique, so a takeover
    // marker names exactly one lock.
    const text = JSON.stringify({
      atMs: now(),
      pid: processId,
      token: randomUUID(),
    })

    if (await createExclusive(lockPath, text)) {
      heldText = text

      return true
    }

    return false
  }

  const getIsStale = (text: string): boolean => {
    const holder = parseHolder(text)

    return (
      holder === null ||
      holder.atMs <= now() - staleAgeMs ||
      !getIsProcessAlive(holder.processId)
    )
  }

  /** Remove a takeover marker abandoned by a crashed process. */
  const removeAbandonedMarker = async (
    markerPath: string,
  ) => {
    try {
      const { mtimeMs } = await stat(markerPath)

      if (mtimeMs <= now() - staleAgeMs) {
        await rm(markerPath, { force: true })
      }
    } catch (error) {
      if (!getHasCode(error, "ENOENT")) {
        throw error
      }
    }
  }

  const acquire = async (): Promise<boolean> => {
    if (heldText !== null) {
      return true
    }

    await mkdir(directory, { recursive: true })

    if (await tryCreate()) {
      return true
    }

    const staleText = await readText(lockPath)

    if (staleText === null) {
      // Released between the two steps; compete for it.
      return tryCreate()
    }

    if (!getIsStale(staleText)) {
      return false
    }

    const markerPath = join(
      directory,
      `${TAKEOVER_PREFIX}${createHash("sha1")
        .update(staleText)
        .digest("hex")}`,
    )

    if (
      !(await createExclusive(
        markerPath,
        String(processId),
      ))
    ) {
      await removeAbandonedMarker(markerPath)

      return false
    }

    try {
      // Remove the lock only if it is still the one judged stale.
      if ((await readText(lockPath)) === staleText) {
        await rm(lockPath, { force: true })
      }

      return await tryCreate()
    } finally {
      await rm(markerPath, { force: true })
    }
  }

  const release = async () => {
    const text = heldText

    if (text === null) {
      return
    }

    heldText = null

    // Another process may have taken over a lock it judged stale;
    // never remove that one.
    if ((await readText(lockPath)) === text) {
      await rm(lockPath, { force: true })
    }
  }

  return { acquire, release }
}
