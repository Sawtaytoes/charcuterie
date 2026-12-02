import { describe, expect, test } from "vitest"

import { findFullPackage } from "./squirrelFeed.ts"

const SHA1 = "ED2D87225DAF74FD4E7DD53AADEFB6F082383189"

describe("findFullPackage", () => {
  test("reads the full package's line, without the byte-order mark", () => {
    expect(
      findFullPackage({
        releasesText: `﻿${SHA1} image_viewer-2.16.0-full.nupkg 145942456\r\n`,
        version: "2.16.0",
      }),
    ).toEqual({
      fileName: "image_viewer-2.16.0-full.nupkg",
      line: `${SHA1} image_viewer-2.16.0-full.nupkg 145942456`,
      sha1: SHA1,
      sizeBytes: 145_942_456,
    })
  })

  test("ignores a delta package and another version's package", () => {
    expect(
      findFullPackage({
        releasesText: [
          `${SHA1} app-2.16.0-delta.nupkg 100`,
          `${SHA1} app-2.15.0-full.nupkg 100`,
        ].join("\n"),
        version: "2.16.0",
      }),
    ).toBeNull()
  })

  test("refuses a file name that could leave the folder", () => {
    expect(
      findFullPackage({
        releasesText: `${SHA1} ..\\..\\app-2.16.0-full.nupkg 100`,
        version: "2.16.0",
      }),
    ).toBeNull()
    expect(
      findFullPackage({
        releasesText: `${SHA1} ../app-2.16.0-full.nupkg 100`,
        version: "2.16.0",
      }),
    ).toBeNull()
  })

  test("with a package id, ignores another app's package", () => {
    const releasesText = `${SHA1} other_app-2.16.0-full.nupkg 100`

    expect(
      findFullPackage({
        packageId: "image_viewer",
        releasesText,
        version: "2.16.0",
      }),
    ).toBeNull()
    expect(
      findFullPackage({ releasesText, version: "2.16.0" }),
    ).not.toBeNull()
  })
})
