/**
 * `@charcuterie/server/electron` — Node-side helpers for the
 * fleet's Electron desktop apps. The main process is a Node
 * process, so this kit is its home rather than a new package.
 *
 * Today it holds one thing: a desktop app that updates itself from
 * its own GitHub releases, or from an HTTPS release feed when its
 * releases are private (`startSelfUpdate`). It imports nothing
 * from Electron; the app hands in Electron's `app` and
 * `autoUpdater`, so the package declares no Electron dependency.
 */

export {
  compareVersions,
  findNewerRelease,
  findNewestRelease,
  type GitHubRelease,
  getIsNewerVersion,
  type NewerRelease,
  parseGitHubReleases,
  parseStableVersion,
  type ReleaseVersion,
  type RequiredAsset,
} from "./findNewerRelease.ts"
export {
  downloadSquirrelFeed,
  findFullPackage,
  type SquirrelFeedResult,
  type SquirrelPackageEntry,
} from "./squirrelFeed.ts"
export {
  ABANDONED_DOWNLOAD_AGE_MS,
  type AppLike,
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
  type SelfUpdateSource,
  type SelfUpdateState,
  startSelfUpdate,
} from "./startSelfUpdate.ts"
export {
  createUpdateLock,
  getUpdateLockPipePath,
  type UpdateLock,
} from "./updateLock.ts"
