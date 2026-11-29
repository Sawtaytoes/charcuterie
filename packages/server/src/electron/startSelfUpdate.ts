/**
 * A DESKTOP APP THAT UPDATES ITSELF FROM ITS OWN GITHUB RELEASES.
 *
 * The Electron main process calls `startSelfUpdate` once, after
 * `app.whenReady()`. On a Windows install made by the Squirrel
 * `Setup.exe`, it then:
 *
 * 1. waits a minute after start, so the check never slows the
 *    first window (ten minutes on Squirrel's first run, when its
 *    `Update.exe` is still finishing the install — a `checkNow`
 *    inside that time does nothing either);
 * 2. asks the GitHub API for the repository's releases, and picks
 *    the newest stable one whose tag has the app's prefix and which
 *    carries Squirrel's `RELEASES` file and a full package
 *    (`findNewerRelease.ts`);
 * 3. when that release is newer than the running app, downloads
 *    `RELEASES` and the full package into a new temporary folder and
 *    checks the package's size and SHA-1 (`squirrelFeed.ts`);
 * 4. points Electron's built-in `autoUpdater` (Squirrel.Windows) at
 *    that folder, and Squirrel installs the package beside the
 *    running version;
 * 5. leaves the new version for the next start — or, when the app
 *    passes `getIsReadyToRestart`, restarts into it the first time
 *    that answers true;
 * 6. checks again every four hours until an update is ready.
 *
 * A release whose files are wrong (a missing package, a size or
 * hash that does not match) is skipped for the rest of the session,
 * and the next-newest release is tried at once.
 *
 * ## What it sends, and to whom
 *
 * Only the requests that fetch the release, and only to GitHub,
 * which already serves the download. None carries a token, cookie,
 * or identifier:
 *
 * - per check, `GET https://api.github.com/repos/<owner>/<repo>/releases`,
 *   and up to two more pages when the first holds no release with
 *   the app's tag prefix;
 * - when a newer release exists, `GET` of that release's `RELEASES`
 *   file and full package from `github.com`.
 *
 * Squirrel itself makes no request: it reads the local folder. Given
 * a web address instead, it would add the app's package id, its
 * installed version, and the processor architecture to the
 * `RELEASES` request, which GitHub does not need. No update service
 * sits between the app and GitHub. The anonymous API allows 60
 * requests an hour from one address; a check every four hours is a
 * few requests a day per app, per computer.
 *
 * ## Where it does nothing
 *
 * - **A development run** (`app.isPackaged` is false).
 * - **macOS.** Electron's updater there is Squirrel.Mac, which
 *   refuses to install an app that is not signed with an Apple
 *   Developer ID.
 * - **Linux.** Electron has no updater for Linux; a `.deb` or an
 *   `.rpm` is updated by the package manager.
 * - **The Windows `.zip`.** Squirrel can update only what its
 *   `Setup.exe` installed, so a copy run from an unzipped folder
 *   (no `Update.exe` one folder up) is left alone.
 *
 * In each case `getState()` says why, and nothing is fetched.
 */

import { existsSync } from "node:fs"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"

import {
  findNewerRelease,
  type GitHubRelease,
  type NewerRelease,
  parseGitHubReleases,
  type RequiredAsset,
} from "./findNewerRelease.ts"
import { downloadSquirrelFeed } from "./squirrelFeed.ts"

type Listener = (...details: unknown[]) => void

/**
 * The part of Electron's `autoUpdater` this module uses. Written
 * out here so the package needs no Electron dependency; Electron's
 * own `autoUpdater` satisfies it.
 */
export type AutoUpdaterLike = {
  checkForUpdates(): void
  on(
    event: "error",
    listener: (error: Error) => void,
  ): unknown
  on(
    event: "update-downloaded",
    listener: Listener,
  ): unknown
  on(
    event: "update-not-available",
    listener: Listener,
  ): unknown
  quitAndInstall(): void
  removeListener(
    event: "error",
    listener: (error: Error) => void,
  ): unknown
  removeListener(
    event: "update-downloaded",
    listener: Listener,
  ): unknown
  removeListener(
    event: "update-not-available",
    listener: Listener,
  ): unknown
  setFeedURL(options: { url: string }): void
}

