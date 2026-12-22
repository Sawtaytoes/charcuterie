import { createHash, randomUUID } from "node:crypto"
import { EventEmitter } from "node:events"
import { existsSync } from "node:fs"
import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  utimes,
  writeFile,
} from "node:fs/promises"
import { tmpdir } from "node:os"
import { join, sep } from "node:path"

import {
  afterEach,
  beforeEach,
  describe,
  expect,
  test,
  vi,
} from "vitest"

import {
  ABANDONED_DOWNLOAD_AGE_MS,
  type AutoUpdaterLike,
  DEFAULT_CHECK_INTERVAL_MS,
  DEFAULT_FIRST_CHECK_DELAY_MS,
  FIRST_RUN_CHECK_DELAY_MS,
  MAX_RELEASE_PAGES,
  RESTART_RETRY_DELAY_MS,
  type ReleaseFeed,
  readInstalledVersions,
  type SelfUpdate,
  type SelfUpdateCommonOptions,
  type SelfUpdateOptions,
  startSelfUpdate,
} from "./startSelfUpdate.ts"
import {
  createUpdateLock,
  getUpdateLockPipePath,
} from "./updateLock.ts"

// Watched, so a test can see the name the lock is given.
vi.mock(
  import("./updateLock.ts"),
  async (importOriginal) => {
    const original = await importOriginal()

    return {
      ...original,
      getUpdateLockPipePath: vi.fn(
        original.getUpdateLockPipePath,
      ),
    }
  },
)

const OWNER = "example"
const REPO = "desktop-app"
const DOWNLOAD_PREFIX = `https://github.com/${OWNER}/${REPO}/releases/download/`

type FakeAutoUpdater = AutoUpdaterLike & {
  readonly checkForUpdates: ReturnType<typeof vi.fn>
  readonly emit: (
    event: string,
    ...details: unknown[]
  ) => void
  readonly feedUrls: string[]
  readonly listenerCount: () => number
  readonly quitAndInstall: ReturnType<typeof vi.fn>
}

const createFakeAutoUpdater = (): FakeAutoUpdater => {
  const emitter = new EventEmitter()
  const feedUrls: string[] = []

  return {
    checkForUpdates: vi.fn(),
    emit: (event, ...details) => {
      emitter.emit(event, ...details)
    },
    feedUrls,
    listenerCount: () =>
      emitter
        .eventNames()
        .reduce(
          (total, name) =>
            total + emitter.listenerCount(name),
          0,
        ),
    on: (
      event: string,
      listener: (...details: unknown[]) => void,
    ) => emitter.on(event, listener),
    quitAndInstall: vi.fn(),
    removeListener: (
      event: string,
      listener: (...details: unknown[]) => void,
    ) => emitter.removeListener(event, listener),
    setFeedURL: ({ url }) => {
      feedUrls.push(url)
    },
  } as FakeAutoUpdater
}

/** Timers the test runs by hand, on a clock it moves by hand. */
const createClock = () => {
  const timers = new Map<
    number,
    { atMs: number; run: () => void }
  >()
  let nowMs = 0
  let lastId = 0

  return {
    advance: (durationMs: number) => {
      const targetMs = nowMs + durationMs

      for (;;) {
        const [due] = [...timers.entries()]
          .filter(([, timer]) => timer.atMs <= targetMs)
          .sort(
            ([, left], [, right]) => left.atMs - right.atMs,
          )

        if (due === undefined) {
          break
        }

        const [id, timer] = due

        timers.delete(id)
        nowMs = timer.atMs
        timer.run()
      }

      nowMs = targetMs
    },
    clearTimer: (timer: unknown) => {
      timers.delete(timer as number)
    },
    getPendingDelays: () =>
      [...timers.values()].map(
        (timer) => timer.atMs - nowMs,
      ),
    now: () => nowMs,
    setTimer: (run: () => void, delayMs: number) => {
      lastId += 1
      timers.set(lastId, { atMs: nowMs + delayMs, run })

      return lastId
    },
  }
}

/** One entry of GitHub's release list, as the API sends it. */
const release = (
  tag: string,
  assetNames = [
    "RELEASES",
    `app-${tag.replace(/^\D+/, "")}-full.nupkg`,
  ],
) => ({
  assets: assetNames.map((name) => ({ name })),
  draft: false,
  prerelease: false,
  tag_name: tag,
})

const packageBytes = (version: string) =>
  new TextEncoder().encode(`package ${version}`)

/** The files of one release: `RELEASES` and the package it names. */
const releaseFiles = (
  tag: string,
  {
    bytes,
    stated,
  }: { bytes?: Uint8Array; stated?: Uint8Array } = {},
) => {
  const version = tag.replace(/^\D+/, "")
  const fileName = `app-${version}-full.nupkg`
  const actual = bytes ?? packageBytes(version)
  const described = stated ?? actual
  const sha1 = createHash("sha1")
    .update(described)
    .digest("hex")
    .toUpperCase()

  return {
    [`${tag}/RELEASES`]: `\uFEFF${sha1} ${fileName} ${described.byteLength}`,
    [`${tag}/${fileName}`]: actual,
  }
}

/** A fake GitHub: the release list, paged, and release downloads. */
const createGitHub = ({
  files = {},
  releases = [],
}: {
  files?: Record<string, string | Uint8Array>
  releases?: unknown[]
}) =>
  vi.fn<typeof globalThis.fetch>(async (input) => {
    const url = new URL(String(input))

    if (url.hostname === "api.github.com") {
      const page = Number(
        url.searchParams.get("page") ?? "1",
      )
      const perPage = Number(
        url.searchParams.get("per_page"),
      )

      return new Response(
        JSON.stringify(
          releases.slice(
            (page - 1) * perPage,
            page * perPage,
          ),
        ),
        { headers: { "content-type": "application/json" } },
      )
    }

    const key = decodeURIComponent(
      String(input).slice(DOWNLOAD_PREFIX.length),
    )
    const body = files[key]

    return body === undefined
      ? new Response("Not Found", { status: 404 })
      : new Response(body)
  })

const FEED_DOWNLOAD_PREFIX =
  "https://updates.example.com/desktop-app/download/"

