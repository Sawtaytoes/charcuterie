/**
 * A DESKTOP APP THAT UPDATES ITSELF FROM ITS OWN GITHUB RELEASES.
 *
 * The Electron main process calls `startSelfUpdate` once, after
 * `app.whenReady()`. On a Windows install made by the Squirrel
 * `Setup.exe`, it then:
 *
 * 1. waits a minute after start, so the check never slows the
 *    first window (ten minutes on Squirrel's first run, when its
 *    `Update.exe` is still finishing the install);
 * 2. asks the GitHub API for the repository's releases, and picks
 *    the newest stable one whose tag has the app's prefix and which
 *    carries Squirrel's `RELEASES` index (`findNewerRelease.ts`);
 * 3. when that release is newer than the running app, points
 *    Electron's built-in `autoUpdater` (Squirrel.Windows) at that
 *    one release's download folder, and Squirrel downloads and
 *    installs it beside the running version;
 * 4. leaves the new version for the next start — or, when the app
 *    passes `getIsReadyToRestart`, restarts into it the first time
 *    that answers true;
 * 5. checks again every four hours until an update is ready.
 *
 * ## What it sends, and to whom
 *
 * Nothing but the requests that fetch the release, and only to
 * GitHub, which already serves the download:
 *
 * - one `GET https://api.github.com/repos/<owner>/<repo>/releases`
 *   per check, with no token, cookie, or identifier;
 * - when a newer release exists, Squirrel's own requests for that
 *   release's `RELEASES` file and `.nupkg`. Squirrel adds the app's
 *   package id, its current version, and the processor
 *   architecture to the `RELEASES` request as a query string. It
 *   needs those to choose a package; GitHub ignores them.
 *
 * No update service sits between the app and GitHub, so no third
 * party learns which computers run the app. The anonymous API
 * allows 60 requests an hour from one address; a check every four
 * hours is a few requests a day per app, per computer.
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
import { dirname, join } from "node:path"

import {
  findNewerRelease,
  type GitHubRelease,
  parseGitHubReleases,
} from "./findNewerRelease.ts"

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
    listener: (...details: unknown[]) => void,
  ): unknown
  on(
    event: "update-not-available",
    listener: (...details: unknown[]) => void,
  ): unknown
  quitAndInstall(): void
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
      readonly kind: "downloading"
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
   */
  readonly checkNow: () => Promise<SelfUpdateState>
  readonly getState: () => SelfUpdateState
  /** Cancel every timer. A download already running is not cancelled. */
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

const REQUEST_TIMEOUT_MS = 30_000

/** Squirrel.Windows' index of a release's packages. */
const SQUIRREL_INDEX_NAME = "RELEASES"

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
  fetch = globalThis.fetch,
  firstCheckDelayMs,
  getHasSquirrelInstall = getHasSquirrelInstallBesideExecutable,
  getIsReadyToRestart,
  log = (message) => {
    console.info(`[self-update] ${message}`)
  },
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

  let state: SelfUpdateState = { kind: "idle" }
  let pendingTimer: unknown = null
  let runningCheck: Promise<SelfUpdateState> | null = null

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

  const fetchReleases = async (): Promise<
    readonly GitHubRelease[] | null
  > => {
    const response = await fetch(
      `https://api.github.com/repos/${owner}/${repo}/releases?per_page=30`,
      {
        headers: {
          accept: "application/vnd.github+json",
          "x-github-api-version": "2022-11-28",
        },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      },
    )

    if (!response.ok) {
      log(
        `GitHub answered ${response.status} for the release list; trying again later.`,
      )

      return null
    }

    const releases = parseGitHubReleases(
      await response.json(),
    )

    if (releases === null) {
      log(
        "GitHub's release list was not a list; trying again later.",
      )
    }

    return releases
  }

  const runCheck = async (): Promise<SelfUpdateState> => {
    state = { kind: "checking" }

    try {
      const releases = await fetchReleases()

      if (getIsStopped()) {
        return state
      }

      if (releases === null) {
        state = { kind: "idle" }

        return state
      }

      const newer = findNewerRelease({
        currentVersion: app.getVersion(),
        releases,
        requiredAssetNames: [SQUIRREL_INDEX_NAME],
        tagPrefix,
      })

      if (newer === null) {
        state = { kind: "idle" }

        return state
      }

      log(
        `Version ${newer.version} is out (running ${app.getVersion()}); downloading it.`,
      )

      state = {
        kind: "downloading",
        version: newer.version,
      }

      autoUpdater.setFeedURL({
        url: `https://github.com/${owner}/${repo}/releases/download/${encodeURIComponent(newer.tag)}`,
      })
      autoUpdater.checkForUpdates()

      return state
    } catch (error) {
      log(
        `The update check failed: ${describeError(error)}`,
      )

      if (!getIsStopped()) {
        state = { kind: "idle" }
      }

      return state
    }
  }

  const checkNow = (): Promise<SelfUpdateState> => {
    if (
      state.kind === "downloading" ||
      state.kind === "ready" ||
      state.kind === "stopped"
    ) {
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

  const waitForRestart = () => {
    if (
      getIsStopped() ||
      getIsReadyToRestart === undefined
    ) {
      return
    }

    if (getIsReadyToRestart()) {
      log("Restarting into the new version.")
      autoUpdater.quitAndInstall()

      return
    }

    schedule(waitForRestart, restartPollIntervalMs)
  }

  /** Squirrel gave up on this release; the next check tries again. */
  const returnToIdle = () => {
    if (state.kind === "downloading") {
      state = { kind: "idle" }
      schedule(checkOnSchedule, checkIntervalMs)
    }
  }

  autoUpdater.on("error", (error) => {
    log(`The updater failed: ${describeError(error)}`)
    returnToIdle()
  })

  autoUpdater.on("update-not-available", () => {
    if (state.kind === "downloading") {
      log(
        `Squirrel found nothing newer to install in ${state.version}.`,
      )
    }

    returnToIdle()
  })

  autoUpdater.on("update-downloaded", () => {
    if (state.kind !== "downloading") {
      return
    }

    state = { kind: "ready", version: state.version }

    log(
      getIsReadyToRestart === undefined
        ? `Version ${state.version} is installed and runs from the next start.`
        : `Version ${state.version} is installed; restarting into it when the app is not in use.`,
    )

    waitForRestart()
  })

  const isFirstRun = argv.includes("--squirrel-firstrun")

  schedule(
    checkOnSchedule,
    firstCheckDelayMs ??
      (isFirstRun
        ? FIRST_RUN_CHECK_DELAY_MS
        : DEFAULT_FIRST_CHECK_DELAY_MS),
  )

  return {
    checkNow,
    getState: () => state,
    stop: () => {
      if (pendingTimer !== null) {
        clearTimer(pendingTimer)
        pendingTimer = null
      }

      state = { kind: "stopped" }
    },
  }
}