/** The part of Electron's `app` this module uses. */
export type AppLike = {
  getVersion(): string
  readonly isPackaged: boolean
}

export type SelfUpdateState =
  | {
      readonly kind: "off"
      /** Why this copy cannot update itself. */
      readonly reason: string
    }
  | { readonly kind: "idle" }
  | { readonly kind: "checking" }
  | {
      /** The release's files are being downloaded. */
      readonly kind: "downloading"
      readonly version: string
    }
  | {
      /** Squirrel is installing the downloaded package. */
      readonly kind: "installing"
      readonly version: string
    }
  | {
      /** Installed; it runs from the next start. */
      readonly kind: "ready"
      readonly version: string
    }
  | { readonly kind: "stopped" }

export type SelfUpdate = {
  /**
   * Check now, outside the schedule. Resolves to the state after
   * the check; a check already running is joined, not repeated.
   * Does nothing during Squirrel's first-run wait.
   */
  readonly checkNow: () => Promise<SelfUpdateState>
  readonly getState: () => SelfUpdateState
  /**
   * Cancel every timer and any download. An install Squirrel has
   * already started finishes; it then runs from the next start.
   */
  readonly stop: () => void
}

export type SelfUpdateOptions = {
  /** Electron's `app`. */
  app: AppLike
  /** Electron's `autoUpdater`. */
  autoUpdater: AutoUpdaterLike
  /** Injected for tests. */
  argv?: readonly string[]
  /** How long between checks. Four hours by default. */
  checkIntervalMs?: number
  /** Injected for tests. */
  clearTimer?: (timer: unknown) => void
  /**
   * Where each download gets its own new folder. The system's
   * temporary folder by default.
   */
  downloadParentDirectory?: string
  /** Injected for tests. */
  fetch?: typeof globalThis.fetch
  /**
   * How long after start the first check waits. A minute by
   * default, and ten minutes on Squirrel's first run.
   */
  firstCheckDelayMs?: number
  /**
   * True when this copy was installed by Squirrel's `Setup.exe`.
   * By default, true when `Update.exe` sits one folder above the
   * running executable, which is where Squirrel puts it.
   */
  getHasSquirrelInstall?: () => boolean
  /**
   * Restart into a downloaded update the first time this answers
   * true, asked once a minute. Leave it out to apply the update at
   * the next start instead — the right choice for an app a person
   * opens and closes. An app that runs for days, such as a tray
   * app, passes a test for "nobody is using it now".
   */
  getIsReadyToRestart?: () => boolean
  /** Where progress and failures are written. `console.info` by default. */
  log?: (message: string) => void
  /** Injected for tests. */
  now?: () => number
  /** The GitHub account or organization that owns the repository. */
  owner: string
  /** Injected for tests. */
  platform?: NodeJS.Platform
  /** The GitHub repository that publishes the releases. */
  repo: string
  /** How often `getIsReadyToRestart` is asked. A minute by default. */
  restartPollIntervalMs?: number
  /** Injected for tests. */
  setTimer?: (run: () => void, delayMs: number) => unknown
  /**
   * The part of a release tag before the version: `"v"` for
   * `v2.16.0`, `"desktop-v"` for `desktop-v0.5.0`. Releases with any
   * other prefix are ignored.
   */
  tagPrefix: string
}

const ONE_MINUTE_MS = 60_000

export const DEFAULT_CHECK_INTERVAL_MS =
  4 * 60 * ONE_MINUTE_MS

export const DEFAULT_FIRST_CHECK_DELAY_MS = ONE_MINUTE_MS

/** Squirrel's `Update.exe` is still finishing the install on first run. */
export const FIRST_RUN_CHECK_DELAY_MS = 10 * ONE_MINUTE_MS

/** How long to wait before trying a restart again after one failed. */
export const RESTART_RETRY_DELAY_MS = 10 * ONE_MINUTE_MS

