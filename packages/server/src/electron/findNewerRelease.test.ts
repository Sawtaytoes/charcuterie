import { describe, expect, test } from "vitest"

import {
  compareVersions,
  findNewerRelease,
  type GitHubRelease,
  parseGitHubReleases,
  parseStableVersion,
} from "./findNewerRelease.ts"

const withIndex = (
  tag: string,
  overrides: Partial<GitHubRelease> = {},
): GitHubRelease => ({
  assetNames: ["RELEASES", "app-1.0.0-full.nupkg"],
  isDraft: false,
  isPrerelease: false,
  tag,
  ...overrides,
})

describe("parseStableVersion", () => {
  test("reads a plain version", () => {
    expect(parseStableVersion("2.16.0")).toEqual([2, 16, 0])
  })

  test("rejects a prerelease, a partial version, and a tag", () => {
    expect(parseStableVersion("2.16.0-beta.1")).toBeNull()
    expect(parseStableVersion("2.16")).toBeNull()
    expect(parseStableVersion("v2.16.0")).toBeNull()
  })
})

describe("compareVersions", () => {
  test("orders by number, not by text", () => {
    expect(
      compareVersions([2, 10, 0], [2, 9, 0]),
    ).toBeGreaterThan(0)
    expect(
      compareVersions([0, 4, 1], [0, 4, 10]),
    ).toBeLessThan(0)
    expect(compareVersions([1, 2, 3], [1, 2, 3])).toBe(0)
  })
})

describe("findNewerRelease", () => {
  test("picks the newest newer release, whatever the list order", () => {
    expect(
      findNewerRelease({
        currentVersion: "2.9.0",
        releases: [
          withIndex("v2.10.0"),
          withIndex("v2.16.0"),
          withIndex("v2.15.2"),
        ],
        requiredAssets: ["RELEASES"],
        tagPrefix: "v",
      }),
    ).toEqual({ tag: "v2.16.0", version: "2.16.0" })
  })

  test("offers nothing when the app is current or newer", () => {
    expect(
      findNewerRelease({
        currentVersion: "2.16.0",
        releases: [
          withIndex("v2.16.0"),
          withIndex("v2.1.0"),
        ],
        tagPrefix: "v",
      }),
    ).toBeNull()
  })

  test("ignores tags with another prefix", () => {
    // A repository that tags its server `v1.0.0` and its desktop app
    // `desktop-v0.5.0` must not offer the desktop app the server.
    expect(
      findNewerRelease({
        currentVersion: "0.4.1",
        releases: [
          withIndex("v9.0.0"),
          withIndex("desktop-v0.5.0"),
        ],
        tagPrefix: "desktop-v",
      }),
    ).toEqual({ tag: "desktop-v0.5.0", version: "0.5.0" })
  })

  test("ignores drafts, prereleases, and prerelease versions", () => {
    expect(
      findNewerRelease({
        currentVersion: "1.0.0",
        releases: [
          withIndex("v3.0.0", { isDraft: true }),
          withIndex("v2.0.0", { isPrerelease: true }),
          withIndex("v1.5.0-beta.1"),
        ],
        tagPrefix: "v",
      }),
    ).toBeNull()
  })

  test("passes over a newer release that lacks a required asset", () => {
    expect(
      findNewerRelease({
        currentVersion: "0.4.1",
        releases: [
          withIndex("desktop-v0.6.0", {
            assetNames: ["CastKit-0.6.0.Setup.exe"],
          }),
          withIndex("desktop-v0.5.0"),
        ],
        requiredAssets: ["RELEASES"],
        tagPrefix: "desktop-v",
      }),
    ).toEqual({ tag: "desktop-v0.5.0", version: "0.5.0" })
  })

  test("a pattern requires some asset to match it", () => {
    // An index-only release, whose package upload failed, is passed
    // over for the complete one below it.
    expect(
      findNewerRelease({
        currentVersion: "1.0.0",
        releases: [
          withIndex("v2.1.0", { assetNames: ["RELEASES"] }),
          withIndex("v2.0.0"),
        ],
        requiredAssets: ["RELEASES", /-full\.nupkg$/],
        tagPrefix: "v",
      }),
    ).toEqual({ tag: "v2.0.0", version: "2.0.0" })
  })

  test("skips the tags it is told to", () => {
    expect(
      findNewerRelease({
        currentVersion: "1.0.0",
        releases: [
          withIndex("v2.1.0"),
          withIndex("v2.0.0"),
        ],
        skippedTags: new Set(["v2.1.0"]),
        tagPrefix: "v",
      }),
    ).toEqual({ tag: "v2.0.0", version: "2.0.0" })
  })

  test("offers a development build nothing", () => {
    expect(
      findNewerRelease({
        currentVersion: "0.0.0-dev",
        releases: [withIndex("v1.0.0")],
        tagPrefix: "v",
      }),
    ).toBeNull()
  })
})

describe("parseGitHubReleases", () => {
  test("keeps the fields it reads and drops the rest", () => {
    expect(
      parseGitHubReleases([
        {
          assets: [{ id: 1, name: "RELEASES" }],
          draft: false,
          html_url:
            "https://github.com/example/app/releases/v1.0.0",
          prerelease: false,
          tag_name: "v1.0.0",
        },
      ]),
    ).toEqual([
      {
        assetNames: ["RELEASES"],
        isDraft: false,
        isPrerelease: false,
        tag: "v1.0.0",
      },
    ])
  })

  test("treats a malformed entry as unpublished, and drops one without a tag", () => {
    expect(
      parseGitHubReleases([
        { tag_name: "v2.0.0" },
        { assets: "none", draft: false, prerelease: false },
        null,
        "v3.0.0",
      ]),
    ).toEqual([
      {
        assetNames: [],
        isDraft: true,
        isPrerelease: true,
        tag: "v2.0.0",
      },
    ])
  })

  test("is null when the body is not a list", () => {
    expect(
      parseGitHubReleases({
        message: "API rate limit exceeded",
      }),
    ).toBeNull()
  })
})