const FEED: ReleaseFeed = {
  downloadBaseUrl: FEED_DOWNLOAD_PREFIX,
  listUrl:
    "https://updates.example.com/desktop-app/releases?limit=50",
}

/** A fake release feed: one list, and release downloads. */
const createReleaseFeed = ({
  files = {},
  listBody = [],
}: {
  files?: Record<string, string | Uint8Array>
  listBody?: unknown
}) =>
  vi.fn<typeof globalThis.fetch>(async (input) => {
    const url = String(input)

    if (url === FEED.listUrl) {
      return Response.json(listBody)
    }

    const body = url.startsWith(FEED_DOWNLOAD_PREFIX)
      ? files[
          decodeURIComponent(
            url.slice(FEED_DOWNLOAD_PREFIX.length),
          )
        ]
      : undefined

    return body === undefined
      ? new Response("Not Found", { status: 404 })
      : new Response(body)
  })

let downloadParentDirectory = ""
let lockPath = ""

type StartOverrides = Partial<SelfUpdateCommonOptions> & {
  autoUpdater: FakeAutoUpdater
  clock: ReturnType<typeof createClock>
}

/** Every option but the release source, for a test. */
const getCommonOptions = ({
  clock,
  ...options
}: StartOverrides): SelfUpdateCommonOptions => ({
  app: { getVersion: () => "1.0.0", isPackaged: true },
  argv: [],
  clearTimer: clock.clearTimer,
  downloadParentDirectory,
  getHasSquirrelInstall: () => true,
  getInstalledVersions: () => ["1.0.0"],
  updateLockPath: lockPath,
  log: () => undefined,
  now: clock.now,
  platform: "win32",
  setTimer: clock.setTimer,
  tagPrefix: "v",
  ...options,
})

const start = ({
  owner = OWNER,
  repo = REPO,
  ...overrides
}: StartOverrides & { owner?: string; repo?: string }) =>
  startSelfUpdate({
    ...getCommonOptions(overrides),
    owner,
    repo,
  })

const startFromFeed = ({
  appName = REPO,
  releaseFeed = FEED,
  ...overrides
}: StartOverrides & {
  appName?: string
  releaseFeed?: ReleaseFeed
}) =>
  startSelfUpdate({
    ...getCommonOptions(overrides),
    appName,
    releaseFeed,
  })

/** Wait until no check or download is running. */
const settle = async (updater: SelfUpdate) => {
  await vi.waitFor(() => {
    expect(["checking", "downloading"]).not.toContain(
      updater.getState().kind,
    )
  })
}

const listDownloads = async () =>
  (await readdir(downloadParentDirectory)).filter((name) =>
    name.startsWith("download-"),
  )

