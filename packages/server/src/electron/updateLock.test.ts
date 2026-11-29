import { spawn } from "node:child_process"
import { randomUUID } from "node:crypto"
import { once } from "node:events"

import { describe, expect, test } from "vitest"

import {
  createUpdateLock,
  getUpdateLockPipePath,
} from "./updateLock.ts"

/**
 * A Linux abstract socket: like a Windows named pipe, it exists only
 * while a process listens on it, and vanishes when that process ends.
 */
const newLockPath = () =>
  `\0update-lock-test-${randomUUID()}`

describe("createUpdateLock", () => {
  test("one process holds it; another gets it once it is released", async () => {
    const path = newLockPath()
    const first = createUpdateLock({ path })
    const second = createUpdateLock({ path })

    expect(await first.acquire()).toBe(true)
    expect(await second.acquire()).toBe(false)
    // Asking again while holding it keeps it.
    expect(await first.acquire()).toBe(true)

    await first.release()

    expect(await second.acquire()).toBe(true)
    await second.release()
  })

  test("many contenders at once: exactly one wins", async () => {
    for (let round = 0; round < 25; round += 1) {
      const path = newLockPath()
      const contenders = Array.from({ length: 8 }, () =>
        createUpdateLock({ path }),
      )
      const results = await Promise.all(
        contenders.map((contender) => contender.acquire()),
      )

      expect(results.filter(Boolean)).toHaveLength(1)
      await Promise.all(
        contenders.map((contender) => contender.release()),
      )
    }
  })

  test("a holder that is killed frees the lock with no clean-up", async () => {
    const path = newLockPath()
    const holder = spawn(
      process.execPath,
      [
        "-e",
        `require("node:net").createServer().listen(${JSON.stringify(path)}, () => console.log("held"))`,
      ],
      { stdio: ["ignore", "pipe", "inherit"] },
    )

    await once(holder.stdout, "data")

    const lock = createUpdateLock({ path })

    expect(await lock.acquire()).toBe(false)

    holder.kill("SIGKILL")
    await once(holder, "exit")

    expect(await lock.acquire()).toBe(true)
    await lock.release()
  })
})

describe("getUpdateLockPipePath", () => {
  test("names a Windows pipe per app and per install, ignoring case", () => {
    const path = getUpdateLockPipePath({
      appName: "image-viewer",
      scope:
        "C:\\Users\\someone\\AppData\\Local\\Temp\\image-viewer-self-update",
    })

    expect(path).toMatch(
      /^\\\\\.\\pipe\\image-viewer-self-update-[0-9a-f]{32}$/,
    )
    expect(
      getUpdateLockPipePath({
        appName: "image-viewer",
        scope:
          "c:\\users\\someone\\appdata\\local\\temp\\image-viewer-self-update",
      }),
    ).toBe(path)
    expect(
      getUpdateLockPipePath({
        appName: "image-viewer",
        scope:
          "C:\\Users\\other\\AppData\\Local\\Temp\\image-viewer-self-update",
      }),
    ).not.toBe(path)
  })
})
