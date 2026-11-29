import { EventEmitter } from "node:events"

import {
  afterEach,
  beforeEach,
  describe,
  expect,
  test,
  vi,
} from "vitest"

import {
  type AutoUpdaterLike,
  DEFAULT_CHECK_INTERVAL_MS,
  DEFAULT_FIRST_CHECK_DELAY_MS,
  FIRST_RUN_CHECK_DELAY_MS,
  type SelfUpdateOptions,
  startSelfUpdate,
} from "./startSelfUpdate.ts"

type FakeAutoUpdater = AutoUpdaterLike & {
  readonly checkForUpdates: ReturnType<typeof vi.fn>
  readonly emit: (
    event: string,
    ...details: unknown[]
  ) => void
  readonly feedUrls: string[]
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
    on: (
      event: string,
      listener: (...details: unknown[]) => void,
    ) => emitter.on(event, listener),
    quitAndInstall: vi.fn(),
    setFeedURL: ({ url }) => {
      feedUrls.push(url)
    },
  } as FakeAutoUpdater
}

/** One entry of GitHub's release list, as the API sends it. */
const release = (tag: string) => ({
  assets: [
    { name: "RELEASES" },
    { name: "app-full.nupkg" },
  ],
  draft: false,
  prerelease: false,
  tag_name: tag,
})

const answerWith = (body: unknown, status = 200) =>
  vi.fn<typeof globalThis.fetch>(
    async () =>
      new Response(JSON.stringify(body), {
        headers: { "content-type": "application/json" },
        status,
      }),
  )

const start = (
  overrides: Partial<SelfUpdateOptions> & {
    autoUpdater: FakeAutoUpdater
  },
) =>
  startSelfUpdate({
    app: { getVersion: () => "1.0.0", isPackaged: true },
    argv: [],
    getHasSquirrelInstall: () => true,
    log: () => undefined,
    owner: "example",
    platform: "win32",
    repo: "desktop-app",
    tagPrefix: "v",
    ...overrides,
  })

/** Let every already-resolved promise settle. */
const flush = async (): Promise<void> => {
  await vi.advanceTimersByTimeAsync(0)
}

