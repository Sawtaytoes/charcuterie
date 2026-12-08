/**
 * Visual-regression capture. Renders every built Storybook story
 * twice — once per colour scheme — and writes a PNG per shot into
 * the reg-suit "actual" directory. reg-suit (`vrt:compare`) then
 * diffs those against the baseline pulled from S3 and
 * publishes the result; this script only produces pixels.
 *
 * Modelled on `m8Screenshots.mjs` (same static-serve + Playwright
 * idiom) but enumerates `storybook-static/index.json` instead of a
 * hand-list, and drives the scheme through Storybook's `scheme`
 * global — the same toolbar key `preview.tsx` reads to stamp
 * `data-scheme` on `<html>`. We wait for that attribute to actually
 * land before the shot, which closes the boot-time scheme flash the
 * smoke test documents.
 *
 * Determinism is the whole game for VRT flake: fixed viewport +
 * scale, reduced motion, animations/transitions/caret killed, and
 * `document.fonts.ready` awaited so Victor Mono is painted, not
 * falling back mid-shot.
 *
 * That last one bounds the *paint* and not the consequences. Every
 * shipped face is `font-display: swap`, so a component can be laid
 * out in the fallback, measure itself, and be re-laid-out in the real
 * face afterwards — and whatever it derived from the first
 * measurement is now a race this script cannot wait out. `LogViewer`
 * lost a pixel of scroll offset that way (to scroll anchoring, on the
 * relayout) and flaked here on one story for a week. Waiting longer
 * is not the fix and was measured not to be: the component has to
 * survive the second layout. Reach for that before any knob in here.
 *
 * Env knobs:
 *   VRT_OUT          actual dir           (default .vrt-actual)
 *   VRT_SCHEMES      comma list           (default "dark,light")
 *   VRT_LIMIT        cap story count      (dry runs; default all)
 *   VRT_ONLY         id substring filter  (flake triage; default all)
 *   VRT_CONCURRENCY  parallel pages       (default 4)
 *   VRT_SHOTS_PER_PAGE  shots before a page is replaced by a fresh one
 *                    (default 25; 0 keeps one page per worker, and a
 *                    crashed page is still replaced)
 *
 * The pages are the shared capture's pool, `drainShots` from
 * `packages/ci/src/vrt/shotPool.js`, which says why a page is replaced.
 */

import { createReadStream } from "node:fs"
import {
  mkdir,
  readFile,
  rm,
  stat,
  writeFile,
} from "node:fs/promises"
import { createServer } from "node:http"
import { extname, join, normalize } from "node:path"
import { parseShotsPerPage } from "@charcuterie/ci/vrt/captureOptions.js"
import {
  assertScreenshotBudget,
  pngDimensions,
  ScreenshotBudgetError,
} from "@charcuterie/ci/vrt/screenshotBudget.js"
import {
  chooseSharedMemory,
  readAvailableSharedMemory,
} from "@charcuterie/ci/vrt/sharedMemory.js"
import { drainShots } from "@charcuterie/ci/vrt/shotPool.js"
import { waitForStoryRender } from "@charcuterie/ci/vrt/storyRenderPhase.js"
import { FREEZE_MOTION_CSS } from "@charcuterie/storybook-config/testing"

import { chromium } from "playwright"

const STATIC_DIR = new URL(
  "../storybook-static/",
  import.meta.url,
).pathname

const OUT_DIR = new URL(
  `../${process.env.VRT_OUT ?? ".vrt-actual"}/`,
  import.meta.url,
).pathname

const SCHEMES = (process.env.VRT_SCHEMES ?? "dark,light")
  .split(",")
  .map((scheme) => scheme.trim())
  .filter(Boolean)

const LIMIT = Number(process.env.VRT_LIMIT ?? 0)
const CONCURRENCY = Math.max(
  1,
  Number(process.env.VRT_CONCURRENCY ?? 4),
)
const SHOTS_PER_PAGE = parseShotsPerPage(
  process.env.VRT_SHOTS_PER_PAGE,
)

const MIME = {
  ".css": "text/css",
  ".html": "text/html",
  ".js": "text/javascript",
  ".json": "application/json",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
}

const server = createServer(async (request, response) => {
  const url = new URL(request.url, "http://localhost")
  const path = join(
    STATIC_DIR,
    normalize(decodeURIComponent(url.pathname)),
  )

  try {
    if ((await stat(path)).isDirectory()) {
      throw new Error("dir")
    }

    response.setHeader(
      "content-type",
      MIME[extname(path)] ?? "application/octet-stream",
    )

    createReadStream(path).pipe(response)
  } catch {
    response.statusCode = 404
    response.end("not found")
  }
})

await new Promise((resolve) =>
  server.listen(0, "127.0.0.1", resolve),
)
const { port } = server.address()
const origin = `http://127.0.0.1:${port}`

