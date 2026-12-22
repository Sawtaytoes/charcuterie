/**
 * A DESKTOP APP THAT UPDATES ITSELF FROM ITS OWN RELEASES.
 *
 * The releases are a GitHub repository's, by default, or those an
 * HTTPS release feed lists (`releaseFeed`), for an app whose
 * releases are private.
 *
 * The Electron main process calls `startSelfUpdate` once, after
 * `app.whenReady()`. On a Windows install made by the Squirrel
 * `Setup.exe`, it then:
 *
 * 1. waits a minute after start, so the check never slows the
 *    first window (ten minutes on Squirrel's first run, when its
 *    `Update.exe` is still finishing the install — a `checkNow`
 *    inside that time does nothing either);
 * 2. asks the GitHub API, or the release feed, for the releases, and
 *    picks the newest stable one whose tag has the app's prefix and
 *    which carries Squirrel's `RELEASES` file and a full package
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
 * Only the requests that fetch the release, and only to the server
 * that already serves the download: GitHub, or the release feed's
 * server. None carries a token, cookie, or identifier.
 *
 * From GitHub:
 *
 * - per check, `GET https://api.github.com/repos/<owner>/<repo>/releases`,
 *   and up to two more pages when the first holds no release with
 *   the app's tag prefix;
 * - when a newer release exists, `GET` of that release's `RELEASES`
 *   file and full package from `github.com`.
 *
 * From a release feed:
 *
 * - per check, one `GET` of its `listUrl`, which answers with the
 *   whole list in the same shape as GitHub's (Forgejo and Gitea send
 *   it too); it is not paged;
 * - when a newer release exists, `GET` of
 *   `<downloadBaseUrl>/<tag>/RELEASES` and of the full package beside
 *   it.
 *
 * Both addresses must be `https:` and may not hold a user name or
 * password, so the app carries no credential for its releases.
 *
 * Squirrel itself makes no request: it reads the local folder. Given
 * a web address instead, it would add the app's package id, its
 * installed version, and the processor architecture to the
 * `RELEASES` request, which the server does not need. No update
 * service sits between the app and the server. GitHub's anonymous
 * API allows 60 requests an hour from one address; a check every
 * four hours is a few requests a day per app, per computer.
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

import { existsSync, readFileSync } from "node:fs"
import {
  mkdir,
  mkdtemp,
  readdir,
  rm,
  stat,
} from "node:fs/promises"
import { tmpdir } from "node:os"
import { basename, dirname, join, resolve } from "node:path"

import {
  findNewestRelease,
  type GitHubRelease,
  getIsNewerVersion,
  type NewerRelease,
  parseGitHubReleases,
  type RequiredAsset,
} from "./findNewerRelease.ts"
import { downloadSquirrelFeed } from "./squirrelFeed.ts"
import {
  createUpdateLock,
  getUpdateLockPipePath,
} from "./updateLock.ts"

type Listener = (...details: unknown[]) => void

/**
 * The part of Electron's `autoUpdater` this module uses. Written
 * out here so the package needs no Electron dependency; Electron's
 * own `autoUpdater` satisfies it.
 */
