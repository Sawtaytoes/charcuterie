import { execFileSync } from "node:child_process"
import { fileURLToPath } from "node:url"

import { describe, expect, it } from "vitest"

import {
  hostNameOf,
  hostNamesToMask,
} from "./maskReportHost.js"

describe("hostNameOf", () => {
  it("drops the scheme, the port, and the path", () => {
    expect(
      hostNameOf("https://reports.example.test:8443/k/"),
    ).toBe("reports.example.test")
    expect(hostNameOf("http://s3.example.test:3900")).toBe(
      "s3.example.test",
    )
  })

  it("reads a host written without a scheme", () => {
    expect(hostNameOf("reports.example.test")).toBe(
      "reports.example.test",
    )
    expect(hostNameOf(" reports.example.test:8443 ")).toBe(
      "reports.example.test",
    )
  })

  it("returns null for nothing", () => {
    expect(hostNameOf(undefined)).toBeNull()
    expect(hostNameOf("  ")).toBeNull()
    expect(hostNameOf("http://")).toBeNull()
  })
})

describe("hostNamesToMask", () => {
  it("masks each distinct host once", () => {
    expect(
      hostNamesToMask({
        VRT_REPORT_BASE_URL: "https://reports.example.test",
        VRT_S3_ENDPOINT: "http://s3.example.test:3900",
        VRT_S3_PUBLIC_URL: "reports.example.test:8443",
      }),
    ).toEqual(["reports.example.test", "s3.example.test"])
  })

  it("masks nothing with no settings", () => {
    expect(hostNamesToMask({})).toEqual([])
  })
})

describe("maskReportHost.js", () => {
  it("prints only add-mask commands", () => {
    const output = execFileSync(
      process.execPath,
      [
        fileURLToPath(
          new URL("./maskReportHost.js", import.meta.url),
        ),
      ],
      {
        encoding: "utf8",
        env: {
          PATH: process.env.PATH ?? "",
          VRT_REPORT_BASE_URL:
            "https://reports.example.test:8443",
          VRT_S3_ENDPOINT: "http://s3.example.test:3900",
        },
      },
    )

    expect(output).toBe(
      "::add-mask::reports.example.test\n::add-mask::s3.example.test\n",
    )
  })
})