const index = JSON.parse(
  await readFile(join(STATIC_DIR, "index.json"), "utf8"),
)

const stories = Object.values(
  index.entries ?? index.stories ?? {},
)
  .filter((entry) => entry.type === "story")
  .sort((first, second) =>
    first.id.localeCompare(second.id),
  )

/**
 * Flake triage, and the reason it earns its four lines.
 *
 * A story that "changed" between two branches has two possible
 * causes, and the full run cannot tell them apart: the component
 * really changed, or the shot list moved and the story is sensitive
 * to what ran before it on the same pooled page. Capturing the one
 * story on each side answers it in seconds instead of twice the
 * whole suite — and the answer is often the second cause. Adding a
 * single story ahead of `VirtualizedGrid` in the sort order moved
 * its rendered height by 58px with its own code untouched.
 */
const ONLY = process.env.VRT_ONLY

const filtered = ONLY
  ? stories.filter((entry) => entry.id.includes(ONLY))
  : stories

const selected =
  LIMIT > 0 ? filtered.slice(0, LIMIT) : filtered

// The whole job is one shot list — every (story, scheme) pair —
// drained by a fixed pool of pages so wall-clock is count/CONCURRENCY,
// not count. Independent stories, so parallel is safe.
const shots = selected.flatMap((story) =>
  SCHEMES.map((scheme) => ({
    fileName: `${story.id}__${scheme}.png`,
    id: story.id,
    isViewportCapture: story.tags?.includes("vrt:viewport"),
    scheme,
  })),
)

await rm(OUT_DIR, { force: true, recursive: true })
await mkdir(OUT_DIR, { recursive: true })

console.log(
  `[vrt] ${selected.length} stories x ${SCHEMES.length} schemes = ${shots.length} shots ` +
    `(concurrency ${CONCURRENCY}, ` +
    `${SHOTS_PER_PAGE > 0 ? `a fresh page every ${SHOTS_PER_PAGE} shots` : "one page per worker"})`,
)

// Shared memory goes to `/dev/shm` when the runner gives it room, not to
// temp files on the runner's disk. See `packages/ci/src/vrt/sharedMemory.js`.
const sharedMemory = chooseSharedMemory(
  await readAvailableSharedMemory(),
)

console.log(sharedMemory.message)

const browser = await chromium.launch({
  ignoreDefaultArgs: sharedMemory.ignoreDefaultArgs,
})

// Kill motion and the text caret everywhere, so a mid-animation
// frame or a blinking cursor can never be the pixel that differs.
//
// Shared with the `ui-dom` suite rather than spelled twice: this
// preamble was learned here, and `ui-dom` flaked for years without
// it. One definition is what stops the two drifting again.
const freezeStyle = FREEZE_MOTION_CSS

let largestCapture

const capture = async (
  page,
  { fileName, id, isViewportCapture, scheme },
) => {
  const target =
    `${origin}/iframe.html?viewMode=story` +
    `&id=${encodeURIComponent(id)}` +
    `&globals=${encodeURIComponent(`scheme:${scheme}`)}`

  await page.goto(target, { waitUntil: "load" })

  // The scheme is applied by preview.tsx's writer in response to the
  // global, not synchronously on load — wait for it to land on <html>
  // so we never shoot the seed scheme under a light global. Best-effort:
  // a few specimen stories (e.g. tokens-specimen--light) PIN their own
  // scheme and never match `want`. That's not a failure — the pinned
  // render is still deterministic — so fall through after a short wait
  // and shoot whatever scheme they fixed themselves to.
  await page
    .waitForFunction(
      (want) =>
        document.documentElement.getAttribute(
          "data-scheme",
        ) === want,
      scheme,
      { timeout: 5_000 },
    )
    .catch(() => {})

  await page.addStyleTag({ content: freezeStyle })

  await page.waitForFunction(
    () => {
      const root = document.querySelector("#storybook-root")

      return root != null && root.childElementCount > 0
    },
    undefined,
    { timeout: 15_000 },
  )

  // Shoot the state a story's play function ends in, never one partway
  // through it: Storybook starts the play after the root has children.
  // The shared capture waits the same way; see
  // `@charcuterie/ci/vrt/storyRenderPhase.js`.
  const storyRender = await waitForStoryRender({ page })

  if (!storyRender.isSettled) {
    console.warn(
      `[vrt] ${fileName}: the story was still "${storyRender.phase ?? "unknown"}" when the wait for its play function ended; shooting it as it is.`,
    )
  }

  await page.evaluate(() => document.fonts.ready)

  // Let post-mount effects settle before the shot. `storybook-addon-pseudo-states`
  // applies forced :hover/:focus/:active classes a tick AFTER render, so shooting
  // the instant the root has children catches the un-forced state on some runs and
  // the forced one on others — a real flake seen on `*--all-states` stories. A
  // short settle closes that window (transitions are already snapped to their end
  // state by `animations: "disabled"` below, so this is about class application,
  // not motion).
  await page.waitForTimeout(400)

  const root = page.locator("#storybook-root")
  const box = isViewportCapture
    ? null
    : await root.boundingBox()
  const hasRootBox =
    box != null && box.width > 0 && box.height > 0
  const dimensions = hasRootBox
    ? {
        width:
          Math.ceil(box.x + box.width) - Math.floor(box.x),
        height:
          Math.ceil(box.y + box.height) - Math.floor(box.y),
      }
    : page.viewportSize()

  // Reject a large canvas before Chromium allocates the screenshot.
  assertScreenshotBudget(fileName, dimensions)
  const png = await (hasRootBox ? root : page).screenshot({
    animations: "disabled",
  })
  // Layout can change between measuring the box and taking the shot.
  const { width, height } = pngDimensions(png, fileName)
  assertScreenshotBudget(fileName, { width, height })
  await writeFile(join(OUT_DIR, fileName), png)

  const pixels = width * height
  if (!largestCapture || pixels > largestCapture.pixels) {
    largestCapture = { fileName, height, pixels, width }
  }
}

