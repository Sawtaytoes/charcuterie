import { execFileSync } from "node:child_process"
import {
  mkdir,
  mkdtemp,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises"
import { createRequire } from "node:module"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"

import { afterEach, describe, expect, it, vi } from "vitest"

import { FREEZE_MOTION_CSS } from "./freezeMotion.js"
import {
  buildComment,
  buildReportUrl,
  buildRunUrl,
  commentMarker,
  countResult,
  decideVerdict,
  describeReportLink,
  detectHost,
  parseRegSuitOutput,
  reportStatus,
  requestHeaders,
  resolveReportLinkMode,
  selectTargetUrl,
  summarize,
} from "./reportStatus.js"
import {
  buildRegConfig,
  DEFAULT_THRESHOLD_RATE,
  parseThresholdRate,
  toCustomDomain,
} from "./writeRegConfig.js"

const storeEnvironment = {
  VRT_REPORT_BASE_URL: "https://reports.example.test",
  VRT_S3_BUCKET: "vrt-example",
  VRT_S3_ENDPOINT: "http://s3.example.test:3900",
  VRT_S3_PUBLIC_URL: "https://reports.example.test",
  VRT_S3_REGION: "garage",
}

describe("buildRegConfig", () => {
  it("writes the settings the docs capture has used since the first run", () => {
    expect(buildRegConfig(storeEnvironment)).toEqual({
      core: {
        actualDir: ".vrt-actual",
        addIgnore: true,
        enableAntialias: true,
        thresholdRate: 0.02,
        workingDir: ".reg",
        ximgdiff: { invocationType: "client" },
      },
      plugins: {
        "reg-keygen-git-hash-plugin": {},
        "reg-publish-s3-plugin": {
          bucketName: "vrt-example",
          customDomain: "reports.example.test",
          sdkOptions: {
            endpoint: "http://s3.example.test:3900",
            forcePathStyle: true,
            region: "garage",
          },
        },
      },
    })
  })

  it("honors a custom actual and working directory", () => {
    const config = buildRegConfig({
      ...storeEnvironment,
      VRT_ACTUAL_DIR: "shots",
      VRT_WORKING_DIR: ".reg-web",
    })

    expect(config.core.actualDir).toBe("shots")
    expect(config.core.workingDir).toBe(".reg-web")
  })

  it("takes the threshold from VRT_THRESHOLD_RATE, 0 included", () => {
    expect(
      buildRegConfig({
        ...storeEnvironment,
        VRT_THRESHOLD_RATE: "0",
      }).core.thresholdRate,
    ).toBe(0)
    expect(
      buildRegConfig({
        ...storeEnvironment,
        VRT_THRESHOLD_RATE: "0.005",
      }).core.thresholdRate,
    ).toBe(0.005)
  })

  it("keeps the 2% default when the threshold is unset or empty", () => {
    expect(parseThresholdRate(undefined)).toBe(
      DEFAULT_THRESHOLD_RATE,
    )
    expect(parseThresholdRate("  ")).toBe(
      DEFAULT_THRESHOLD_RATE,
    )
    expect(DEFAULT_THRESHOLD_RATE).toBe(0.02)
  })

  it("refuses a threshold that is not a number from 0 to 1", () => {
    for (const value of ["2%", "-0.1", "1.5", "NaN"]) {
      expect(() => parseThresholdRate(value)).toThrow(
        `VRT_THRESHOLD_RATE must be a number from 0 to 1, not "${value}".`,
      )
    }
  })

  it("hands the S3 plugin a bare host, whichever way the secret is written", () => {
    expect(
      toCustomDomain("https://reports.example.test/"),
    ).toBe("reports.example.test")
    expect(toCustomDomain("reports.example.test")).toBe(
      "reports.example.test",
    )
  })

  it("leaves a first run's null expected key out of the config", () => {
    // reg-suit expands `$VAR` placeholders by calling `Object.keys` on
    // every object-typed option, and `typeof null` is "object" — so one
    // null anywhere in the config throws before any image is compared.
    // An empty bucket's first run is the selection that carries one.
    const findNulls = (value, path = "config") =>
      value === null
        ? [path]
        : typeof value === "object"
          ? Object.entries(value).flatMap(([key, child]) =>
              findNulls(child, `${path}.${key}`),
            )
          : []
    const actualKey = "a".repeat(40)
    const config = buildRegConfig(storeEnvironment, {
      actualKey,
      expectedKey: null,
      isInitialBaseline: true,
    })

    expect(findNulls(config)).toEqual([])
    expect(
      Object.values(config.plugins).find(
        (options) => options.actualKey === actualKey,
      ),
    ).toEqual({ actualKey, isInitialBaseline: true })
  })

  it("reads an absent expected key as a first run with no baseline", async () => {
    const createKeygen = createRequire(import.meta.url)(
      "./selectedKeygen.cjs",
    )
    const { keyGenerator } = createKeygen()
    const head = execFileSync(
      "git",
      ["rev-parse", "HEAD"],
      {
        encoding: "utf8",
      },
    ).trim()

    keyGenerator.init({
      options: { actualKey: head, isInitialBaseline: true },
    })

    await expect(
      keyGenerator.getExpectedKey(),
    ).resolves.toBe(null)
    await expect(keyGenerator.getActualKey()).resolves.toBe(
      head,
    )
    expect(() =>
      createKeygen().keyGenerator.init({
        options: {
          actualKey: head,
          isInitialBaseline: false,
        },
      }),
    ).toThrow("Invalid preflight snapshot keys")
  })

  it("names every missing secret at once", () => {
    expect(() =>
      buildRegConfig({ VRT_S3_BUCKET: "vrt-example" }),
    ).toThrow(
      "VRT_REPORT_BASE_URL, VRT_S3_ENDPOINT, VRT_S3_PUBLIC_URL, VRT_S3_REGION",
    )
  })
})

describe("detectHost", () => {
  it("reads GitHub from its API URL", () => {
    expect(
      detectHost({
        GITHUB_API_URL: "https://api.github.com",
        GITHUB_SERVER_URL: "https://github.com",
      }),
    ).toEqual({
      apiUrl: "https://api.github.com",
      kind: "github",
    })
  })

  it("reads Forgejo from the variables a Forgejo job really sets", () => {
    // Copied from a Forgejo 16 Actions job's environment.
    expect(
      detectHost({
        FORGEJO_SERVER_URL: "https://forge.example.test",
        GITHUB_API_URL: "https://forge.example.test/api/v1",
        GITHUB_SERVER_URL: "https://forge.example.test",
      }),
    ).toEqual({
      apiUrl: "https://forge.example.test/api/v1",
      kind: "forgejo",
    })
  })

  it("builds Forgejo's API root when only the server is known", () => {
    expect(
      detectHost({
        FORGEJO_SERVER_URL: "https://forge.example.test/",
      }),
    ).toEqual({
      apiUrl: "https://forge.example.test/api/v1",
      kind: "forgejo",
    })
  })

  it("defaults to GitHub with no environment at all", () => {
    expect(detectHost({})).toEqual({
      apiUrl: "https://api.github.com",
      kind: "github",
    })
  })
})

describe("requestHeaders", () => {
  it("uses each host's own authorization scheme", () => {
    expect(
      requestHeaders("github", "t").authorization,
    ).toBe("Bearer t")
    expect(
      requestHeaders("forgejo", "t").authorization,
    ).toBe("token t")
    expect(
      requestHeaders("forgejo", "t"),
    ).not.toHaveProperty("x-github-api-version")
  })
})

describe("parseRegSuitOutput", () => {
  it("finds the key and the URL, colored or not", () => {
    const output = [
      "[reg-suit] info Detected the previous snapshot key: 'aaaa1111'",
      "[reg-suit] info \u001b[32mThe current snapshot key: 'bbbb2222'\u001b[39m",
      "[reg-suit] info Report URL: https://reports.example.test/bbbb2222/index.html",
    ].join("\n")

    expect(parseRegSuitOutput(output)).toEqual({
      key: "bbbb2222",
      url: "https://reports.example.test/bbbb2222/index.html",
    })
  })

  it("returns nulls for output with neither", () => {
    expect(parseRegSuitOutput("")).toEqual({
      key: null,
      url: null,
    })
  })
})

describe("buildReportUrl", () => {
  it("prefers reg-suit's own URL", () => {
    expect(
      buildReportUrl({
        baseUrl: "https://b.test",
        key: "k",
        reportUrl: "https://a.test/k/index.html",
      }),
    ).toBe("https://a.test/k/index.html")
  })

  it("joins the key onto the report host", () => {
    expect(
      buildReportUrl({
        baseUrl: "https://b.test/",
        key: "k",
      }),
    ).toBe("https://b.test/k/index.html")
  })

  it("returns null when it has nothing to build from", () => {
    expect(
      buildReportUrl({ baseUrl: "https://b.test" }),
    ).toBeNull()
  })
})

describe("verdict", () => {
  const out = {
    deletedItems: [],
    failedItems: ["a.png"],
    newItems: ["b.png", "c.png"],
    passedItems: ["d.png"],
  }

  it("counts reg-cli's out.json", () => {
    expect(countResult(out)).toEqual({
      added: 2,
      changed: 1,
      deleted: 0,
      passed: 1,
    })
    expect(countResult({})).toEqual({
      added: 0,
      changed: 0,
      deleted: 0,
      passed: 0,
    })
  })

  it("fails a changed shot on a pull request only", () => {
    expect(decideVerdict({ changed: 1 }, true)).toEqual({
      isRegression: true,
      state: "failure",
    })
    expect(decideVerdict({ changed: 1 }, false)).toEqual({
      isRegression: false,
      state: "success",
    })
    expect(decideVerdict({ changed: 0 }, true).state).toBe(
      "success",
    )
  })

  it("writes one comment per context, with the report link", () => {
    const body = buildComment({
      context: "vrt",
      counts: countResult(out),
      link: describeReportLink({
        mode: "report",
        reportUrl: "https://b.test/k/index.html",
        runUrl: null,
        snapshotKey: "k",
      }),
      repository: "owner/app",
    })

    expect(body.startsWith(commentMarker("vrt"))).toBe(true)
    expect(commentMarker("vrt")).not.toBe(
      commentMarker("vrt/web"),
    )
    expect(body).toContain("app (`vrt`)")
    expect(body).toContain("| 1 | 2 | 0 | 1 |")
    expect(body).toContain("(https://b.test/k/index.html)")
    expect(summarize(countResult(out))).toBe(
      "1 changed · 2 new · 0 deleted · 1 unchanged",
    )
  })
})

describe("resolveReportLinkMode", () => {
  it("links the run on a GitHub repository that is not known to be private", () => {
    expect(
      resolveReportLinkMode({
        isRepositoryPrivate: false,
        kind: "github",
        mode: "auto",
      }),
    ).toBe("run")
    expect(
      resolveReportLinkMode({
        isRepositoryPrivate: false,
        kind: "github",
      }),
    ).toBe("run")
  })

  it("links the report on a private GitHub repository and on Forgejo", () => {
    expect(
      resolveReportLinkMode({
        isRepositoryPrivate: true,
        kind: "github",
        mode: "auto",
      }),
    ).toBe("report")
    expect(
      resolveReportLinkMode({
        isRepositoryPrivate: false,
        kind: "forgejo",
        mode: "",
      }),
    ).toBe("report")
  })

  it("honors run everywhere, and report only where the report host is private", () => {
    expect(
      resolveReportLinkMode({
        isRepositoryPrivate: true,
        kind: "github",
        mode: "run",
      }),
    ).toBe("run")
    expect(
      resolveReportLinkMode({
        isRepositoryPrivate: false,
        kind: "forgejo",
        mode: "run",
      }),
    ).toBe("run")
    expect(
      resolveReportLinkMode({
        isRepositoryPrivate: true,
        kind: "github",
        mode: "report",
      }),
    ).toBe("report")
    expect(
      resolveReportLinkMode({
        isRepositoryPrivate: false,
        kind: "forgejo",
        mode: "report",
      }),
    ).toBe("report")
  })

  it("never links the report on a public GitHub repository, even when asked", () => {
    expect(
      resolveReportLinkMode({
        isRepositoryPrivate: false,
        kind: "github",
        mode: "report",
      }),
    ).toBe("run")
  })

  it("refuses an unknown mode, padded values included, as the workflow does", () => {
    for (const mode of ["hidden", " run ", "Run"]) {
      expect(() =>
        resolveReportLinkMode({
          isRepositoryPrivate: false,
          kind: "github",
          mode,
        }),
      ).toThrow(
        /reportLink must be one of auto, report, run/,
      )
    }
  })
})

describe("buildRunUrl", () => {
  const env = {
    GITHUB_REPOSITORY: "owner/app",
    GITHUB_RUN_ATTEMPT: "1",
    GITHUB_RUN_ID: "123456",
    GITHUB_RUN_NUMBER: "42",
    GITHUB_SERVER_URL: "https://github.com/",
  }

  it("uses the run id on GitHub, and the attempt of a re-run", () => {
    expect(buildRunUrl(env, "github")).toBe(
      "https://github.com/owner/app/actions/runs/123456",
    )
    expect(
      buildRunUrl(
        { ...env, GITHUB_RUN_ATTEMPT: "3" },
        "github",
      ),
    ).toBe(
      "https://github.com/owner/app/actions/runs/123456/attempts/3",
    )
  })

  it("uses the run number on Forgejo", () => {
    expect(
      buildRunUrl(
        {
          ...env,
          GITHUB_SERVER_URL: "https://forge.example.test",
        },
        "forgejo",
      ),
    ).toBe(
      "https://forge.example.test/owner/app/actions/runs/42",
    )
  })

  it("returns null without a server, repository, or run", () => {
    expect(
      buildRunUrl(
        { ...env, GITHUB_SERVER_URL: "" },
        "github",
      ),
    ).toBeNull()
    expect(
      buildRunUrl(
        { ...env, GITHUB_RUN_ID: undefined },
        "github",
      ),
    ).toBeNull()
  })
})

describe("describeReportLink", () => {
  const parts = {
    reportUrl: "https://reports.example.test/k/index.html",
    runUrl: "https://github.com/owner/app/actions/runs/1",
    snapshotKey: "k",
  }

  it("links the report in report mode", () => {
    expect(
      describeReportLink({ ...parts, mode: "report" }),
    ).toBe(
      "[Open the full diff report](https://reports.example.test/k/index.html)",
    )
    expect(
      describeReportLink({
        ...parts,
        mode: "report",
        reportUrl: null,
      }),
    ).toContain("could not be determined")
  })

  it("names the key and links the run in run mode, never the report", () => {
    const line = describeReportLink({
      ...parts,
      mode: "run",
    })

    expect(line).toContain("`k`")
    expect(line).toContain(
      "(https://github.com/owner/app/actions/runs/1)",
    )
    expect(line).not.toContain("reports.example.test")
    expect(
      describeReportLink({
        ...parts,
        mode: "run",
        runUrl: null,
        snapshotKey: null,
      }),
    ).toBe(
      "The full diff report is on the private report host, which this repository does not link. See the job log.",
    )
  })

  it("points the status at the same place", () => {
    expect(
      selectTargetUrl({ ...parts, mode: "report" }),
    ).toBe(parts.reportUrl)
    expect(selectTargetUrl({ ...parts, mode: "run" })).toBe(
      parts.runUrl,
    )
  })
})

describe("reportStatus", () => {
  const privateHost = "reports.private.example.test"
  /** @type {string[]} */
  const temporaryDirs = []

  afterEach(async () => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
    await Promise.all(
      temporaryDirs
        .splice(0)
        .map((dir) =>
          rm(dir, { force: true, recursive: true }),
        ),
    )
  })

  /**
   * Run reportStatus against a stubbed API and return every request body.
   *
   * @param {Record<string, string>} extraEnvironment
   * @param {{ id: number, body: string }[]} [existingComments]
   */
  const runReport = async (
    extraEnvironment,
    existingComments = [],
  ) => {
    const dir = await mkdtemp(join(tmpdir(), "vrt-report-"))
    temporaryDirs.push(dir)
    const workingDir = join(dir, ".reg")
    await mkdir(workingDir)
    await writeFile(
      join(workingDir, "out.json"),
      JSON.stringify({
        deletedItems: [],
        failedItems: [],
        newItems: [],
        passedItems: ["a.png"],
      }),
    )
    const regOutput = join(dir, "reg-suit-output.txt")
    await writeFile(
      regOutput,
      [
        "[reg-suit] info The current snapshot key: 'abc123'",
        `[reg-suit] info Report URL: https://${privateHost}/abc123/index.html`,
      ].join("\n"),
    )

    /** @type {{ method: string, url: string, body: unknown }[]} */
    const requests = []
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url, init) => {
        requests.push({
          body: init?.body ? JSON.parse(init.body) : null,
          method: init?.method ?? "GET",
          url: String(url),
        })

        return new Response(
          init?.method === "GET"
            ? JSON.stringify(existingComments)
            : "{}",
          { status: 200 },
        )
      }),
    )
    vi.spyOn(console, "log").mockImplementation(() => {})

    const code = await reportStatus({
      GITHUB_API_URL: "https://api.github.com",
      GITHUB_REPOSITORY: "owner/app",
      GITHUB_RUN_ATTEMPT: "1",
      GITHUB_RUN_ID: "777",
      GITHUB_SERVER_URL: "https://github.com",
      GITHUB_TOKEN: "t",
      VRT_PR_NUMBER: "5",
      VRT_REG_OUTPUT: regOutput,
      VRT_REPORT_BASE_URL: `https://${privateHost}`,
      VRT_STATUS_SHA: "deadbeef",
      VRT_WORKING_DIR: workingDir,
      ...extraEnvironment,
    })

    return { code, requests }
  }

  it("keeps the report host out of a public GitHub repository's status and comment", async () => {
    const { code, requests } = await runReport({
      VRT_REPOSITORY_PRIVATE: "false",
    })

    expect(code).toBe(0)
    expect(JSON.stringify(requests)).not.toContain(
      privateHost,
    )

    expect(
      requests.find(({ url }) => url.includes("/statuses/"))
        ?.body,
    ).toMatchObject({
      target_url:
        "https://github.com/owner/app/actions/runs/777",
    })
    expect(
      requests.find(
        ({ method, url }) =>
          method === "POST" && url.endsWith("/5/comments"),
      )?.body,
    ).toMatchObject({
      body: expect.stringContaining(
        "Its snapshot key is `abc123`. [Open the CI run](https://github.com/owner/app/actions/runs/777).",
      ),
    })
  })

  it("treats a payload with no privacy flag as public", async () => {
    const { requests } = await runReport({})

    expect(JSON.stringify(requests)).not.toContain(
      privateHost,
    )
  })

  it("keeps a public push build's status clean", async () => {
    const { requests } = await runReport({
      VRT_PR_NUMBER: "",
      VRT_REPOSITORY_PRIVATE: "false",
    })

    expect(requests).toHaveLength(1)
    expect(requests[0]?.body).toMatchObject({
      target_url:
        "https://github.com/owner/app/actions/runs/777",
    })
    expect(JSON.stringify(requests)).not.toContain(
      privateHost,
    )
  })

  it("replaces an old comment that linked the report with a clean body", async () => {
    const { requests } = await runReport(
      { VRT_REPOSITORY_PRIVATE: "false" },
      [
        {
          body: `${commentMarker("vrt")}\n[Open the full diff report](https://${privateHost}/old/index.html)\n`,
          id: 99,
        },
      ],
    )
    const patch = requests.find(
      ({ method }) => method === "PATCH",
    )

    expect(patch?.url).toBe(
      "https://api.github.com/repos/owner/app/issues/comments/99",
    )
    expect(JSON.stringify(patch?.body)).not.toContain(
      privateHost,
    )
  })

  it("keeps the report link on Forgejo, with no privacy flag", async () => {
    const { requests } = await runReport({
      FORGEJO_SERVER_URL: "https://forge.example.test",
      GITHUB_API_URL: "https://forge.example.test/api/v1",
      GITHUB_SERVER_URL: "https://forge.example.test",
    })

    expect(
      requests.find(({ url }) => url.includes("/statuses/"))
        ?.body,
    ).toMatchObject({
      target_url: `https://${privateHost}/abc123/index.html`,
    })
  })

  it("links the run when a public GitHub caller asks for the report", async () => {
    const { requests } = await runReport({
      VRT_REPORT_LINK: "report",
      VRT_REPOSITORY_PRIVATE: "false",
    })

    expect(JSON.stringify(requests)).not.toContain(
      privateHost,
    )
  })

  it("links the report on a private GitHub repository", async () => {
    const { requests } = await runReport({
      VRT_REPOSITORY_PRIVATE: "true",
    })

    expect(
      requests.find(({ url }) => url.includes("/statuses/"))
        ?.body,
    ).toMatchObject({
      target_url: `https://${privateHost}/abc123/index.html`,
    })
  })
})

