#!/usr/bin/env node
/**
 * Shared visual-regression capture for built Storybooks.
 *
 * Serves each `storybook-static` directory, enumerates its `index.json`
 * (docs entries skipped), and screenshots every story — once per colour
 * scheme when the repo has a scheme global — into `$VRT_ACTUAL_DIR`.
 * reg-suit compares that directory against the baseline afterwards; this
 * script only produces pixels.
 *
 *   node storybookCapture.js packages/docs/storybook-static \
 *     --scheme-global scheme --schemes dark,light --scheme-attribute data-scheme
 *
 *   node storybookCapture.js web=packages/web/storybook-static \
 *     server=packages/server/storybook-static --clean
 *
 * Generalized from `packages/docs/scripts/vrtCapture.mjs`, and it keeps
 * that script's naming: a Storybook given without a prefix writes
 * `<story id>__<scheme>.png` at the top level, exactly as before.
 *
 * Determinism is the whole game for VRT flake: fixed viewport and scale,
 * reduced motion, animations, transitions and the caret frozen, the story's
 * play function finished, the network idle and `document.fonts.ready`
 * awaited so the real face is painted, also in the pages inside an
 * <iframe>.
 *
 * That last one bounds the PAINT, not its consequences. A face loaded with
 * `font-display: swap` lets a component lay out in the fallback, measure
 * itself, and lay out again in the real face — and anything it derived from
 * the first measurement is a race this script cannot wait out. Charcuterie's
 * `LogViewer` flaked on exactly that for a week. Waiting longer was measured
 * not to be the fix: the component has to survive the second layout.
 *
 * Options (flag, else environment variable):
 *   <prefix=path> ...     Storybooks            VRT_STORYBOOK_STATIC_DIRS (one per line)
 *   --out <dir>           actual directory      VRT_ACTUAL_DIR (default .vrt-actual)
 *   --scheme-global <g>   Storybook global      VRT_SCHEME_GLOBAL (default none)
 *   --schemes <a,b>       values of that global VRT_SCHEMES
 *   --scheme-attribute    <html> attribute the  VRT_SCHEME_ATTRIBUTE (default none)
 *                         preview stamps once the scheme lands; waited for
 *   --viewport <WxH>      page size             VRT_VIEWPORT (default 1280x800)
 *   --concurrency <n>     parallel pages        VRT_CONCURRENCY (default 4)
 *   --shots-per-page <n>  shots before a page   VRT_SHOTS_PER_PAGE (default 25;
 *                         is replaced by a      0 turns it off; a)
 *                         fresh one             crashed page is still
 *                                               replaced)
 *   --include <ids>       id substrings/globs   VRT_INCLUDE
 *   --exclude <ids>       id substrings/globs   VRT_EXCLUDE
 *   --limit <n>           stories per Storybook VRT_LIMIT (dry runs)
 *   --clean               empty the actual directory first
 */

import { createReadStream } from "node:fs"
import { mkdir, readFile, rm, stat } from "node:fs/promises"
import { createServer } from "node:http"
import {
  dirname,
  extname,
  join,
  resolve,
  sep,
} from "node:path"
import { fileURLToPath } from "node:url"

import {
  parseCaptureArguments,
  planShots,
  selectStoryIds,
  storyUrl,
} from "./captureOptions.js"
import { FREEZE_MOTION_CSS } from "./freezeMotion.js"
import {
  describeInnerPages,
  waitForInnerPages,
} from "./innerPages.js"
import {
  chooseSharedMemory,
  readAvailableSharedMemory,
} from "./sharedMemory.js"
import { drainShots } from "./shotPool.js"
import {
  describeStoryRender,
  waitForStoryRender,
} from "./storyRenderPhase.js"

const INNER_PAGE_RECHECK_MS = 5_000

/** @type {Record<string, string>} */
const MIME = {
  ".css": "text/css",
  ".gif": "image/gif",
  ".html": "text/html",
  ".ico": "image/x-icon",
  ".jpeg": "image/jpeg",
  ".jpg": "image/jpeg",
  ".js": "text/javascript",
  ".json": "application/json",
  ".map": "application/json",
  ".mjs": "text/javascript",
  ".mp4": "video/mp4",
  ".otf": "font/otf",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".ttf": "font/ttf",
  ".wasm": "application/wasm",
  ".webm": "video/webm",
  ".webp": "image/webp",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
}

/**
 * A static server for one `storybook-static` directory, bound to a free
 * loopback port. Refuses any path that resolves outside the directory.
 *
 * @param {string} staticDir
 * @returns {Promise<{ origin: string, close: () => void }>}
 */
