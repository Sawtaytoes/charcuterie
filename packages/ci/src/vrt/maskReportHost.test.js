import { execFileSync } from "node:child_process"
import { fileURLToPath } from "node:url"

import { describe, expect, it } from "vitest"

import {
  hostNamesToMask,
  hostSpellingsOf,
  redactHosts,
} from "./maskReportHost.js"

/**
 * Redact a log the way GitHub's runner does: each mask and each secret is
 * replaced wherever it appears, case-sensitively.
 *
 * @param {string} line
 * @param {string[]} values
 */
const redact = (line, values) =>
  [...values]
    .sort((a, b) => b.length - a.length)
    .reduce(
      (text, value) => text.split(value).join("***"),
      line,
    )

describe("hostSpellingsOf", () => {
  it("drops the scheme, the user, the port, and the path", () => {
    expect(
      hostSpellingsOf(
        "https://u:p@reports.example.test:8443/k/",
      ),
    ).toEqual(["reports.example.test"])
    expect(
      hostSpellingsOf("http://s3.example.test:3900"),
    ).toEqual(["s3.example.test"])
    expect(hostSpellingsOf("http://10.0.0.5:3900")).toEqual(
      ["10.0.0.5"],
    )
  })

  it("reads a host written without a scheme", () => {
    expect(
      hostSpellingsOf(" reports.example.test:8443 "),
    ).toEqual(["reports.example.test"])
  })

  it("keeps the written case beside the lower case", () => {
    expect(
      hostSpellingsOf("http://Reports.Example.Test:8443/"),
    ).toEqual([
      "Reports.Example.Test",
      "reports.example.test",
    ])
  })

  it("masks an IPv6 literal with and without brackets", () => {
    expect(
      hostSpellingsOf("http://[2001:db8::42]:3900"),
    ).toEqual(["[2001:db8::42]", "2001:db8::42"])
  })

  it("returns nothing for nothing", () => {
    expect(hostSpellingsOf(undefined)).toEqual([])
    expect(hostSpellingsOf("  ")).toEqual([])
    expect(hostSpellingsOf("http://")).toEqual([])
  })
})

describe("hostNamesToMask", () => {
  it("masks each distinct spelling once", () => {
    expect(
      hostNamesToMask({
        VRT_REPORT_BASE_URL: "https://reports.example.test",
        VRT_S3_ENDPOINT: "http://s3.example.test:3900",
        VRT_S3_PUBLIC_URL: "reports.example.test:8443",
      }),
    ).toEqual(["reports.example.test", "s3.example.test"])
    expect(hostNamesToMask({})).toEqual([])
  })

  it("leaves no host in the log lines reg-suit, S3, and DNS print", () => {
    const env = {
      VRT_REPORT_BASE_URL:
        "http://Reports.Example.Test:8443",
      VRT_S3_ENDPOINT: "http://[2001:db8::42]:3900",
      VRT_S3_PUBLIC_URL:
        "http://Reports.Example.Test:8443/",
    }
    const masks = [
      ...hostNamesToMask(env),
      ...Object.values(env),
    ]
    const lines = [
      "[reg-suit] info Report URL: https://Reports.Example.Test:8443/abc/index.html",
      "Error: getaddrinfo ENOTFOUND reports.example.test",
      "Error: connect ECONNREFUSED 2001:db8::42:3900",
      "PUT http://[2001:db8::42]:3900/vrt-app/abc failed",
    ]

    for (const line of lines) {
      const redacted = redact(line, masks)

      expect(redacted).not.toMatch(
        /reports\.example\.test/i,
      )
      expect(redacted).not.toContain("2001:db8::42")
    }
  })
})

describe("redactHosts", () => {
  it("removes a host in any letter case, including in a TLS error", () => {
    const hosts = hostNamesToMask({
      VRT_S3_ENDPOINT: "https://reports.example.test",
    })

    expect(
      redactHosts(
        "Error [ERR_TLS_CERT_ALTNAME_INVALID]: Hostname/IP does not match certificate's altnames: Host: reports.example.test. is not in the cert's altnames: DNS:REPORTS.EXAMPLE.TEST",
        hosts,
      ),
    ).toBe(
      "Error [ERR_TLS_CERT_ALTNAME_INVALID]: Hostname/IP does not match certificate's altnames: Host: ***. is not in the cert's altnames: DNS:***",
    )
  })

  it("treats a host as text, not as a pattern", () => {
    expect(
      redactHosts("10.0.0.5 10x0y0z5", ["10.0.0.5"]),
    ).toBe("*** 10x0y0z5")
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

  it("redacts standard input with --redact", () => {
    const output = execFileSync(
      process.execPath,
      [
        fileURLToPath(
          new URL("./maskReportHost.js", import.meta.url),
        ),
        "--redact",
      ],
      {
        encoding: "utf8",
        env: {
          PATH: process.env.PATH ?? "",
          VRT_S3_PUBLIC_URL: "reports.example.test",
        },
        input:
          "Report URL: https://Reports.Example.Test/k/index.html\nok\n",
      },
    )

    expect(output).toBe(
      "Report URL: https://***/k/index.html\nok\n",
    )
  })
})