/** Releases per page of the API's list, its maximum being 100. */
const RELEASES_PER_PAGE = 30

/** At most this many pages per check. */
export const MAX_RELEASE_PAGES = 3

const LIST_TIMEOUT_MS = 30_000

/** What a Windows release must carry for Squirrel. */
const SQUIRREL_ASSETS: readonly RequiredAsset[] = [
  "RELEASES",
  /-full\.nupkg$/,
]

const gitHubNamePattern = /^[A-Za-z0-9_.-]+$/

const getHasSquirrelInstallBesideExecutable = (): boolean =>
  existsSync(
    join(dirname(process.execPath), "..", "Update.exe"),
  )

const describeError = (error: unknown): string =>
  error instanceof Error ? error.message : String(error)

/** Why a platform cannot update itself, or null when it can. */
const getUnsupportedReason = ({
  app,
  getHasSquirrelInstall,
  platform,
}: {
  app: AppLike
  getHasSquirrelInstall: () => boolean
  platform: NodeJS.Platform
}): string | null => {
  if (!app.isPackaged) {
    return "This is a development run, not an installed app."
  }

  if (platform === "darwin") {
    return "macOS installs an update only into an app signed with an Apple Developer ID, and this app is not signed."
  }

  if (platform !== "win32") {
    return "Electron has no updater on this platform; install the new package from the release page."
  }

  if (!getHasSquirrelInstall()) {
    return "This copy runs from an unzipped folder. Only a copy installed by Setup.exe can update itself."
  }

  return null
}