const serveStatic = async (staticDir) => {
  const root = resolve(staticDir)

  const server = createServer(async (request, response) => {
    const url = new URL(
      request.url ?? "/",
      "http://localhost",
    )
    const path = resolve(
      root,
      `.${decodeURIComponent(url.pathname)}`,
    )

    try {
      if (
        path !== root &&
        !path.startsWith(`${root}${sep}`)
      ) {
        throw new Error("outside the static directory")
      }

      const target = (await stat(path)).isDirectory()
        ? join(path, "index.html")
        : path

      await stat(target)

      response.setHeader(
        "content-type",
        MIME[extname(target)] ?? "application/octet-stream",
      )

      createReadStream(target).pipe(response)
    } catch {
      response.statusCode = 404
      response.end("not found")
    }
  })

  await new Promise((onListening) => {
    server.listen(0, "127.0.0.1", () =>
      onListening(undefined),
    )
  })

  const address = server.address()

  if (address == null || typeof address === "string") {
    throw new Error("The static server has no port.")
  }

  return {
    close: () => server.close(),
    origin: `http://127.0.0.1:${address.port}`,
  }
}

/**
 * @param {string} staticDir
 */
const readStorybookIndex = async (staticDir) => {
  const indexPath = join(staticDir, "index.json")

  try {
    return JSON.parse(await readFile(indexPath, "utf8"))
  } catch (error) {
    throw new Error(
      `Cannot read ${indexPath}. Build the Storybook first (\`storybook build\`). ${String(error)}`,
    )
  }
}

/**
 * @param {string[]} argv
 * @param {Record<string, string | undefined>} env
 */