describe("startSelfUpdate", () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  test("waits a minute, then points Squirrel at the newer release", async () => {
    const autoUpdater = createFakeAutoUpdater()
    const fetch = answerWith([
      release("v1.1.0"),
      release("v0.9.0"),
    ])

    const updater = start({ autoUpdater, fetch })

    await vi.advanceTimersByTimeAsync(
      DEFAULT_FIRST_CHECK_DELAY_MS - 1,
    )
    expect(fetch).not.toHaveBeenCalled()

    await vi.advanceTimersByTimeAsync(1)

    expect(fetch).toHaveBeenCalledTimes(1)
    expect(fetch.mock.calls[0]?.[0]).toBe(
      "https://api.github.com/repos/example/desktop-app/releases?per_page=30",
    )
    expect(autoUpdater.feedUrls).toEqual([
      "https://github.com/example/desktop-app/releases/download/v1.1.0",
    ])
    expect(
      autoUpdater.checkForUpdates,
    ).toHaveBeenCalledTimes(1)
    expect(updater.getState()).toEqual({
      kind: "downloading",
      version: "1.1.0",
    })
  })

  test("sends no credential, cookie, or identifier with the release request", async () => {
    const autoUpdater = createFakeAutoUpdater()
    const fetch = answerWith([])

    const updater = start({ autoUpdater, fetch })

    await updater.checkNow()

    const init = fetch.mock.calls[0]?.[1]

    expect(init?.headers).toEqual({
      accept: "application/vnd.github+json",
      "x-github-api-version": "2022-11-28",
    })
    expect(init?.credentials).toBeUndefined()
    expect(init?.method).toBeUndefined()
  })

  test("waits ten minutes on Squirrel's first run", async () => {
    const autoUpdater = createFakeAutoUpdater()
    const fetch = answerWith([])

    start({
      argv: ["CastKit.exe", "--squirrel-firstrun"],
      autoUpdater,
      fetch,
    })

    await vi.advanceTimersByTimeAsync(
      FIRST_RUN_CHECK_DELAY_MS - 1,
    )
    expect(fetch).not.toHaveBeenCalled()

    await vi.advanceTimersByTimeAsync(1)
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  test("checks again every interval while nothing is newer", async () => {
    const autoUpdater = createFakeAutoUpdater()
    const fetch = answerWith([release("v1.0.0")])

    start({ autoUpdater, fetch })

    await vi.advanceTimersByTimeAsync(
      DEFAULT_FIRST_CHECK_DELAY_MS +
        2 * DEFAULT_CHECK_INTERVAL_MS,
    )

    expect(fetch).toHaveBeenCalledTimes(3)
    expect(
      autoUpdater.checkForUpdates,
    ).not.toHaveBeenCalled()
  })

  test("a failed request or a refusal leaves it idle and on schedule", async () => {
    const autoUpdater = createFakeAutoUpdater()
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce(
        new Response("rate limited", { status: 403 }),
      )
      .mockResolvedValue(
        new Response(JSON.stringify([release("v2.0.0")])),
      )

    const updater = start({ autoUpdater, fetch })

    await vi.advanceTimersByTimeAsync(
      DEFAULT_FIRST_CHECK_DELAY_MS,
    )
    expect(updater.getState()).toEqual({ kind: "idle" })

    await vi.advanceTimersByTimeAsync(
      DEFAULT_CHECK_INTERVAL_MS,
    )
    expect(updater.getState()).toEqual({ kind: "idle" })

    await vi.advanceTimersByTimeAsync(
      DEFAULT_CHECK_INTERVAL_MS,
    )
    expect(updater.getState()).toEqual({
      kind: "downloading",
      version: "2.0.0",
    })
  })

  test("joins a check already running instead of asking twice", async () => {
    const autoUpdater = createFakeAutoUpdater()
    const fetch = answerWith([])

    const updater = start({ autoUpdater, fetch })

    await Promise.all([
      updater.checkNow(),
      updater.checkNow(),
    ])

    expect(fetch).toHaveBeenCalledTimes(1)
  })

  test("stops checking once Squirrel has the update, and applies it at the next start", async () => {
    const autoUpdater = createFakeAutoUpdater()
    const fetch = answerWith([release("v1.1.0")])

    const updater = start({ autoUpdater, fetch })

    await updater.checkNow()
    autoUpdater.emit("update-downloaded")

    expect(updater.getState()).toEqual({
      kind: "ready",
      version: "1.1.0",
    })

    await vi.advanceTimersByTimeAsync(
      10 * DEFAULT_CHECK_INTERVAL_MS,
    )

    expect(fetch).toHaveBeenCalledTimes(1)
    expect(
      autoUpdater.quitAndInstall,
    ).not.toHaveBeenCalled()
  })

  test("restarts into the update the first time the app says it may", async () => {
    const autoUpdater = createFakeAutoUpdater()
    const fetch = answerWith([release("v1.1.0")])
    const answers = [false, false, true]
    const getIsReadyToRestart = vi.fn(
      () => answers.shift() ?? true,
    )

    const updater = start({
      autoUpdater,
      fetch,
      getIsReadyToRestart,
    })

    await updater.checkNow()
    autoUpdater.emit("update-downloaded")

    expect(
      autoUpdater.quitAndInstall,
    ).not.toHaveBeenCalled()

    await vi.advanceTimersByTimeAsync(60_000)
    expect(
      autoUpdater.quitAndInstall,
    ).not.toHaveBeenCalled()

    await vi.advanceTimersByTimeAsync(60_000)
    expect(
      autoUpdater.quitAndInstall,
    ).toHaveBeenCalledTimes(1)
    expect(getIsReadyToRestart).toHaveBeenCalledTimes(3)
  })

  test("a download that fails is tried again at the next check", async () => {
    const autoUpdater = createFakeAutoUpdater()
    const fetch = answerWith([release("v1.1.0")])

    const updater = start({ autoUpdater, fetch })

    await updater.checkNow()
    autoUpdater.emit("error", new Error("network"))

    expect(updater.getState()).toEqual({ kind: "idle" })

    await vi.advanceTimersByTimeAsync(
      DEFAULT_CHECK_INTERVAL_MS,
    )
    await flush()

    expect(
      autoUpdater.checkForUpdates,
    ).toHaveBeenCalledTimes(2)
  })

  test("stop cancels the schedule", async () => {
    const autoUpdater = createFakeAutoUpdater()
    const fetch = answerWith([release("v1.1.0")])

    const updater = start({ autoUpdater, fetch })

    updater.stop()
    await vi.advanceTimersByTimeAsync(
      DEFAULT_FIRST_CHECK_DELAY_MS +
        DEFAULT_CHECK_INTERVAL_MS,
    )

    expect(fetch).not.toHaveBeenCalled()
    await expect(updater.checkNow()).resolves.toEqual({
      kind: "stopped",
    })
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
    const fetch = answerWith([release("v9.0.0")])

    const updater = start({
      autoUpdater,
      fetch,
      ...overrides,
    })

    await vi.advanceTimersByTimeAsync(
      DEFAULT_FIRST_CHECK_DELAY_MS +
        DEFAULT_CHECK_INTERVAL_MS,
    )
    await updater.checkNow()

    expect(fetch).not.toHaveBeenCalled()
    expect(autoUpdater.feedUrls).toEqual([])
    expect(updater.getState().kind).toBe("off")
  })

  test("refuses a repository name that would change the URL", () => {
    expect(() =>
      start({
        autoUpdater: createFakeAutoUpdater(),
        repo: "app/../../evil",
      }),
    ).toThrow(/not a GitHub repository name/)
  })
})
