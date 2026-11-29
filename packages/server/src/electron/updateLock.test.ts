import { existsSync } from "node:fs"
import {
  mkdtemp,
  readdir,
  readFile,
  rm,
  utimes,
  writeFile,
} from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import {
  afterEach,
  beforeEach,
  describe,
  expect,
  test,
} from "vitest"

import { createUpdateLock } from "./updateLock.ts"

const STALE_AGE_MS = 2 * 60 * 60 * 1000

let directory = ""

/** A lock for one simulated process. Only process 4242 has ended. */
const lockFor = (processId: number) =>
  createUpdateLock({
    directory,
    getIsProcessAlive: (id) => id !== 4242,
    now: () => Date.now(),
    processId,
    staleAgeMs: STALE_AGE_MS,
  })

const writeDeadLock = () =>
  writeFile(
    join(directory, "update.lock"),
    JSON.stringify({ atMs: Date.now(), pid: 4242 }),
  )

describe("createUpdateLock", () => {
  beforeEach(async () => {
    directory = await mkdtemp(
      join(tmpdir(), "update-lock-"),
    )
  })

  afterEach(async () => {
    await rm(directory, { force: true, recursive: true })
  })

  test("one process holds it; another waits until it is released", async () => {
    const first = lockFor(1)
    const second = lockFor(2)

    expect(await first.acquire()).toBe(true)
    expect(await second.acquire()).toBe(false)

    await first.release()

    expect(await second.acquire()).toBe(true)
  })

  test("many processes taking over one dead lock at once: exactly one wins", async () => {
    for (let round = 0; round < 25; round += 1) {
      await writeDeadLock()

      const contenders = Array.from(
        { length: 8 },
        (_, index) => lockFor(100 + index),
      )
      const results = await Promise.all(
        contenders.map((contender) => contender.acquire()),
      )

      expect(results.filter(Boolean)).toHaveLength(1)
      // No takeover marker is left behind.
      expect(await readdir(directory)).toEqual([
        "update.lock",
      ])

      const winner = contenders[results.indexOf(true)]

      await winner?.release()
      expect(await readdir(directory)).toEqual([])
    }
  })

  test("a lock older than the stale age is taken over even when its process id is in use", async () => {
    await writeFile(
      join(directory, "update.lock"),
      JSON.stringify({
        atMs: Date.now() - STALE_AGE_MS,
        pid: 1,
      }),
    )

    expect(await lockFor(2).acquire()).toBe(true)
  })

  test("release never removes a lock another process took over", async () => {
    const first = lockFor(1)

    expect(await first.acquire()).toBe(true)

    const takenOver = JSON.stringify({
      atMs: Date.now(),
      pid: 7,
    })

    await writeFile(
      join(directory, "update.lock"),
      takenOver,
    )
    await first.release()

    expect(
      await readFile(
        join(directory, "update.lock"),
        "utf8",
      ),
    ).toBe(takenOver)
  })

  test("a takeover marker abandoned by a crashed process is cleared", async () => {
    await writeDeadLock()

    const deadText = await readFile(
      join(directory, "update.lock"),
      "utf8",
    )
    const { createHash } = await import("node:crypto")
    const markerPath = join(
      directory,
      `update.lock.takeover-${createHash("sha1").update(deadText).digest("hex")}`,
    )

    await writeFile(markerPath, "4242")

    const old = new Date(Date.now() - STALE_AGE_MS - 60_000)

    await utimes(markerPath, old, old)

    // The first attempt finds the marker, clears it, and gives up.
    expect(await lockFor(2).acquire()).toBe(false)
    expect(existsSync(markerPath)).toBe(false)
    // The next attempt takes the dead lock over.
    expect(await lockFor(2).acquire()).toBe(true)
  })
})
