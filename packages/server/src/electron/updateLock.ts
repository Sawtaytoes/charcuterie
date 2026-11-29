/**
 * ONE PROCESS OF AN APP AT A TIME DOWNLOADS AND INSTALLS AN UPDATE.
 *
 * Image Viewer can run several processes, and each one checks for
 * updates. The lock is a Windows named pipe that the holder listens
 * on. Windows lets only one process create a pipe of a given name
 * (libuv creates it with `FILE_FLAG_FIRST_PIPE_INSTANCE`), so a
 * second `listen` fails with `EADDRINUSE`. The operating system owns
 * the pipe: it disappears when the holder closes it or the process
 * ends, crashed or not, so there is no stale lock to judge and no
 * takeover race.
 *
 * A lock file was tried first and rejected. Creating the file and
 * writing its owner are two steps, so another process can read an
 * empty file and judge it stale; and every scheme for removing a
 * stale file has a window in which two processes both remove and
 * recreate it.
 *
 * The pipe accepts connections, as every listening pipe does; each
 * one is closed at once, and nothing is ever read or written. Pipe
 * names are machine-wide and the default access lets other local
 * accounts open one, so another account on the same computer could
 * see that an update is running, or take the name first and delay
 * this app's updates. It can learn nothing else. The other local
 * accounts of a desktop computer are trusted, so that is accepted.
 */

import { createHash } from "node:crypto"
import { createServer, type Server } from "node:net"

export type UpdateLock = {
  /** True when this process now holds the lock. */
  readonly acquire: () => Promise<boolean>
  /** Give the lock up, if this process holds it. */
  readonly release: () => Promise<void>
}

/**
 * The pipe path for one install: `\\.\pipe\<app>-self-update-<hash>`.
 * The hash is of `scope`, the Squirrel install folder (the one that
 * holds `Update.exe`). Squirrel installs per user, so two users on one
 * computer never share a lock, and every process of one install does,
 * whatever its `TEMP` folder.
 */
export const getUpdateLockPipePath = ({
  appName,
  scope,
}: {
  appName: string
  scope: string
}): string =>
  `\\\\.\\pipe\\${appName}-self-update-${createHash(
    "sha256",
  )
    .update(scope.toLowerCase())
    .digest("hex")
    .slice(0, 32)}`

export const createUpdateLock = ({
  path,
}: {
  /**
   * The pipe path (`getUpdateLockPipePath`). Tests on Linux pass an
   * abstract socket name, which also vanishes with its process.
   */
  path: string
}): UpdateLock => {
  let server: Server | null = null

  const acquire = (): Promise<boolean> => {
    if (server !== null) {
      return Promise.resolve(true)
    }

    return new Promise((resolve, reject) => {
      const candidate = createServer((connection) => {
        connection.destroy()
      })

      candidate.once("error", (error) => {
        if (
          "code" in error &&
          error.code === "EADDRINUSE"
        ) {
          resolve(false)

          return
        }

        reject(error)
      })

      candidate.listen({ exclusive: true, path }, () => {
        // Holding the lock must not keep the app running.
        candidate.unref()
        server = candidate
        resolve(true)
      })
    })
  }

  const release = (): Promise<void> => {
    const held = server

    server = null

    if (held === null) {
      return Promise.resolve()
    }

    return new Promise((resolve) => {
      held.close(() => {
        resolve()
      })
    })
  }

  return { acquire, release }
}