describe("startSelfUpdate", () => {
  beforeEach(async () => {
    downloadParentDirectory = await mkdtemp(
      join(tmpdir(), "self-update-test-"),
    )
    // A Linux abstract socket stands in for the Windows named pipe.
    lockPath = `\0self-update-test-${randomUUID()}`
  })

  afterEach(async () => {
    await rm(downloadParentDirectory, {
      force: true,
      recursive: true,
    })
  })

  test("waits a minute, downloads the newer release, and gives Squirrel a local folder", async () => {
    const autoUpdater = createFakeAutoUpdater()
    const clock = createClock()
    const fetch = createGitHub({
      files: releaseFiles("v1.1.0"),
      releases: [release("v1.1.0"), release("v0.9.0")],
    })

    const updater = start({ autoUpdater, clock, fetch })

    clock.advance(DEFAULT_FIRST_CHECK_DELAY_MS - 1)
    expect(fetch).not.toHaveBeenCalled()

    clock.advance(1)
    await settle(updater)

    expect(
      fetch.mock.calls.map(([url]) => String(url)),
    ).toEqual([
      `https://api.github.com/repos/${OWNER}/${REPO}/releases?per_page=30&page=1`,
      `${DOWNLOAD_PREFIX}v1.1.0/RELEASES`,
      `${DOWNLOAD_PREFIX}v1.1.0/app-1.1.0-full.nupkg`,
    ])
    expect(updater.getState()).toEqual({
      kind: "installing",
      version: "1.1.0",
    })

    const [feed] = autoUpdater.feedUrls

    expect(autoUpdater.feedUrls).toHaveLength(1)
    expect(feed?.startsWith(downloadParentDirectory)).toBe(
      true,
    )
    expect(
      autoUpdater.checkForUpdates,
    ).toHaveBeenCalledTimes(1)
    expect((await readdir(feed ?? "")).sort()).toEqual([
      "RELEASES",
      "app-1.1.0-full.nupkg",
    ])
    // No byte-order mark, and only the full package's line.
    expect(
      await readFile(join(feed ?? "", "RELEASES"), "utf8"),
    ).toMatch(/^[0-9A-F]{40} app-1\.1\.0-full\.nupkg 13\n$/)
  })

  test("sends no credential, cookie, or identifier", async () => {
    const autoUpdater = createFakeAutoUpdater()
    const clock = createClock()
    const fetch = createGitHub({
      files: releaseFiles("v1.1.0"),
      releases: [release("v1.1.0")],
    })

    const updater = start({ autoUpdater, clock, fetch })

    await updater.checkNow()

    const [listCall, ...downloadCalls] = fetch.mock.calls

    expect(listCall?.[1]?.headers).toEqual({
      accept: "application/vnd.github+json",
      "x-github-api-version": "2022-11-28",
    })
    expect(listCall?.[1]?.credentials).toBeUndefined()
    downloadCalls.forEach(([url, init]) => {
      expect(new URL(String(url)).search).toBe("")
      expect(init?.headers).toBeUndefined()
      expect(init?.credentials).toBeUndefined()
    })
  })

  test("on Squirrel's first run, waits ten minutes and ignores an earlier checkNow", async () => {
    const autoUpdater = createFakeAutoUpdater()
    const clock = createClock()
    const fetch = createGitHub({})

    const updater = start({
      argv: ["App.exe", "--squirrel-firstrun"],
      autoUpdater,
      clock,
      fetch,
    })

    await updater.checkNow()
    clock.advance(FIRST_RUN_CHECK_DELAY_MS - 1)
    await updater.checkNow()
    expect(fetch).not.toHaveBeenCalled()

    clock.advance(1)
    await settle(updater)
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  test("checks again every interval while nothing is newer", async () => {
    const autoUpdater = createFakeAutoUpdater()
    const clock = createClock()
    const fetch = createGitHub({
      releases: [release("v1.0.0")],
    })

    const updater = start({ autoUpdater, clock, fetch })

    clock.advance(DEFAULT_FIRST_CHECK_DELAY_MS)
    await settle(updater)
    await vi.waitFor(() => {
      expect(clock.getPendingDelays()).toEqual([
        DEFAULT_CHECK_INTERVAL_MS,
      ])
    })
    clock.advance(DEFAULT_CHECK_INTERVAL_MS)
    await settle(updater)

    expect(fetch).toHaveBeenCalledTimes(2)
    expect(
      autoUpdater.checkForUpdates,
    ).not.toHaveBeenCalled()
  })

  test("a failed or refused list request leaves it idle and on schedule", async () => {
    const autoUpdater = createFakeAutoUpdater()
    const clock = createClock()
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce(
        new Response("rate limited", { status: 403 }),
      )

    const updater = start({ autoUpdater, clock, fetch })

    await updater.checkNow()
    expect(updater.getState()).toEqual({ kind: "idle" })

    await updater.checkNow()
    expect(updater.getState()).toEqual({ kind: "idle" })
    expect(clock.getPendingDelays()).toEqual([
      DEFAULT_FIRST_CHECK_DELAY_MS,
    ])
  })

  test("joins a check already running instead of asking twice", async () => {
    const autoUpdater = createFakeAutoUpdater()
    const clock = createClock()
    const fetch = createGitHub({})

    const updater = start({ autoUpdater, clock, fetch })

    await Promise.all([
      updater.checkNow(),
      updater.checkNow(),
    ])

    expect(fetch).toHaveBeenCalledTimes(1)
  })

  test("follows the next page while no release has the app's prefix, up to the budget", async () => {
    const autoUpdater = createFakeAutoUpdater()
    const clock = createClock()
    const serverReleases = Array.from(
      { length: 30 },
      (_, index) => release(`server-v${30 - index}.0.0`),
    )
    const fetch = createGitHub({
      files: releaseFiles("v1.1.0"),
      releases: [...serverReleases, release("v1.1.0")],
    })

    const updater = start({ autoUpdater, clock, fetch })

    await updater.checkNow()

    expect(updater.getState()).toEqual({
      kind: "installing",
      version: "1.1.0",
    })

    const onlyServer = createGitHub({
      releases: Array.from({ length: 200 }, (_, index) =>
        release(`server-v${index}.0.0`),
      ),
    })

    await start({
      autoUpdater: createFakeAutoUpdater(),
      clock: createClock(),
      fetch: onlyServer,
    }).checkNow()

    expect(onlyServer).toHaveBeenCalledTimes(
      MAX_RELEASE_PAGES,
    )
  })

  test("skips a release whose package does not match RELEASES, and installs the next-newest", async () => {
    const autoUpdater = createFakeAutoUpdater()
    const clock = createClock()
    const fetch = createGitHub({
      files: {
        ...releaseFiles("v1.2.0", {
          stated: packageBytes("something else"),
        }),
        ...releaseFiles("v1.1.0"),
      },
      releases: [release("v1.2.0"), release("v1.1.0")],
    })

    const updater = start({ autoUpdater, clock, fetch })

    await updater.checkNow()

    expect(updater.getState()).toEqual({
      kind: "installing",
      version: "1.1.0",
    })
    // The broken download's folder is gone; only the feed is left.
    expect(await listDownloads()).toHaveLength(1)
  })

  test("skips a release whose package GitHub does not have", async () => {
    const autoUpdater = createFakeAutoUpdater()
    const clock = createClock()
    const { "v1.2.0/RELEASES": index } =
      releaseFiles("v1.2.0")
    const fetch = createGitHub({
      files: { "v1.2.0/RELEASES": index ?? "" },
      releases: [release("v1.2.0")],
    })

    const updater = start({ autoUpdater, clock, fetch })

    await updater.checkNow()

    expect(updater.getState()).toEqual({ kind: "idle" })
    expect(
      autoUpdater.checkForUpdates,
    ).not.toHaveBeenCalled()
    expect(await listDownloads()).toEqual([])
  })

  test("a download that fails on the network is tried again at the next check", async () => {
    const autoUpdater = createFakeAutoUpdater()
    const clock = createClock()
    const files = releaseFiles("v1.1.0")
    const github = createGitHub({
      files,
      releases: [release("v1.1.0")],
    })
    let isOffline = true
    const fetch = vi.fn<typeof globalThis.fetch>(
      async (input, init) => {
        if (
          isOffline &&
          String(input).startsWith(DOWNLOAD_PREFIX)
        ) {
          throw new Error("connection reset")
        }

        return github(input, init)
      },
    )

    const updater = start({ autoUpdater, clock, fetch })

    await updater.checkNow()
    expect(updater.getState()).toEqual({ kind: "idle" })
    expect(await listDownloads()).toEqual([])

    isOffline = false
    await updater.checkNow()
    expect(updater.getState()).toEqual({
      kind: "installing",
      version: "1.1.0",
    })
  })

  test("once Squirrel has installed it, checking stops and the folder is removed", async () => {
    const autoUpdater = createFakeAutoUpdater()
    const clock = createClock()
    const fetch = createGitHub({
      files: releaseFiles("v1.1.0"),
      releases: [release("v1.1.0")],
    })

    const updater = start({ autoUpdater, clock, fetch })

    await updater.checkNow()
    const [feed] = autoUpdater.feedUrls

    autoUpdater.emit("update-downloaded")

    expect(updater.getState()).toEqual({
      kind: "ready",
      version: "1.1.0",
    })
    await vi.waitFor(() => {
      expect(existsSync(feed ?? "")).toBe(false)
    })

    clock.advance(10 * DEFAULT_CHECK_INTERVAL_MS)
    expect(fetch).toHaveBeenCalledTimes(3)
    expect(
      autoUpdater.quitAndInstall,
    ).not.toHaveBeenCalled()
  })

  test("Squirrel failing to install returns to idle and tries again at the next check", async () => {
    const autoUpdater = createFakeAutoUpdater()
    const clock = createClock()
    const fetch = createGitHub({
      files: releaseFiles("v1.1.0"),
      releases: [release("v1.1.0")],
    })

    const updater = start({ autoUpdater, clock, fetch })

    await updater.checkNow()
    autoUpdater.emit(
      "error",
      new Error("Update.exe failed"),
    )

    expect(updater.getState()).toEqual({ kind: "idle" })
    expect(clock.getPendingDelays()).toEqual([
      DEFAULT_CHECK_INTERVAL_MS,
    ])

    clock.advance(DEFAULT_CHECK_INTERVAL_MS)
    await settle(updater)

    expect(
      autoUpdater.checkForUpdates,
    ).toHaveBeenCalledTimes(2)
  })

  test("restarts into the update the first time the app says it may", async () => {
    const autoUpdater = createFakeAutoUpdater()
    const clock = createClock()
    const fetch = createGitHub({
      files: releaseFiles("v1.1.0"),
      releases: [release("v1.1.0")],
    })
    const answers = [false, false, true]
    const getIsReadyToRestart = vi.fn(
      () => answers.shift() ?? true,
    )

    const updater = start({
      autoUpdater,
      clock,
      fetch,
      getIsReadyToRestart,
    })

    await updater.checkNow()
    autoUpdater.emit("update-downloaded")
    expect(
      autoUpdater.quitAndInstall,
    ).not.toHaveBeenCalled()

    clock.advance(60_000)
    expect(
      autoUpdater.quitAndInstall,
    ).not.toHaveBeenCalled()

    clock.advance(60_000)
    expect(
      autoUpdater.quitAndInstall,
    ).toHaveBeenCalledTimes(1)
    expect(getIsReadyToRestart).toHaveBeenCalledTimes(3)
  })

  test("a restart that fails, or a readiness test that throws, is tried again later", async () => {
    const autoUpdater = createFakeAutoUpdater()
    const clock = createClock()
    const fetch = createGitHub({
      files: releaseFiles("v1.1.0"),
      releases: [release("v1.1.0")],
    })
    const getIsReadyToRestart = vi
      .fn<() => boolean>()
      .mockImplementationOnce(() => {
        throw new Error("no idle time")
      })
      .mockReturnValue(true)

    const updater = start({
      autoUpdater,
      clock,
      fetch,
      getIsReadyToRestart,
    })

    await updater.checkNow()
    autoUpdater.emit("update-downloaded")
    expect(
      autoUpdater.quitAndInstall,
    ).not.toHaveBeenCalled()

    clock.advance(60_000)
    expect(
      autoUpdater.quitAndInstall,
    ).not.toHaveBeenCalled()

    clock.advance(RESTART_RETRY_DELAY_MS - 60_000)
    expect(
      autoUpdater.quitAndInstall,
    ).toHaveBeenCalledTimes(1)

    autoUpdater.emit(
      "error",
      new Error("could not restart"),
    )
    expect(updater.getState().kind).toBe("ready")

    clock.advance(RESTART_RETRY_DELAY_MS)
    expect(
      autoUpdater.quitAndInstall,
    ).toHaveBeenCalledTimes(2)
  })

  test("stop cancels the schedule and removes its listeners", async () => {
    const autoUpdater = createFakeAutoUpdater()
    const clock = createClock()
    const fetch = createGitHub({
      releases: [release("v1.1.0")],
    })

    const updater = start({ autoUpdater, clock, fetch })

    expect(autoUpdater.listenerCount()).toBe(3)

    updater.stop()
    clock.advance(
      DEFAULT_FIRST_CHECK_DELAY_MS +
        DEFAULT_CHECK_INTERVAL_MS,
    )

    expect(fetch).not.toHaveBeenCalled()
    expect(autoUpdater.listenerCount()).toBe(0)
    await expect(updater.checkNow()).resolves.toEqual({
      kind: "stopped",
    })
  })

  test("stop during an install keeps the listeners until Squirrel finishes", async () => {
    const autoUpdater = createFakeAutoUpdater()
    const clock = createClock()
    const fetch = createGitHub({
      files: releaseFiles("v1.1.0"),
      releases: [release("v1.1.0")],
    })

    const updater = start({ autoUpdater, clock, fetch })

    await updater.checkNow()
    updater.stop()

    expect(autoUpdater.listenerCount()).toBe(3)

    autoUpdater.emit("update-downloaded")

    expect(autoUpdater.listenerCount()).toBe(0)
    expect(updater.getState()).toEqual({ kind: "stopped" })
  })

  test("an ineligible release on page one does not hide an eligible one on page two", async () => {
    const autoUpdater = createFakeAutoUpdater()
    const clock = createClock()
    const pageOne = [
      { ...release("v3.0.0-beta.1"), prerelease: true },
      release("v2.17.0", ["RELEASES"]),
      ...Array.from({ length: 28 }, (_, index) =>
        release(`server-v${index}.0.0`),
      ),
    ]
    const fetch = createGitHub({
      files: releaseFiles("v1.1.0"),
      releases: [...pageOne, release("v1.1.0")],
    })

    const updater = start({ autoUpdater, clock, fetch })

    await updater.checkNow()

    expect(updater.getState()).toEqual({
      kind: "installing",
      version: "1.1.0",
    })
  })

  test("asks for one page when the list ends on it", async () => {
    const autoUpdater = createFakeAutoUpdater()
    const clock = createClock()
    const fetch = createGitHub({
      releases: Array.from({ length: 20 }, (_, index) =>
        release(`v0.${20 - index}.0`),
      ),
    })

    await start({ autoUpdater, clock, fetch }).checkNow()

    expect(fetch).toHaveBeenCalledTimes(1)
  })

  test("a backport published last does not hide a higher version on a later page", async () => {
    const autoUpdater = createFakeAutoUpdater()
    const clock = createClock()
    const pageOne = [
      release("v1.0.0"),
      ...Array.from({ length: 29 }, (_, index) =>
        release(`server-v${index}.0.0`),
      ),
    ]
    const fetch = createGitHub({
      files: releaseFiles("v2.0.0"),
      releases: [...pageOne, release("v2.0.0")],
    })

    const updater = start({ autoUpdater, clock, fetch })

    await updater.checkNow()

    expect(updater.getState()).toEqual({
      kind: "installing",
      version: "2.0.0",
    })
  })

  test("downloads nothing when another process already installed the version", async () => {
    const autoUpdater = createFakeAutoUpdater()
    const clock = createClock()
    const fetch = createGitHub({
      files: releaseFiles("v1.1.0"),
      releases: [release("v1.1.0")],
    })
    const getIsReadyToRestart = vi.fn(() => true)

    const updater = start({
      autoUpdater,
      clock,
      fetch,
      getInstalledVersions: () => ["1.0.0", "1.1.0"],
      getIsReadyToRestart,
    })

    await updater.checkNow()

    expect(updater.getState()).toEqual({
      kind: "ready",
      version: "1.1.0",
    })
    expect(fetch).toHaveBeenCalledTimes(1)
    clock.advance(RESTART_RETRY_DELAY_MS)
    // Electron can restart only into an update it installed itself.
    expect(
      autoUpdater.quitAndInstall,
    ).not.toHaveBeenCalled()
  })

  test("refuses a package with another app's Squirrel id", async () => {
    const autoUpdater = createFakeAutoUpdater()
    const clock = createClock()
    const fetch = createGitHub({
      files: releaseFiles("v1.1.0"),
      releases: [release("v1.1.0")],
    })

    const updater = start({
      autoUpdater,
      clock,
      fetch,
      squirrelPackageId: "other_app",
    })

    await updater.checkNow()

    expect(updater.getState()).toEqual({ kind: "idle" })
    expect(
      autoUpdater.checkForUpdates,
    ).not.toHaveBeenCalled()
    expect(await listDownloads()).toEqual([])
  })

  test("a package transfer cut off part way is removed and tried again later", async () => {
    const autoUpdater = createFakeAutoUpdater()
    const clock = createClock()
    const files = releaseFiles("v1.1.0")
    const github = createGitHub({
      files,
      releases: [release("v1.1.0")],
    })
    const fetch = vi.fn<typeof globalThis.fetch>(
      async (input, init) => {
        if (String(input).endsWith(".nupkg")) {
          let hasSentChunk = false

          return new Response(
            new ReadableStream<Uint8Array>({
              pull: (controller) => {
                if (hasSentChunk) {
                  controller.error(
                    new Error("connection reset"),
                  )

                  return
                }

                hasSentChunk = true
                controller.enqueue(
                  new Uint8Array([1, 2, 3]),
                )
              },
            }),
          )
        }

        return github(input, init)
      },
    )

    const updater = start({ autoUpdater, clock, fetch })

    await updater.checkNow()

    expect(updater.getState()).toEqual({ kind: "idle" })
    expect(await listDownloads()).toEqual([])
  })

  test("a Squirrel hand-off that throws removes the folder", async () => {
    const autoUpdater = createFakeAutoUpdater()
    const clock = createClock()
    const fetch = createGitHub({
      files: releaseFiles("v1.1.0"),
      releases: [release("v1.1.0")],
    })

    autoUpdater.checkForUpdates.mockImplementation(() => {
      throw new Error("Update.exe is missing")
    })

    const updater = start({ autoUpdater, clock, fetch })

    await updater.checkNow()

    expect(updater.getState()).toEqual({ kind: "idle" })
    await vi.waitFor(async () => {
      expect(await listDownloads()).toEqual([])
    })
  })

  test("removes download folders a day old at start, and keeps younger ones", async () => {
    const abandoned = join(
      downloadParentDirectory,
      "download-old",
    )
    const recent = join(
      downloadParentDirectory,
      "download-new",
    )
    const unrelated = join(
      downloadParentDirectory,
      "keep-me",
    )

    await Promise.all(
      [abandoned, recent, unrelated].map((path) =>
        mkdir(path),
      ),
    )

    const old = new Date(
      Date.now() - ABANDONED_DOWNLOAD_AGE_MS - 60_000,
    )

    await utimes(abandoned, old, old)
    await utimes(unrelated, old, old)

    start({
      autoUpdater: createFakeAutoUpdater(),
      clock: { ...createClock(), now: () => Date.now() },
      fetch: createGitHub({}),
    })

    await vi.waitFor(async () => {
      expect(
        (await readdir(downloadParentDirectory)).sort(),
      ).toEqual(["download-new", "keep-me"])
    })
  })

  test("waits while another process holds the update lock, and frees it when Squirrel finishes", async () => {
    const autoUpdater = createFakeAutoUpdater()
    const clock = createClock()
    const fetch = createGitHub({
      files: releaseFiles("v1.1.0"),
      releases: [release("v1.1.0")],
    })
    const otherProcess = createUpdateLock({
      path: lockPath,
    })

    expect(await otherProcess.acquire()).toBe(true)

    const updater = start({ autoUpdater, clock, fetch })

    await updater.checkNow()

    expect(updater.getState()).toEqual({ kind: "idle" })
    expect(fetch).toHaveBeenCalledTimes(1)

    await otherProcess.release()
    await updater.checkNow()

    expect(updater.getState().kind).toBe("installing")
    expect(await otherProcess.acquire()).toBe(false)

    autoUpdater.emit("update-downloaded")

    await vi.waitFor(async () => {
      expect(await otherProcess.acquire()).toBe(true)
    })
    await otherProcess.release()
  })

  test("frees the lock when a fallback release turns out to be installed already", async () => {
    const autoUpdater = createFakeAutoUpdater()
    const clock = createClock()
    const fetch = createGitHub({
      files: {
        ...releaseFiles("v1.2.0", {
          stated: packageBytes("something else"),
        }),
        ...releaseFiles("v1.1.0"),
      },
      releases: [release("v1.2.0"), release("v1.1.0")],
    })

    const updater = start({
      autoUpdater,
      clock,
      fetch,
      getInstalledVersions: () => ["1.0.0", "1.1.0"],
    })

    await updater.checkNow()

    expect(updater.getState()).toEqual({
      kind: "ready",
      version: "1.1.0",
    })

    const otherProcess = createUpdateLock({
      path: lockPath,
    })

    await vi.waitFor(async () => {
      expect(await otherProcess.acquire()).toBe(true)
    })
    await otherProcess.release()
  })

  test("a stop during the Squirrel hand-off keeps the lock until Squirrel settles", async () => {
    const autoUpdater = createFakeAutoUpdater()
    const clock = createClock()
    const fetch = createGitHub({
      files: releaseFiles("v1.1.0"),
      releases: [release("v1.1.0")],
    })

    // Electron emits `checking-for-update` inside `checkForUpdates`,
    // and an app's listener may stop the updater there.
    const updater = start({ autoUpdater, clock, fetch })

    autoUpdater.checkForUpdates = vi.fn(() => {
      updater.stop()
    })

    await updater.checkNow()

    expect(updater.getState()).toEqual({ kind: "stopped" })

    const otherProcess = createUpdateLock({
      path: lockPath,
    })

    expect(await otherProcess.acquire()).toBe(false)

    autoUpdater.emit("update-downloaded")

    await vi.waitFor(async () => {
      expect(await otherProcess.acquire()).toBe(true)
    })
    await otherProcess.release()
    expect(autoUpdater.listenerCount()).toBe(0)
  })

  test("a stop during a Squirrel hand-off that throws frees the lock", async () => {
    const autoUpdater = createFakeAutoUpdater()
    const clock = createClock()
    const fetch = createGitHub({
      files: releaseFiles("v1.1.0"),
      releases: [release("v1.1.0")],
    })

    const updater = start({ autoUpdater, clock, fetch })

    autoUpdater.checkForUpdates = vi.fn(() => {
      updater.stop()

      throw new Error("bad feed")
    })

    await updater.checkNow()

    expect(updater.getState()).toEqual({ kind: "stopped" })
    expect(autoUpdater.listenerCount()).toBe(0)

    const otherProcess = createUpdateLock({
      path: lockPath,
    })

    await vi.waitFor(async () => {
      expect(await otherProcess.acquire()).toBe(true)
    })
    await otherProcess.release()
  })

  test("a rejected Squirrel hand-off after a stop frees the lock and detaches", async () => {
    const autoUpdater = createFakeAutoUpdater()
    const clock = createClock()
    const fetch = createGitHub({
      files: releaseFiles("v1.1.0"),
      releases: [release("v1.1.0")],
    })

    const updater = start({ autoUpdater, clock, fetch })

    // Electron's Windows `checkForUpdates` is async: a throwing
    // `checking-for-update` listener rejects its promise, and no
    // Squirrel event follows.
    autoUpdater.checkForUpdates = vi.fn(async () => {
      updater.stop()

      throw new Error("a listener threw")
    })

    await updater.checkNow()

    expect(updater.getState()).toEqual({ kind: "stopped" })

    const otherProcess = createUpdateLock({
      path: lockPath,
    })

    await vi.waitFor(async () => {
      expect(await otherProcess.acquire()).toBe(true)
    })
    await otherProcess.release()
    expect(autoUpdater.listenerCount()).toBe(0)
    await vi.waitFor(async () => {
      expect(await listDownloads()).toEqual([])
    })
  })

  test("a rejected Squirrel hand-off returns to idle and frees the lock", async () => {
    const autoUpdater = createFakeAutoUpdater()
    const clock = createClock()
    const fetch = createGitHub({
      files: releaseFiles("v1.1.0"),
      releases: [release("v1.1.0")],
    })

    autoUpdater.checkForUpdates = vi.fn(() =>
      Promise.reject(new Error("a listener threw")),
    )

    const updater = start({ autoUpdater, clock, fetch })

    await updater.checkNow()

    await vi.waitFor(() => {
      expect(updater.getState()).toEqual({ kind: "idle" })
    })

    const otherProcess = createUpdateLock({
      path: lockPath,
    })

    await vi.waitFor(async () => {
      expect(await otherProcess.acquire()).toBe(true)
    })
    await otherProcess.release()
    await vi.waitFor(async () => {
      expect(await listDownloads()).toEqual([])
    })
  })

  test("a Squirrel hand-off that throws frees the lock", async () => {
    const autoUpdater = createFakeAutoUpdater()
    const clock = createClock()
    const fetch = createGitHub({
      files: releaseFiles("v1.1.0"),
      releases: [release("v1.1.0")],
    })

    autoUpdater.setFeedURL = () => {
      throw new Error("bad feed")
    }

    const updater = start({ autoUpdater, clock, fetch })

    await updater.checkNow()

    expect(updater.getState()).toEqual({ kind: "idle" })

    const otherProcess = createUpdateLock({
      path: lockPath,
    })

    await vi.waitFor(async () => {
      expect(await otherProcess.acquire()).toBe(true)
    })
    await otherProcess.release()
  })

  test("frees the lock after a failed download", async () => {
    const autoUpdater = createFakeAutoUpdater()
    const clock = createClock()
    const fetch = createGitHub({
      releases: [release("v1.1.0")],
    })

    const updater = start({ autoUpdater, clock, fetch })

    await updater.checkNow()

    const otherProcess = createUpdateLock({
      path: lockPath,
    })

    await vi.waitFor(async () => {
      expect(await otherProcess.acquire()).toBe(true)
    })
    await otherProcess.release()
    expect(await listDownloads()).toEqual([])
  })

  test.each([
    {
      name: "a development run",
      overrides: {
        app: {
          getVersion: () => "1.0.0",
          isPackaged: false,
        },
      },
    },
    {
      name: "macOS, where Squirrel.Mac needs a signed app",
      overrides: { platform: "darwin" as const },
    },
    {
      name: "Linux, where Electron has no updater",
      overrides: { platform: "linux" as const },
    },
    {
      name: "the Windows .zip, which Squirrel did not install",
      overrides: { getHasSquirrelInstall: () => false },
    },
  ])("does nothing on $name", async ({ overrides }) => {
    const autoUpdater = createFakeAutoUpdater()
    const clock = createClock()
    const fetch = createGitHub({
      files: releaseFiles("v9.0.0"),
      releases: [release("v9.0.0")],
    })

    const updater = start({
      autoUpdater,
      clock,
      fetch,
      ...overrides,
    })

    clock.advance(
      DEFAULT_FIRST_CHECK_DELAY_MS +
        DEFAULT_CHECK_INTERVAL_MS,
    )
    await updater.checkNow()

    expect(fetch).not.toHaveBeenCalled()
    expect(autoUpdater.feedUrls).toEqual([])
    expect(autoUpdater.listenerCount()).toBe(0)
    expect(updater.getState().kind).toBe("off")
  })

  test("refuses a repository name that would change the URL", () => {
    expect(() =>
      start({
        autoUpdater: createFakeAutoUpdater(),
        clock: createClock(),
        repo: "app/../../evil",
      }),
    ).toThrow(/not a GitHub repository name/)
  })

  describe("from a release feed", () => {
    test("asks for its list once, sends no credential, and downloads from its folder", async () => {
      const autoUpdater = createFakeAutoUpdater()
      const clock = createClock()
      // Far more than one GitHub page, none of them with the prefix.
      const serverReleases = Array.from(
        { length: 40 },
        (_, index) => release(`server-v${40 - index}.0.0`),
      )
      const fetch = createReleaseFeed({
        files: releaseFiles("desktop/v1.1.0"),
        listBody: [
          ...serverReleases,
          release("desktop/v1.1.0"),
        ],
      })

      const updater = startFromFeed({
        autoUpdater,
        clock,
        fetch,
        tagPrefix: "desktop/v",
      })

      await updater.checkNow()

      expect(
        fetch.mock.calls.map(([url]) => String(url)),
      ).toEqual([
        FEED.listUrl,
        `${FEED_DOWNLOAD_PREFIX}desktop%2Fv1.1.0/RELEASES`,
        `${FEED_DOWNLOAD_PREFIX}desktop%2Fv1.1.0/app-1.1.0-full.nupkg`,
      ])

      const [listCall, ...downloadCalls] = fetch.mock.calls

      expect(listCall?.[1]?.headers).toEqual({
        accept: "application/json",
      })
      expect(listCall?.[1]?.credentials).toBeUndefined()
      downloadCalls.forEach(([, init]) => {
        expect(init?.headers).toBeUndefined()
        expect(init?.credentials).toBeUndefined()
      })
      expect(updater.getState()).toEqual({
        kind: "installing",
        version: "1.1.0",
      })
      expect(
        autoUpdater.feedUrls[0]?.startsWith(
          downloadParentDirectory,
        ),
      ).toBe(true)
    })

    test("a refused list, or one that is not a list, leaves it idle", async () => {
      const messages: string[] = []
      const fetch = vi
        .fn<typeof globalThis.fetch>()
        .mockResolvedValueOnce(
          new Response("busy", { status: 503 }),
        )
        .mockResolvedValueOnce(
          Response.json({ releases: [] }),
        )

      const updater = startFromFeed({
        autoUpdater: createFakeAutoUpdater(),
        clock: createClock(),
        fetch,
        log: (message) => {
          messages.push(message)
        },
      })

      await updater.checkNow()
      await updater.checkNow()

      expect(updater.getState()).toEqual({ kind: "idle" })
      expect(messages).toEqual([
        "The release feed answered 503 for the release list; trying again later.",
        "The release feed's list was not a list; trying again later.",
      ])
    })

    test("refuses a redirect, which could leave https:", async () => {
      const messages: string[] = []
      const redirect = () =>
        new Response(null, {
          headers: {
            location: "http://updates.example.com/",
          },
          status: 302,
        })
      const serve = createReleaseFeed({
        listBody: [release("v1.1.0")],
      })
      const fetch = vi
        .fn<typeof globalThis.fetch>()
        .mockImplementationOnce(async () => redirect())
        .mockImplementationOnce(serve)
        .mockImplementationOnce(async () => redirect())

      const updater = startFromFeed({
        autoUpdater: createFakeAutoUpdater(),
        clock: createClock(),
        fetch,
        log: (message) => {
          messages.push(message)
        },
      })

      await updater.checkNow()
      await updater.checkNow()

      expect(
        fetch.mock.calls.map(([, init]) => init?.redirect),
      ).toEqual(["manual", "manual", "manual"])
      expect(updater.getState()).toEqual({ kind: "idle" })
      expect(messages).toContain(
        "The release feed answered 302 for the release list; trying again later.",
      )
      expect(messages).toContain(
        "Could not download 1.1.0: The server answered 302 for RELEASES.",
      )
    })

    test.each([
      "https://updates.example.com/download",
      "https://updates.example.com",
    ])(
      "adds the tag and file to %s, with no trailing slash",
      async (downloadBaseUrl) => {
        const fetch = vi.fn<typeof globalThis.fetch>(
          async (input) =>
            String(input) === FEED.listUrl
              ? Response.json([release("v1.1.0")])
              : new Response("Not Found", { status: 404 }),
        )

        await startFromFeed({
          autoUpdater: createFakeAutoUpdater(),
          clock: createClock(),
          fetch,
          releaseFeed: { ...FEED, downloadBaseUrl },
        }).checkNow()

        expect(String(fetch.mock.calls[1]?.[0])).toBe(
          `${downloadBaseUrl}/v1.1.0/RELEASES`,
        )
      },
    )

    test("names the update lock and the download folder after appName", async () => {
      const appName = `feed-test-${randomUUID()}`
      const defaultDownloads = join(
        tmpdir(),
        `${appName}-self-update`,
      )
      const autoUpdater = createFakeAutoUpdater()

      vi.mocked(getUpdateLockPipePath).mockReturnValueOnce(
        lockPath,
      )

      try {
        await startFromFeed({
          appName,
          autoUpdater,
          clock: createClock(),
          downloadParentDirectory: undefined,
          fetch: createReleaseFeed({
            files: releaseFiles("v1.1.0"),
            listBody: [release("v1.1.0")],
          }),
          updateLockPath: undefined,
        }).checkNow()

        expect(getUpdateLockPipePath).toHaveBeenCalledWith(
          expect.objectContaining({ appName }),
        )
        expect(
          autoUpdater.feedUrls[0]?.startsWith(
            `${defaultDownloads}${sep}`,
          ),
        ).toBe(true)
      } finally {
        await rm(defaultDownloads, {
          force: true,
          recursive: true,
        })
      }
    })

    test.each([
      {
        name: "a plain http: list",
        releaseFeed: {
          ...FEED,
          listUrl: "http://updates.example.com/releases",
        },
      },
      {
        name: "a download folder with a password",
        releaseFeed: {
          ...FEED,
          downloadBaseUrl:
            "https://reader:hunter2@updates.example.com/download",
        },
      },
      {
        name: "a list with a #fragment",
        releaseFeed: {
          ...FEED,
          listUrl: `${FEED.listUrl}#latest`,
        },
      },
      {
        name: "a download folder with a ?query",
        releaseFeed: {
          ...FEED,
          downloadBaseUrl: `${FEED_DOWNLOAD_PREFIX}?token=1`,
        },
      },
      {
        name: "a list with a bare #",
        releaseFeed: {
          ...FEED,
          listUrl: `${FEED.listUrl}#`,
        },
      },
      {
        name: "a download folder with a bare ?",
        releaseFeed: {
          ...FEED,
          downloadBaseUrl: `${FEED_DOWNLOAD_PREFIX}?`,
        },
      },
      {
        name: "a download folder with a bare #",
        releaseFeed: {
          ...FEED,
          downloadBaseUrl: `${FEED_DOWNLOAD_PREFIX}#`,
        },
      },
      {
        name: "an address that does not parse",
        releaseFeed: { ...FEED, listUrl: "releases.json" },
      },
    ])("refuses $name", ({ releaseFeed }) => {
      const startBadFeed = () =>
        startFromFeed({
          autoUpdater: createFakeAutoUpdater(),
          clock: createClock(),
          releaseFeed,
        })

      expect(startBadFeed).toThrow(/releaseFeed\./)
      // The address may hold a password, so the error leaves it out.
      expect(startBadFeed).not.toThrow(/hunter2/)
    })

    test("refuses an app name that would change the lock or folder name", () => {
      expect(() =>
        startFromFeed({
          appName: "app/../../evil",
          autoUpdater: createFakeAutoUpdater(),
          clock: createClock(),
        }),
      ).toThrow(/not an app name/)
    })

    test("refuses a GitHub repository and a release feed together", () => {
      expect(() =>
        startSelfUpdate({
          ...getCommonOptions({
            autoUpdater: createFakeAutoUpdater(),
            clock: createClock(),
          }),
          appName: REPO,
          owner: OWNER,
          releaseFeed: FEED,
          repo: REPO,
        } as unknown as SelfUpdateOptions),
      ).toThrow(/not both/)
    })

    test.each([
      {
        error: /not a GitHub repository name/,
        name: "no source at all",
        source: {},
      },
      {
        error: /appName goes with a releaseFeed/,
        name: "an appName with no releaseFeed",
        source: { appName: REPO },
      },
      {
        error: /appName goes with a releaseFeed/,
        name: "an appName with a GitHub repository",
        source: { appName: REPO, owner: OWNER, repo: REPO },
      },
    ])("refuses $name", ({ error, source }) => {
      expect(() =>
        startSelfUpdate({
          ...getCommonOptions({
            autoUpdater: createFakeAutoUpdater(),
            clock: createClock(),
          }),
          ...source,
        } as unknown as SelfUpdateOptions),
      ).toThrow(error)
    })
  })
})

describe("readInstalledVersions", () => {
  const writeInstall = async ({
    appFolders,
    releasesText,
  }: {
    appFolders: Record<string, boolean>
    releasesText: string
  }) => {
    const installDirectory = await mkdtemp(
      join(tmpdir(), "squirrel-install-"),
    )

    await mkdir(join(installDirectory, "packages"))
    await writeFile(
      join(installDirectory, "packages", "RELEASES"),
      releasesText,
    )
    await Promise.all(
      Object.entries(appFolders).map(
        async ([version, hasExecutable]) => {
          const folder = join(
            installDirectory,
            `app-${version}`,
          )

          await mkdir(folder)

          if (hasExecutable) {
            await writeFile(join(folder, "App.exe"), "")
          }
        },
      ),
    )

    return installDirectory
  }

  const SHA1 = "ED2D87225DAF74FD4E7DD53AADEFB6F082383189"

  test("counts a version only when RELEASES lists it and its folder holds the executable", async () => {
    const installDirectory = await writeInstall({
      appFolders: {
        "1.0.0": true,
        "2.0.0": true,
        "3.0.0": false,
      },
      releasesText: [
        `\uFEFF${SHA1} app-1.0.0-full.nupkg 10`,
        `${SHA1} app-3.0.0-full.nupkg 10`,
      ].join("\r\n"),
    })

    // 2.0.0 has a folder but no RELEASES line: an install cut off
    // part way. 3.0.0 is listed but its folder has no executable.
    expect(
      readInstalledVersions({
        executableName: "App.exe",
        installDirectory,
      }),
    ).toEqual(["1.0.0"])

    await rm(installDirectory, {
      force: true,
      recursive: true,
    })
  })

  test("with a package id, ignores another app's package", async () => {
    const installDirectory = await writeInstall({
      appFolders: { "1.0.0": true },
      releasesText: `${SHA1} other-1.0.0-full.nupkg 10`,
    })

    expect(
      readInstalledVersions({
        executableName: "App.exe",
        installDirectory,
        packageId: "app",
      }),
    ).toEqual([])

    await rm(installDirectory, {
      force: true,
      recursive: true,
    })
  })

  test("is empty when Squirrel's RELEASES is missing", () => {
    expect(
      readInstalledVersions({
        executableName: "App.exe",
        installDirectory: join(tmpdir(), "no-such-install"),
      }),
    ).toEqual([])
  })
})