describe("Charcuterie's own vrtReportStatus.mjs", () => {
  const privateHost = "reports.private.example.test"

  /**
   * Run the script in a child process whose `fetch` records each request.
   *
   * @param {Record<string, string>} extraEnvironment
   */
  const runScript = async (extraEnvironment) => {
    const dir = await mkdtemp(
      join(tmpdir(), "vrt-docs-report-"),
    )

    try {
      await mkdir(join(dir, ".reg"))
      await writeFile(
        join(dir, ".reg", "out.json"),
        JSON.stringify({
          failedItems: [],
          passedItems: ["a"],
        }),
      )
      const requestsFile = join(dir, "requests.jsonl")
      const preload = join(dir, "stubFetch.mjs")
      await writeFile(
        preload,
        [
          'import { appendFileSync } from "node:fs"',
          "globalThis.fetch = async (url, init = {}) => {",
          "  appendFileSync(process.env.VRT_TEST_REQUESTS, JSON.stringify({ url: String(url), method: init.method, body: init.body ?? null }) + '\\n')",
          '  return new Response(init.method === "GET" ? "[]" : "{}", { status: 200 })',
          "}",
        ].join("\n"),
      )
      const script = new URL(
        "../../../docs/scripts/vrtReportStatus.mjs",
        import.meta.url,
      )

      execFileSync(
        process.execPath,
        ["--import", preload, fileURLToPath(script)],
        {
          cwd: dir,
          env: {
            GITHUB_REPOSITORY: "owner/charcuterie",
            GITHUB_RUN_ID: "888",
            GITHUB_SERVER_URL: "https://github.com",
            GITHUB_TOKEN: "t",
            PATH: process.env.PATH ?? "",
            VRT_PR_NUMBER: "9",
            VRT_REPORT_KEY: "abc123",
            VRT_REPORT_URL: `https://${privateHost}/abc123/index.html`,
            VRT_STATUS_SHA: "deadbeef",
            VRT_TEST_REQUESTS: requestsFile,
            ...extraEnvironment,
          },
          stdio: "pipe",
        },
      )

      return await readFile(requestsFile, "utf8")
    } finally {
      await rm(dir, { force: true, recursive: true })
    }
  }

  it("links the run and names the key on a public repository", async () => {
    const requests = await runScript({
      VRT_REPOSITORY_PRIVATE: "false",
    })

    expect(requests).not.toContain(privateHost)
    expect(requests).toContain(
      "https://github.com/owner/charcuterie/actions/runs/888",
    )
    expect(requests).toContain("abc123")
  })

  it("links the report on a private repository", async () => {
    const requests = await runScript({
      VRT_REPOSITORY_PRIVATE: "true",
    })

    expect(requests).toContain(privateHost)
  })
})

describe("FREEZE_MOTION_CSS", () => {
  it("is the same stylesheet storybook-config ships", async () => {
    // The capture runs from a bare checkout with no build, so it carries a
    // copy. This is what stops the copy drifting.
    const source = await readFile(
      new URL(
        "../../../storybook-config/src/testDeterminism.ts",
        import.meta.url,
      ),
      "utf8",
    )
    const original =
      /export const FREEZE_MOTION_CSS = `([^`]*)`/.exec(
        source,
      )

    expect(original?.[1]).toBe(FREEZE_MOTION_CSS)
  })
})