export const startSelfUpdate = ({
  app,
  argv = process.argv,
  autoUpdater,
  checkIntervalMs = DEFAULT_CHECK_INTERVAL_MS,
  clearTimer = (timer) => {
    clearTimeout(timer as ReturnType<typeof setTimeout>)
  },
  downloadParentDirectory = tmpdir(),
  fetch = globalThis.fetch,
  firstCheckDelayMs,
  getHasSquirrelInstall = getHasSquirrelInstallBesideExecutable,
  getIsReadyToRestart,
  log = (message) => {
    console.info(`[self-update] ${message}`)
  },
  now = () => Date.now(),
  owner,
  platform = process.platform,
  repo,
  restartPollIntervalMs = ONE_MINUTE_MS,
  setTimer = (run, delayMs) => setTimeout(run, delayMs),
  tagPrefix,
}: SelfUpdateOptions): SelfUpdate => {
  if (
    !gitHubNamePattern.test(owner) ||
    !gitHubNamePattern.test(repo)
  ) {
    throw new Error(
      `"${owner}/${repo}" is not a GitHub repository name.`,
    )
  }

  const unsupportedReason = getUnsupportedReason({
    app,
    getHasSquirrelInstall,
    platform,
  })

  if (unsupportedReason !== null) {
    log(`Off: ${unsupportedReason}`)

    const offState: SelfUpdateState = {
      kind: "off",
      reason: unsupportedReason,
    }

    return {
      checkNow: async () => offState,
      getState: () => offState,
      stop: () => undefined,
    }
  }

  const isFirstRun = argv.includes("--squirrel-firstrun")
  const firstDelayMs =
    firstCheckDelayMs ??
    (isFirstRun
      ? FIRST_RUN_CHECK_DELAY_MS
      : DEFAULT_FIRST_CHECK_DELAY_MS)
  /** No check of any kind before this, on Squirrel's first run. */
  const earliestCheckAtMs = isFirstRun
    ? now() + firstDelayMs
    : Number.NEGATIVE_INFINITY

  /** Releases whose files were wrong; never offered again this session. */
  const brokenTags = new Set<string>()
  const stopController = new AbortController()

  let state: SelfUpdateState = { kind: "idle" }
  let pendingTimer: unknown = null
  let runningCheck: Promise<SelfUpdateState> | null = null
  /** The folder Squirrel is installing from, removed when it is done. */
  let feedDirectory: string | null = null

  const getIsStopped = (): boolean =>
    state.kind === "stopped"

  const schedule = (run: () => void, delayMs: number) => {
    if (getIsStopped()) {
      return
    }

    if (pendingTimer !== null) {
      clearTimer(pendingTimer)
    }

    pendingTimer = setTimer(() => {
      pendingTimer = null
      run()
    }, delayMs)
  }

  const removeDirectory = async (
    directory: string | null,
  ): Promise<void> => {
    if (directory === null) {
      return
    }

    try {
      await rm(directory, { force: true, recursive: true })
    } catch (error) {
      log(
        `Could not remove ${directory}: ${describeError(error)}`,
      )
    }
  }

  const removeFeedDirectory = () => {
    void removeDirectory(feedDirectory)
    feedDirectory = null
  }

  /**
   * The release list, newest first. Follows the next page only while
   * no release so far has the app's tag prefix, so a repository that
   * publishes other releases cannot push the app's own off page one.
   */
  const fetchReleases = async (): Promise<
    readonly GitHubRelease[] | null
  > => {
    const releases: GitHubRelease[] = []

    for (
      let page = 1;
      page <= MAX_RELEASE_PAGES;
      page += 1
    ) {
      const response = await fetch(
        `https://api.github.com/repos/${owner}/${repo}/releases?per_page=${RELEASES_PER_PAGE}&page=${page}`,
        {
          headers: {
            accept: "application/vnd.github+json",
            "x-github-api-version": "2022-11-28",
          },
          signal: AbortSignal.any([
            stopController.signal,
            AbortSignal.timeout(LIST_TIMEOUT_MS),
          ]),
        },
      )

      if (!response.ok) {
        log(
          `GitHub answered ${response.status} for the release list; trying again later.`,
        )

        return null
      }

      const pageReleases = parseGitHubReleases(
        await response.json(),
      )

      if (pageReleases === null) {
        log(
          "GitHub's release list was not a list; trying again later.",
        )

        return null
      }

      releases.push(...pageReleases)

      if (
        pageReleases.length < RELEASES_PER_PAGE ||
        releases.some((release) =>
          release.tag.startsWith(tagPrefix),
        )
      ) {
        break
      }
    }

    return releases
  }

  /** Download one release into a new folder, then hand it to Squirrel. */
  const download = async (
    newer: NewerRelease,
  ): Promise<"broken" | "failed" | "installing"> => {
    state = { kind: "downloading", version: newer.version }

    log(
      `Version ${newer.version} is out (running ${app.getVersion()}); downloading it.`,
    )

    const directory = await mkdtemp(
      join(downloadParentDirectory, `${repo}-self-update-`),
    )

    const result = await downloadSquirrelFeed({
      baseUrl: `https://github.com/${owner}/${repo}/releases/download/${encodeURIComponent(newer.tag)}`,
      directory,
      fetch,
      signal: stopController.signal,
      version: newer.version,
    })

    if (getIsStopped() || result.kind !== "ready") {
      await removeDirectory(directory)

      if (result.kind !== "ready") {
        log(
          `Could not download ${newer.version}: ${result.reason}`,
        )
      }

      return result.kind === "broken" ? "broken" : "failed"
    }

    state = { kind: "installing", version: newer.version }
    feedDirectory = directory

    autoUpdater.setFeedURL({ url: directory })
    autoUpdater.checkForUpdates()

    return "installing"
  }

  const runCheck = async (): Promise<SelfUpdateState> => {
    state = { kind: "checking" }

    try {
      const releases = await fetchReleases()

      while (!getIsStopped() && releases !== null) {
        const newer = findNewerRelease({
          currentVersion: app.getVersion(),
          releases,
          requiredAssets: SQUIRREL_ASSETS,
          skippedTags: brokenTags,
          tagPrefix,
        })

        if (newer === null) {
          break
        }

        const outcome = await download(newer)

        if (outcome !== "broken") {
          if (outcome === "failed" && !getIsStopped()) {
            state = { kind: "idle" }
          }

          return state
        }

        // The release is wrong; try the next-newest one now.
        brokenTags.add(newer.tag)
      }
    } catch (error) {
      log(
        `The update check failed: ${describeError(error)}`,
      )
    }

    if (!getIsStopped()) {
      state = { kind: "idle" }
    }

    return state
  }

  const checkNow = (): Promise<SelfUpdateState> => {
    if (
      state.kind !== "idle" &&
      state.kind !== "checking"
    ) {
      return Promise.resolve(state)
    }

    if (now() < earliestCheckAtMs) {
      return Promise.resolve(state)
    }

    if (runningCheck === null) {
      runningCheck = runCheck().finally(() => {
        runningCheck = null
      })
    }

    return runningCheck
  }

  const checkOnSchedule = () => {
    void checkNow().then(() => {
      if (state.kind === "idle") {
        schedule(checkOnSchedule, checkIntervalMs)
      }
    })
  }

  const getIsReadyNow = (): boolean => {
    try {
      return getIsReadyToRestart?.() === true
    } catch (error) {
      log(
        `Could not tell whether the app may restart: ${describeError(error)}`,
      )

      return false
    }
  }

  const waitForRestart = () => {
    if (
      state.kind !== "ready" ||
      getIsReadyToRestart === undefined
    ) {
      return
    }

    if (!getIsReadyNow()) {
      schedule(waitForRestart, restartPollIntervalMs)

      return
    }

    log("Restarting into the new version.")

    try {
      autoUpdater.quitAndInstall()
    } catch (error) {
      log(`The restart failed: ${describeError(error)}`)
    }

    // A restart that works ends this process, and this timer with it.
    schedule(waitForRestart, RESTART_RETRY_DELAY_MS)
  }

  /** Squirrel gave up on this release; the next check tries again. */
  const returnToIdle = () => {
    if (state.kind === "installing") {
      removeFeedDirectory()
      state = { kind: "idle" }
      schedule(checkOnSchedule, checkIntervalMs)
    }
  }

  const detachListeners = () => {
    autoUpdater.removeListener("error", onError)
    autoUpdater.removeListener(
      "update-not-available",
      onUpdateNotAvailable,
    )
    autoUpdater.removeListener(
      "update-downloaded",
      onUpdateDownloaded,
    )
  }

  /** After `stop`, the listeners stay only until Squirrel finishes. */
  const settleAfterStop = (): boolean => {
    if (!getIsStopped()) {
      return false
    }

    removeFeedDirectory()
    detachListeners()

    return true
  }

  function onError(error: Error) {
    log(`The updater failed: ${describeError(error)}`)

    if (settleAfterStop()) {
      return
    }

    if (state.kind === "ready") {
      // `quitAndInstall` failed; try the restart again later.
      schedule(waitForRestart, RESTART_RETRY_DELAY_MS)

      return
    }

    returnToIdle()
  }

  function onUpdateNotAvailable() {
    if (settleAfterStop()) {
      return
    }

    if (state.kind === "installing") {
      log(
        `Squirrel found nothing newer to install in ${state.version}.`,
      )
    }

    returnToIdle()
  }

  function onUpdateDownloaded() {
    if (settleAfterStop() || state.kind !== "installing") {
      return
    }

    removeFeedDirectory()
    state = { kind: "ready", version: state.version }

    log(
      getIsReadyToRestart === undefined
        ? `Version ${state.version} is installed and runs from the next start.`
        : `Version ${state.version} is installed; restarting into it when the app is not in use.`,
    )

    waitForRestart()
  }

  autoUpdater.on("error", onError)
  autoUpdater.on(
    "update-not-available",
    onUpdateNotAvailable,
  )
  autoUpdater.on("update-downloaded", onUpdateDownloaded)

  schedule(checkOnSchedule, firstDelayMs)

  return {
    checkNow,
    getState: () => state,
    stop: () => {
      if (getIsStopped()) {
        return
      }

      const isSquirrelBusy = state.kind === "installing"

      if (pendingTimer !== null) {
        clearTimer(pendingTimer)
        pendingTimer = null
      }

      state = { kind: "stopped" }
      stopController.abort()

      if (!isSquirrelBusy) {
        removeFeedDirectory()
        detachListeners()
      }
    },
  }
}