export const captureStorybooks = async (argv, env) => {
  const isClean = argv.includes("--clean")
  const options = parseCaptureArguments(
    argv.filter((arg) => arg !== "--clean"),
    env,
  )

  const catalogs = await Promise.all(
    options.sources.map(async (source) => {
      const storyIds = selectStoryIds(
        await readStorybookIndex(source.staticDir),
        {
          exclude: options.exclude,
          include: options.include,
        },
      )

      return {
        source,
        storyIds:
          options.limit > 0
            ? storyIds.slice(0, options.limit)
            : storyIds,
      }
    }),
  )

  const shots = planShots(catalogs, options.schemes)
  const actualDir = resolve(options.actualDir)

  if (isClean) {
    await rm(actualDir, { force: true, recursive: true })
  }

  await mkdir(actualDir, { recursive: true })

  for (const { source, storyIds } of catalogs) {
    console.log(
      `[vrt] ${source.prefix || "(no prefix)"}: ${storyIds.length} stories from ${source.staticDir}`,
    )
  }

  console.log(
    `[vrt] ${shots.length} shots, ${options.schemes.length} scheme pass(es), ` +
      `viewport ${options.viewport.width}x${options.viewport.height}, concurrency ${options.concurrency}, ` +
      `${options.shotsPerPage > 0 ? `a fresh page every ${options.shotsPerPage} shots` : "one page per worker"}`,
  )

  if (shots.length === 0) {
    // An empty capture is not "no changes". A stories glob that stopped
    // matching produces exactly this, and reg-suit would report every
    // baseline as deleted and stay green.
    throw new Error(
      "No stories matched. Check the Storybook build and the include/exclude filters.",
    )
  }

  // Imported here rather than at the top so the pure modules and their
  // tests never need a browser installed.
  const { chromium } = await import("playwright")

  // Playwright launches Chromium with its sandbox OFF unless asked
  // otherwise, and that default is kept on purpose: the job runs inside an
  // unprivileged container, where the sandbox's user namespaces are not
  // available, so turning it on fails to launch as a normal user just as
  // it always fails as root. It is stated here so nobody "hardens" it into
  // a broken capture.
  //
  // Shared memory goes to `/dev/shm` when the runner gives it room, not to
  // temp files on the runner's disk. See `sharedMemory.js`.
  const sharedMemory = chooseSharedMemory(
    await readAvailableSharedMemory(),
  )

  console.log(sharedMemory.message)

  // From here on, everything that is opened is closed again on every
  // path. A listening server keeps Node alive, so one left open would stop
  // a failed capture from exiting.
  // One server per directory: two prefixes may name the same Storybook,
  // and a second server under the same key would never be closed.
  const servers = new Map(
    await Promise.all(
      [
        ...new Set(
          options.sources.map((source) => source.staticDir),
        ),
      ].map(
        async (staticDir) =>
          /** @type {const} */ ([
            staticDir,
            await serveStatic(staticDir),
          ]),
      ),
    ),
  )

  const closeServers = () => {
    for (const server of servers.values()) {
      server.close()
    }
  }

  const browser = await chromium
    .launch({
      chromiumSandbox: false,
      ignoreDefaultArgs: sharedMemory.ignoreDefaultArgs,
    })
    .catch((error) => {
      closeServers()

      throw error
    })

  // A failure to close the browser is reported, never thrown: it would
  // replace the error that brought the run here, and skip the servers.
  const closeEverything = async () => {
    await browser.close().catch((error) => {
      console.warn(
        `[vrt] closing the browser failed: ${String(error).split("\n")[0]}`,
      )
    })

    closeServers()
  }

  /**
   * @param {import("playwright").Page} page
   * @param {import("./captureOptions.js").Shot} shot
   */
  const capture = async (page, shot) => {
    const server = servers.get(shot.staticDir)

    if (server == null) {
      throw new Error(`No server for ${shot.staticDir}.`)
    }

    await page.goto(
      storyUrl({
        origin: server.origin,
        scheme: shot.scheme,
        schemeGlobal: options.schemeGlobal,
        storyId: shot.storyId,
      }),
      { waitUntil: "load" },
    )

    // A preview applies the scheme in response to the global, not
    // synchronously on load. When it stamps an attribute on <html>, wait
    // for it so the seed scheme is never shot under the other global.
    // Best-effort: a specimen story that PINS its own scheme never matches,
    // and its render is still deterministic.
    if (
      options.schemeAttribute != null &&
      shot.scheme != null
    ) {
      await page
        .waitForFunction(
          ({ attribute, want }) =>
            document.documentElement.getAttribute(
              attribute,
            ) === want,
          {
            attribute: options.schemeAttribute,
            want: shot.scheme,
          },
          { timeout: 5_000 },
        )
        .catch(() => {})
    }

    await page.addStyleTag({ content: FREEZE_MOTION_CSS })

    await page.waitForFunction(
      () => {
        const root =
          document.querySelector("#storybook-root") ??
          document.querySelector("#root")

        return root != null && root.childElementCount > 0
      },
      undefined,
      { timeout: 15_000 },
    )

    // Storybook runs a story's play function after the root has children,
    // and a play can wait seconds for data a mock answers inside the page,
    // where the network wait below cannot see it. Shoot the state the play
    // ends in, never one partway through it. See `storyRenderPhase.js`.
    const storyRender = await waitForStoryRender({ page })

    describeStoryRender({
      env,
      fileName: shot.fileName,
      storyRender,
    }).forEach((line) => {
      console.warn(line)
    })

    await page.evaluate(() => document.fonts.ready)

    // A story that draws in an <iframe> has a page of its own in there, with
    // its own render and its own fonts. See `innerPages.js`.
    const unsettledUrls = await waitForInnerPages({ page })

    describeInnerPages({
      env,
      fileName: shot.fileName,
      unsettledUrls,
    }).forEach((line) => {
      console.warn(line)
    })

    // Let post-mount effects settle. `storybook-addon-pseudo-states`
    // applies its forced :hover/:focus classes a tick AFTER render, so a
    // shot taken the instant the root has children catches the forced
    // state on some runs and not on others. The network wait runs beside
    // it: a lazily loaded image or font must have arrived before the shot.
    await Promise.all([
      page.waitForLoadState("networkidle"),
      page.waitForTimeout(400),
    ])

    await page.evaluate(() => document.fonts.ready)
    // Once more, for what the settle loaded. The wait above has reported
    // a page that never settles, so this one is short.
    await waitForInnerPages({
      page,
      timeout: INNER_PAGE_RECHECK_MS,
    })

    const path = join(actualDir, shot.fileName)

    await mkdir(dirname(path), { recursive: true })

    const root = page
      .locator("#storybook-root, #root")
      .filter({ has: page.locator(":scope > *") })
      .first()
    const box = await root.boundingBox().catch(() => null)

    await (box != null && box.width > 0 && box.height > 0
      ? root
      : page
    ).screenshot({ animations: "disabled", path })
  }

  const contexts = await Promise.all(
    Array.from({ length: options.concurrency }, () =>
      browser.newContext({
        colorScheme: "no-preference",
        deviceScaleFactor: 1,
        reducedMotion: "reduce",
        viewport: options.viewport,
      }),
    ),
  ).catch(async (error) => {
    await closeEverything()

    throw error
  })

  /**
   * @param {number} workerIndex
   * @returns {Promise<import("./shotPool.js").PageLease<import("playwright").Page>>}
   */
  const openPage = async (workerIndex) => {
    const page = await contexts[workerIndex].newPage()
    let hasCrashed = false

    page.on("crash", () => {
      hasCrashed = true
    })

    return {
      close: () => page.close(),
      isUsable: () => !hasCrashed && !page.isClosed(),
      page,
    }
  }

  const { failures, pagesOpened } = await drainShots({
    capture,
    onFailure: ({ fileName, message }) => {
      console.warn(`[vrt] FAILED ${fileName}: ${message}`)
    },
    openPage,
    shots,
    shotsPerPage: options.shotsPerPage,
    workerCount: contexts.length,
  }).finally(closeEverything)

  console.log(
    `[vrt] wrote ${shots.length - failures.length}/${shots.length} shots to ${actualDir} with ${pagesOpened} page(s)`,
  )

  return { failures, shots }
}

const isMain =
  process.argv[1] != null &&
  resolve(process.argv[1]) ===
    fileURLToPath(import.meta.url)

if (isMain) {
  captureStorybooks(process.argv.slice(2), process.env)
    .then(({ failures }) => {
      if (failures.length > 0) {
        // A story that never rendered is a capture fault, not a visual
        // diff. Fail loudly so a broken build cannot pass as "no changes".
        console.error(
          `[vrt] ${failures.length} shot(s) failed to render`,
        )
        process.exitCode = 1
      }
    })
    .catch((error) => {
      console.error(
        `[vrt] ${error instanceof Error ? error.message : error}`,
      )
      process.exitCode = 1
    })
}
