/**
 * WHICH GITHUB RELEASE, IF ANY, IS NEWER THAN THE RUNNING APP.
 *
 * Pure: the caller fetches the release list and hands it in. That
 * keeps the one network request in one place
 * (`startSelfUpdate.ts`) and makes every rule here a plain test.
 *
 * A release counts only when all four hold:
 *
 * 1. its tag starts with the app's prefix (`desktop-v` in a
 *    repository that also tags other things, `v` in one that does
 *    not);
 * 2. it is published, not a draft, and not marked a prerelease;
 * 3. the rest of the tag is a plain `major.minor.patch` version —
 *    a `1.2.0-beta.1` is skipped even when the release is not
 *    marked a prerelease, so a mistake in the release form cannot
 *    push a beta to every computer;
 * 4. it carries every asset the updater must download. On Windows
 *    that is Squirrel's `RELEASES` index and a `*-full.nupkg`, and a
 *    release without them (an old one, or one whose upload failed
 *    half way) is passed over rather than handed to Squirrel to
 *    fail on.
 *
 * The caller may also name tags to skip: a release whose files
 * turned out to be broken is skipped for the rest of the session,
 * so the next-newest release can still be installed.
 */

/** A GitHub release, reduced to what this module reads. */
export type GitHubRelease = {
  readonly assetNames: readonly string[]
  readonly isDraft: boolean
  readonly isPrerelease: boolean
  readonly tag: string
}

const getIsRecord = (
  value: unknown,
): value is Record<string, unknown> =>
  typeof value === "object" && value !== null

/**
 * The body of `GET /repos/<owner>/<repo>/releases`, as
 * `GitHubRelease`s. The body comes from the network, so every field
 * is checked: an entry without a string tag is dropped, and a
 * missing `draft` or `prerelease` counts as true, so a malformed
 * entry is never offered. Null when the body is not a list.
 */
export const parseGitHubReleases = (
  body: unknown,
): GitHubRelease[] | null => {
  if (!Array.isArray(body)) {
    return null
  }

  return body.flatMap((entry: unknown) => {
    if (
      !getIsRecord(entry) ||
      typeof entry.tag_name !== "string"
    ) {
      return []
    }

    const assets = Array.isArray(entry.assets)
      ? entry.assets
      : []

    return [
      {
        assetNames: assets.flatMap((asset: unknown) =>
          getIsRecord(asset) &&
          typeof asset.name === "string"
            ? [asset.name]
            : [],
        ),
        isDraft: entry.draft !== false,
        isPrerelease: entry.prerelease !== false,
        tag: entry.tag_name,
      },
    ]
  })
}

export type ReleaseVersion = readonly [
  major: number,
  minor: number,
  patch: number,
]

export type NewerRelease = {
  readonly tag: string
  readonly version: string
}

const stableVersionPattern = /^(\d+)\.(\d+)\.(\d+)$/

/**
 * `"2.16.0"` → `[2, 16, 0]`. Null for anything that is not a plain
 * stable version, including a prerelease such as `"2.16.0-beta.1"`.
 */
export const parseStableVersion = (
  text: string,
): ReleaseVersion | null => {
  const match = stableVersionPattern.exec(text.trim())

  if (match === null) {
    return null
  }

  return [
    Number(match[1]),
    Number(match[2]),
    Number(match[3]),
  ]
}

/** Negative when `left` is older, positive when newer, 0 when equal. */
export const compareVersions = (
  left: ReleaseVersion,
  right: ReleaseVersion,
): number =>
  left[0] - right[0] ||
  left[1] - right[1] ||
  left[2] - right[2]

/**
 * An asset a release must carry: an exact name such as `RELEASES`,
 * or a pattern such as `/-full\.nupkg$/` that some asset name must
 * match.
 */
export type RequiredAsset = string | RegExp

const getHasAsset = (
  assetNames: readonly string[],
  required: RequiredAsset,
): boolean =>
  typeof required === "string"
    ? assetNames.includes(required)
    : assetNames.some((name) => required.test(name))

type ReleaseFilter = {
  releases: readonly GitHubRelease[]
  /** Assets a release must carry to count. */
  requiredAssets?: readonly RequiredAsset[]
  /** Tags never to offer, such as a release with broken files. */
  skippedTags?: ReadonlySet<string>
  /** The part of the tag before the version: `"v"` or `"desktop-v"`. */
  tagPrefix: string
}

/**
 * The newest release that meets rules 1 to 4, whatever the running
 * version. Null when the list holds none.
 */
export const findNewestRelease = ({
  releases,
  requiredAssets = [],
  skippedTags = new Set(),
  tagPrefix,
}: ReleaseFilter): NewerRelease | null =>
  releases.reduce<{
    release: NewerRelease
    version: ReleaseVersion
  } | null>((newest, release) => {
    if (
      release.isDraft ||
      release.isPrerelease ||
      skippedTags.has(release.tag) ||
      !release.tag.startsWith(tagPrefix)
    ) {
      return newest
    }

    const versionText = release.tag.slice(tagPrefix.length)
    const version = parseStableVersion(versionText)

    if (
      version === null ||
      (newest !== null &&
        compareVersions(version, newest.version) <= 0) ||
      !requiredAssets.every((required) =>
        getHasAsset(release.assetNames, required),
      )
    ) {
      return newest
    }

    return {
      release: { tag: release.tag, version: versionText },
      version,
    }
  }, null)?.release ?? null

/** Whether `version` is newer than `currentVersion`. */
export const getIsNewerVersion = ({
  currentVersion,
  version,
}: {
  currentVersion: string
  version: string
}): boolean => {
  const current = parseStableVersion(currentVersion)
  const candidate = parseStableVersion(version)

  // A development or prerelease build has no place in the order,
  // so it is never offered a release.
  return (
    current !== null &&
    candidate !== null &&
    compareVersions(candidate, current) > 0
  )
}

/** The newest release that meets rules 1 to 4, when it is newer than the app. */
export const findNewerRelease = ({
  currentVersion,
  ...filter
}: ReleaseFilter & {
  /** `app.getVersion()`. */
  currentVersion: string
}): NewerRelease | null => {
  const newest = findNewestRelease(filter)

  return newest !== null &&
    getIsNewerVersion({
      currentVersion,
      version: newest.version,
    })
    ? newest
    : null
}