const contexts = await Promise.all(
  Array.from({ length: CONCURRENCY }, () =>
    browser.newContext({
      colorScheme: "no-preference",
      deviceScaleFactor: 1,
      reducedMotion: "reduce",
      viewport: { height: 900, width: 1280 },
    }),
  ),
)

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

// Closed once, by whichever comes first: the end of the run, or a stop.
// A failure to close is reported and fails the job, but never replaces the
// error that ended the run.
let browserClosing

const closeBrowser = () => {
  browserClosing ??= browser.close().catch((error) => {
    console.error(
      `[vrt] closing the browser failed: ${String(error).split("\n")[0]}`,
    )
    process.exitCode = 1
  })

  return browserClosing
}

// How long a stopped run may take to settle before the process exits anyway,
// and how long that exit then waits for its own message to be written.
const STOP_DEADLINE_MS = 60_000
const EXIT_FLUSH_MS = 5_000

// The error that stopped the run, once it has been reported.
let stoppedWith

// The moment the run stops: report the error and fail the job first, then
// close the browser, which ends the shots still in flight. A shot on
// another page can wait on `document.fonts.ready` with no timeout, so
// without the close the run would never settle. And if the close itself
// fails or hangs, the deadline still ends the process with code 1. That
// guarantee assumes stderr is a pipe or a file, as in CI: a write to a
// paused terminal blocks the whole process, and no timer can run.
const stopRun = (error) => {
  stoppedWith = error
  console.error(
    `[vrt] stopping: ${error instanceof Error ? error.message : error}`,
  )
  process.exitCode = 1

  setTimeout(() => {
    // Exit once the message is written, or after EXIT_FLUSH_MS if stderr
    // cannot take it, so a stuck reader cannot hold the job either.
    const exit = () => process.exit(1)

    setTimeout(exit, EXIT_FLUSH_MS)
    process.stderr.write(
      `[vrt] the process is still running ${STOP_DEADLINE_MS / 1000} s after the run stopped; exiting.\n`,
      exit,
    )
  }, STOP_DEADLINE_MS).unref()

  return closeBrowser()
}

// A screenshot over the budget stops the run rather than failing one shot:
// it is the one error that says the runner itself is at risk. The stopping
// error was already reported by `stopRun`, with exit code 1, so it is not
// rethrown to be printed a second time.
const result = await drainShots({
  capture,
  isRunStoppingError: (error) =>
    error instanceof ScreenshotBudgetError,
  onFailure: ({ fileName, message }) => {
    console.warn(`[vrt] FAILED ${fileName}: ${message}`)
  },
  onStop: stopRun,
  openPage,
  shots,
  shotsPerPage: SHOTS_PER_PAGE,
  workerCount: contexts.length,
})
  .finally(async () => {
    await closeBrowser()
    server.close()
  })
  .catch((error) => {
    if (
      stoppedWith !== undefined &&
      error === stoppedWith
    ) {
      return null
    }

    throw error
  })

if (result != null) {
  const { failures, pagesOpened } = result

  console.log(
    `[vrt] wrote ${shots.length - failures.length}/${shots.length} shots to ${OUT_DIR} with ${pagesOpened} page(s)`,
  )

  if (largestCapture) {
    const { fileName, height, pixels, width } =
      largestCapture
    console.log(
      `[vrt] largest capture: ${fileName} (${width} × ${height}, ${pixels} pixels)`,
    )
  }

  if (failures.length > 0) {
    // A story that never rendered is a capture bug, not a visual diff —
    // fail loudly so a broken build can't masquerade as "no changes".
    console.error(
      `[vrt] ${failures.length} shot(s) failed to render`,
    )
    process.exitCode = 1
  }
}