export type AutoUpdaterLike = {
  /**
   * Electron types this as `void`, but on Windows it is async and
   * returns a promise, so the module reads the result as `unknown`.
   */
  checkForUpdates(): unknown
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

/**
 * An HTTPS server that lists an app's releases and serves their
 * files, for an app whose releases are not public on GitHub. The
 * app sends it no credential, so it serves both without one.
 */
export type ReleaseFeed = {
  /**
   * HTTPS address answering with the release list as JSON: an array
   * of `{ tag_name, draft, prerelease, assets: [{ name }] }` — the
   * GitHub, Forgejo, and Gitea release shape, so
   * `parseGitHubReleases` reads it. One request, no pagination.
   */
  listUrl: string
  /**
   * Files of a release are fetched from
   * `${downloadBaseUrl}/${encodeURIComponent(tag)}/<file>`. One
   * trailing `/` is ignored.
   */
  downloadBaseUrl: string
}

/** Where the releases come from: a GitHub repository, or a feed. */
export type SelfUpdateSource =
  | {
      /** The GitHub repository that publishes the releases, by default. */
      releaseFeed?: undefined
      /** Only with `releaseFeed`; a GitHub app is named by `repo`. */
      appName?: undefined
      /** The GitHub account or organization that owns the repository. */
      owner: string
      /**
       * The GitHub repository that publishes the releases. It also
       * names the update lock and the download folder.
       */
      repo: string
    }
  | {
      /** The server that lists the releases and serves their files. */
      releaseFeed: ReleaseFeed
      /**
       * Names the update lock and the download folder, as `repo` does
       * for a GitHub app, such as `castkit`.
       */
      appName: string
      owner?: undefined
      repo?: undefined
    }

export type SelfUpdateOptions = SelfUpdateCommonOptions &
  SelfUpdateSource

/** Every option but the release source. */
export type SelfUpdateCommonOptions = {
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
   * A folder this app owns, where each download gets its own new
   * folder. `<temp>/<repo>-self-update` by default, or
   * `<temp>/<appName>-self-update` for a release feed. Folders in it
   * older than a day are removed at start.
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
   * The versions Squirrel has finished installing; see
   * `readInstalledVersions`, the default.
   */
  getInstalledVersions?: () => readonly string[]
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
  /** Injected for tests. */
  platform?: NodeJS.Platform
  /** How often `getIsReadyToRestart` is asked. A minute by default. */
  restartPollIntervalMs?: number
  /** Injected for tests. */
  setTimer?: (run: () => void, delayMs: number) => unknown
  /**
   * Where the update lock listens. A named pipe for this install by
   * default; see `updateLock.ts`. Injected for tests.
   */
  updateLockPath?: string
  /**
   * Squirrel's package id: the `name` given to Forge's
   * `MakerSquirrel`, such as `castkit`. When given, a release whose
   * package has another id is never installed.
   */
  squirrelPackageId?: string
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

/** A download folder older than this was abandoned by its process. */
export const ABANDONED_DOWNLOAD_AGE_MS =
  24 * 60 * ONE_MINUTE_MS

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

const installedPackagePattern =
  /^[0-9A-Fa-f]{40}\s+([A-Za-z0-9._-]+)-(\d+\.\d+\.\d+)-full\.nupkg\s+\d+$/

/**
 * The versions Squirrel has finished installing. Squirrel creates
 * `app-<version>` BEFORE it extracts the package and records the
 * package in `packages/RELEASES` only AFTER, so a folder alone may be
 * an install that Windows cut off. A version counts only when both
 * hold: `packages/RELEASES` lists its full package (with this app's
 * id, when given), and `app-<version>` holds the executable.
 */
export const readInstalledVersions = ({
  executableName,
  installDirectory,
  packageId,
}: {
  /** The running executable's file name, such as `CastKit.exe`. */
  executableName: string
  /** The folder holding `Update.exe`, `packages`, and `app-*`. */
  installDirectory: string
  packageId?: string
}): readonly string[] => {
  try {
    return readFileSync(
      join(installDirectory, "packages", "RELEASES"),
      "utf8",
    )
      .replace(/^\uFEFF/, "")
      .split(/\r?\n/)
      .flatMap((line) => {
        const [, id, version] =
          installedPackagePattern.exec(line.trim()) ?? []

        return id !== undefined &&
          version !== undefined &&
          (packageId === undefined || id === packageId) &&
          existsSync(
            join(
              installDirectory,
              `app-${version}`,
              executableName,
            ),
          )
          ? [version]
          : []
      })
  } catch {
    return []
  }
}

const getHasSquirrelInstallBesideExecutable = (): boolean =>
  existsSync(
    join(dirname(process.execPath), "..", "Update.exe"),
  )

const describeError = (error: unknown): string =>
  error instanceof Error ? error.message : String(error)

/** Where one app's releases are listed and downloaded from. */
type ReleaseSource = {
  /** Names the update lock and the download folder. */
  readonly appName: string
  /** A release's files are at `<downloadBaseUrl>/<encoded tag>/<file>`. */
  readonly downloadBaseUrl: string
  /** True when the list comes in pages, as GitHub's does. */
  readonly isPaged: boolean
  /**
   * How requests treat a redirect. GitHub sends its files from
   * another host, so its redirects are followed. A release feed
   * answers for itself: a redirect could leave `https:`, and the
   * SHA-1 check trusts a `RELEASES` from the same connection, so
   * `manual` turns one into a refused answer.
   */
  readonly redirect: "follow" | "manual"
  /** The headers of a list request. */
  readonly listHeaders: Readonly<Record<string, string>>
  /** The list's address, before any page parameters. */
  readonly listUrl: string
  /** Names the server in log lines. */
  readonly name: string
  /** Names its list in log lines. */
  readonly listName: string
}

/**
 * A release feed's address, parsed, or an error naming the option.
 * The address itself is left out of the error, because a wrong one
 * may hold a password.
 */
const parseFeedUrl = (
  optionName: string,
  value: string,
): URL => {
  const url = URL.canParse(value) ? new URL(value) : null

  if (
    url === null ||
    url.protocol !== "https:" ||
    url.username !== "" ||
    url.password !== "" ||
    // Not `url.hash`, which is empty for a bare trailing "#".
    url.href.includes("#")
  ) {
    throw new Error(
      `releaseFeed.${optionName} is not an https: address without a user name, password, or #fragment.`,
    )
  }

  return url
}

/** The release source the options name, after checking them. */
const getReleaseSource = ({
  appName,
  owner,
  releaseFeed,
  repo,
}: SelfUpdateSource): ReleaseSource => {
  if (releaseFeed === undefined) {
    if (appName !== undefined) {
      throw new Error(
        "appName goes with a releaseFeed; a GitHub repository is named by owner and repo.",
      )
    }

    // An untyped caller may leave both out, and the pattern would
    // accept the text "undefined".
    if (
      typeof owner !== "string" ||
      typeof repo !== "string" ||
      !gitHubNamePattern.test(owner) ||
      !gitHubNamePattern.test(repo)
    ) {
      throw new Error(
        `"${owner}/${repo}" is not a GitHub repository name.`,
      )
    }

    return {
      appName: repo,
      downloadBaseUrl: `https://github.com/${owner}/${repo}/releases/download`,
      isPaged: true,
      listHeaders: {
        accept: "application/vnd.github+json",
        "x-github-api-version": "2022-11-28",
      },
      listName: "GitHub's release list",
      listUrl: `https://api.github.com/repos/${owner}/${repo}/releases`,
      name: "GitHub",
      redirect: "follow",
    }
  }

  if (owner !== undefined || repo !== undefined) {
    throw new Error(
      "Name either a GitHub owner and repo, or a releaseFeed and appName, not both.",
    )
  }

  if (
    typeof appName !== "string" ||
    !gitHubNamePattern.test(appName)
  ) {
    throw new Error(`"${appName}" is not an app name.`)
  }

  const listUrl = parseFeedUrl(
    "listUrl",
    releaseFeed.listUrl,
  )
  const downloadBaseUrl = parseFeedUrl(
    "downloadBaseUrl",
    releaseFeed.downloadBaseUrl,
  )

  // The tag and file name are added to the path; a query would
  // swallow them. Not `search`, which is empty for a bare "?".
  if (downloadBaseUrl.href.includes("?")) {
    throw new Error(
      "releaseFeed.downloadBaseUrl may not have a ?query.",
    )
  }

  return {
    appName,
    downloadBaseUrl: downloadBaseUrl.href.replace(
      /\/$/,
      "",
    ),
    isPaged: false,
    listHeaders: { accept: "application/json" },
    listName: "The release feed's list",
    listUrl: listUrl.href,
    name: "The release feed",
    redirect: "manual",
  }
}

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
  downloadParentDirectory: chosenDownloadParentDirectory,
  fetch = globalThis.fetch,
  firstCheckDelayMs,
  getHasSquirrelInstall = getHasSquirrelInstallBesideExecutable,
  getInstalledVersions: chosenGetInstalledVersions,
  getIsReadyToRestart,
  log = (message) => {
    console.info(`[self-update] ${message}`)
  },
  now = () => Date.now(),
  platform = process.platform,
  restartPollIntervalMs = ONE_MINUTE_MS,
  setTimer = (run, delayMs) => setTimeout(run, delayMs),
  squirrelPackageId,
  tagPrefix,
  updateLockPath,
  ...sourceOptions
}: SelfUpdateOptions): SelfUpdate => {
  const source = getReleaseSource(sourceOptions)

  if (
    squirrelPackageId !== undefined &&
    !gitHubNamePattern.test(squirrelPackageId)
  ) {
    throw new Error(
      `"${squirrelPackageId}" is not a Squirrel package id.`,
    )
  }

  const getInstalledVersions =
    chosenGetInstalledVersions ??
    (() =>
      readInstalledVersions({
        executableName: basename(process.execPath),
        installDirectory: join(
          dirname(process.execPath),
          "..",
        ),
        packageId: squirrelPackageId,
      }))

  const downloadParentDirectory =
    chosenDownloadParentDirectory ??
    join(tmpdir(), `${source.appName}-self-update`)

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
  /** Electron can restart only into an update it installed itself. */
  let hasInstalledHere = false

  /**
   * Read through a function: the awaited steps of a check change the
   * state, which TypeScript cannot see from inside `runCheck`.
   */
  const getStateKind = (): SelfUpdateState["kind"] =>
    state.kind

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

  /**
   * True while Squirrel is installing from a local feed. The lock is
   * held for exactly that long, whatever the public state says: an
   * app may call `stop` while Squirrel is still working.
   */
  const getIsSquirrelBusy = (): boolean =>
    feedDirectory !== null

  const removeFeedDirectory = () => {
    void removeDirectory(feedDirectory)
    feedDirectory = null
  }

  /**
   * One request for the release list, or one page of it, newest
   * first. Null when the server refused or sent something that is
   * not a list.
   */
  const fetchReleaseList = async (
    url: string,
  ): Promise<readonly GitHubRelease[] | null> => {
    const response = await fetch(url, {
      headers: { ...source.listHeaders },
      redirect: source.redirect,
      signal: AbortSignal.any([
        stopController.signal,
        AbortSignal.timeout(LIST_TIMEOUT_MS),
      ]),
    })

    if (!response.ok) {
      log(
        `${source.name} answered ${response.status} for the release list; trying again later.`,
      )

      return null
    }

    const releases = parseGitHubReleases(
      await response.json(),
    )

    if (releases === null) {
      log(
        `${source.listName} was not a list; trying again later.`,
      )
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

    await mkdir(downloadParentDirectory, {
      recursive: true,
    })

    const directory = await mkdtemp(
      join(downloadParentDirectory, "download-"),
    )

    const result = await downloadSquirrelFeed({
      baseUrl: `${source.downloadBaseUrl}/${encodeURIComponent(newer.tag)}`,
      directory,
      fetch,
      packageId: squirrelPackageId,
      redirect: source.redirect,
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

    try {
      autoUpdater.setFeedURL({ url: directory })

      const started: unknown = autoUpdater.checkForUpdates()

      // On Windows, Electron emits `checking-for-update` before its
      // own error handling starts. If an app's listener throws there,
      // the returned promise rejects, Squirrel never starts, and no
      // event follows, so the rejection must end the install here.
      void Promise.resolve(started).catch(
        (error: unknown) => {
          log(
            `Squirrel did not start the install: ${describeError(error)}`,
          )

          if (!settleAfterStop()) {
            returnToIdle()
          }
        },
      )
    } catch (error) {
      log(
        `Squirrel did not start the install: ${describeError(error)}`,
      )
      // An app's `checking-for-update` listener may have stopped the
      // updater during the hand-off; then stop it the rest of the way.
      if (!settleAfterStop()) {
        removeFeedDirectory()
        state = {
          kind: "downloading",
          version: newer.version,
        }
      }

      return "failed"
    }

    return "installing"
  }

  /**
   * True when Squirrel already holds `version` or newer, installed by
   * another process of this app (Image Viewer runs one per window
   * set). That version runs from the next start, so nothing is
   * downloaded again.
   */
  const getIsInstalledAlready = (
    version: string,
  ): boolean =>
    getInstalledVersions().some(
      (installed) =>
        installed === version ||
        getIsNewerVersion({
          currentVersion: version,
          version: installed,
        }),
    )

  const updateLock = createUpdateLock({
    path:
      updateLockPath ??
      getUpdateLockPipePath({
        appName: source.appName,
        // The Squirrel install, not the temporary folder: two
        // processes of one install can see different `TEMP` folders.
        scope: resolve(dirname(process.execPath), ".."),
      }),
  })

  const releaseLock = () => {
    void updateLock.release().catch((error: unknown) => {
      log(
        `Could not release the update lock: ${describeError(error)}`,
      )
    })
  }

  /**
   * The release list, newest first by creation date. A release feed
   * sends it whole, in one answer. From GitHub, every page up to
   * `MAX_RELEASE_PAGES` is read, because the list is not in version
   * order: a backport published after `2.0.0` comes before it. A
   * short page is the end of the list.
   */
  const fetchReleases = async (): Promise<
    readonly GitHubRelease[] | null
  > => {
    if (!source.isPaged) {
      return fetchReleaseList(source.listUrl)
    }

    const releases: GitHubRelease[] = []

    for (
      let page = 1;
      page <= MAX_RELEASE_PAGES && !getIsStopped();
      page += 1
    ) {
      const pageReleases = await fetchReleaseList(
        `${source.listUrl}?per_page=${RELEASES_PER_PAGE}&page=${page}`,
      )

      if (pageReleases === null) {
        // A later page that fails leaves the pages already read.
        return page === 1 ? null : releases
      }

      releases.push(...pageReleases)

      if (pageReleases.length < RELEASES_PER_PAGE) {
        break
      }
    }

    return releases
  }

  const becomeReadyElsewhere = (version: string) => {
    log(
      `Version ${version} is already installed and runs from the next start.`,
    )
    state = { kind: "ready", version }
  }

  /**
   * Pick the newest eligible release; when it is newer, download and
   * install it under the lock. A release whose files are wrong is
   * skipped, and the next-newest is tried without letting the lock
   * go.
   */
  const runCheck = async (): Promise<SelfUpdateState> => {
    state = { kind: "checking" }

    try {
      const releases = await fetchReleases()

      while (releases !== null && !getIsStopped()) {
        const newest = findNewestRelease({
          releases,
          requiredAssets: SQUIRREL_ASSETS,
          skippedTags: brokenTags,
          tagPrefix,
        })

        if (
          newest === null ||
          !getIsNewerVersion({
            currentVersion: app.getVersion(),
            version: newest.version,
          })
        ) {
          break
        }

        if (getIsInstalledAlready(newest.version)) {
          becomeReadyElsewhere(newest.version)

          return state
        }

        if (!(await updateLock.acquire())) {
          log(
            "Another copy of this app is updating it; checking again later.",
          )

          break
        }

        if (getIsStopped()) {
          return state
        }

        // The other copy may have finished while this one waited.
        if (getIsInstalledAlready(newest.version)) {
          becomeReadyElsewhere(newest.version)

          return state
        }

        const outcome = await download(newest)

        if (outcome !== "broken") {
          break
        }

        // Keep the lock while the next-newest release is tried.
        brokenTags.add(newest.tag)
      }
    } catch (error) {
      log(
        `The update check failed: ${describeError(error)}`,
      )
    } finally {
      // Only a Squirrel install in progress keeps the lock; it is
      // released when Squirrel finishes, even after a `stop`. Every
      // other ending frees it.
      if (!getIsSquirrelBusy()) {
        releaseLock()
      }
    }

    const kind = getStateKind()

    if (
      kind !== "installing" &&
      kind !== "ready" &&
      !getIsStopped()
    ) {
      state = { kind: "idle" }
    }

    return state
  }

  /**
   * Remove download folders left by a process that ended mid-update.
   * Only folders older than a day: a younger one may belong to
   * another process of this app, or to an `Update.exe` still reading
   * it.
   */
  const removeAbandonedDownloads = async () => {
    try {
      const entries = await readdir(downloadParentDirectory)
      const cutoffMs = now() - ABANDONED_DOWNLOAD_AGE_MS

      await Promise.all(
        entries
          .filter((entry) => entry.startsWith("download-"))
          .map(async (entry) => {
            const path = join(
              downloadParentDirectory,
              entry,
            )
            const { mtimeMs } = await stat(path)

            if (mtimeMs < cutoffMs) {
              await removeDirectory(path)
            }
          }),
      )
    } catch (error) {
      if (
        !(error instanceof Error) ||
        !("code" in error) ||
        error.code !== "ENOENT"
      ) {
        log(
          `Could not clear old downloads: ${describeError(error)}`,
        )
      }
    }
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

  /** True, false, or null when the app's test threw. */
  const getIsReadyNow = (): boolean | null => {
    try {
      return getIsReadyToRestart?.() === true
    } catch (error) {
      log(
        `Could not tell whether the app may restart: ${describeError(error)}`,
      )

      return null
    }
  }

  const waitForRestart = () => {
    if (
      state.kind !== "ready" ||
      !hasInstalledHere ||
      getIsReadyToRestart === undefined
    ) {
      return
    }

    const isReadyNow = getIsReadyNow()

    if (isReadyNow !== true) {
      schedule(
        waitForRestart,
        isReadyNow === null
          ? RESTART_RETRY_DELAY_MS
          : restartPollIntervalMs,
      )

      return
    }

    log("Restarting into the new version.")

    try {
      autoUpdater.quitAndInstall()
    } catch (error) {
      log(`The restart failed: ${describeError(error)}`)
    }

    // A restart that works ends this process, and this timer with it.
    // A failure Electron reports while still running is retried here.
    // Electron starts the new version only after `app.quit()`, so a
    // failure after that cannot be retried; the new version, already
    // installed, then runs from the next start.
    schedule(waitForRestart, RESTART_RETRY_DELAY_MS)
  }

  /** Squirrel gave up on this release; the next check tries again. */
  const returnToIdle = () => {
    if (state.kind === "installing") {
      removeFeedDirectory()
      releaseLock()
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
    releaseLock()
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
    releaseLock()
    hasInstalledHere = true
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

  void removeAbandonedDownloads()
  schedule(checkOnSchedule, firstDelayMs)

  return {
    checkNow,
    getState: () => state,
    stop: () => {
      if (getIsStopped()) {
        return
      }

      const isSquirrelBusy = getIsSquirrelBusy()

      if (pendingTimer !== null) {
        clearTimer(pendingTimer)
        pendingTimer = null
      }

      state = { kind: "stopped" }
      stopController.abort()

      if (!isSquirrelBusy) {
        removeFeedDirectory()
        releaseLock()
        detachListeners()
      }
    },
  }
}
