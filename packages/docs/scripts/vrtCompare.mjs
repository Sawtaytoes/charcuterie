import {
  copyFile,
  cp,
  mkdir,
  readdir,
  readFile,
  rename,
  rm,
  writeFile,
} from "node:fs/promises"
import { createRequire } from "node:module"
import { dirname, join, relative, sep } from "node:path"
import {
  assertScreenshotBudget,
  exceedsScreenshotBudget,
  MAX_SCREENSHOT_PIXELS,
  readPngDimensions,
} from "@charcuterie/ci/vrt/screenshotBudget.js"

const require = createRequire(import.meta.url)
// Use the same processor as the pinned reg-suit CLI, with access to
// the downloaded files before it hands them to reg-cli's workers.
const { RegSuitCore } = createRequire(
  require.resolve("reg-suit/package.json"),
)("reg-suit-core")
const core = new RegSuitCore({
  configFileName: ".regconfig.json",
})
const { userDirs, workingDirs } = core.getDirectoryInfo()
const stagingDir = join(workingDirs.base, "budget-actual")
const actualImageName = (path) =>
  relative(userDirs.actualDir, path).split(sep).join("/")

const actualImages = (
  await readdir(userDirs.actualDir, {
    recursive: true,
    withFileTypes: true,
  })
)
  .filter(
    (entry) =>
      entry.isFile() && entry.name.endsWith(".png"),
  )
  .map((entry) =>
    actualImageName(join(entry.parentPath, entry.name)),
  )
  .sort()

for (const name of actualImages) {
  const dimensions = await readPngDimensions(
    join(userDirs.actualDir, name),
  )
  assertScreenshotBudget(name, dimensions)
}

// Fetch fills the expected directory without removing old files. Clear
// scratch data so retries and first baselines cannot compare stale files.
for (const path of [
  workingDirs.expectedDir,
  workingDirs.diffDir,
  stagingDir,
]) {
  await rm(path, { force: true, recursive: true })
}

const processor = core.createProcessor()
const selection = await processor.getExpectedKey()
const baseline = await processor.syncExpected(selection)
const oversized = new Map()

for (const name of actualImages) {
  const dimensions = await readPngDimensions(
    join(workingDirs.expectedDir, name),
  ).catch((error) => {
    if (error.code === "ENOENT") return null
    throw error
  })
  if (dimensions && exceedsScreenshotBudget(dimensions)) {
    oversized.set(name, dimensions)
  }
}

let comparison

if (oversized.size === 0) {
  comparison = await processor.compare(baseline)
} else {
  // reg-cli treats an unmatched image as new or deleted. Mask both
  // sides for comparison, leaving the source captures intact on failure.
  const maskedBaselines = []
  try {
    await cp(userDirs.actualDir, stagingDir, {
      filter: (path) =>
        !oversized.has(actualImageName(path)),
      recursive: true,
    })
    for (const name of oversized.keys()) {
      const path = join(workingDirs.expectedDir, name)
      await rename(path, `${path}.oversized`)
      maskedBaselines.push(path)
    }
    core.config.core.actualDir = stagingDir
    comparison = await core
      .createProcessor()
      .compare(baseline)
  } finally {
    for (const path of maskedBaselines) {
      await rename(`${path}.oversized`, path)
    }
    await rm(stagingDir, { force: true, recursive: true })
  }
}

if (oversized.size > 0) {
  const result = comparison.comparisonResult
  for (const name of oversized.keys()) {
    // reg-suit publishes from its working copy of actual, so put each
    // bounded image back before publishing or it cannot become a baseline.
    const destination = join(workingDirs.actualDir, name)
    await mkdir(dirname(destination), { recursive: true })
    await copyFile(
      join(userDirs.actualDir, name),
      destination,
    )
    result.actualItems.push(name)
    result.expectedItems.push(name)
    result.failedItems.push(name)
  }
  await writeFile(
    join(workingDirs.base, "out.json"),
    JSON.stringify(result),
  )

  // Keep these pairs outside reg-cli's viewer, which would decode the
  // old images in the browser. Link to the intact images for review.
  const rows = [...oversized].map(
    ([name, { width, height }]) => {
      const url = name
        .split("/")
        .map(encodeURIComponent)
        .join("/")
      const label = name
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;")
      console.log(
        `[vrt] Changed without pixel diff: ${name} (baseline ${width} × ${height})`,
      )
      return `<li><a href="actual/${url}">${label}</a> · <a href="expected/${url}">Original baseline</a> (${width} × ${height})</li>`
    },
  )
  const reportPath = join(workingDirs.base, "index.html")
  const report = await readFile(reportPath, "utf8")
  await writeFile(
    reportPath,
    report.replace(
      "<body>",
      `<body>
    <section aria-labelledby="oversized-baselines">
      <h2 id="oversized-baselines">${oversized.size} changed without pixel diff</h2>
      <p>These baselines exceed the ${MAX_SCREENSHOT_PIXELS}-pixel budget.</p>
      <ul>${rows.join("")}</ul>
    </section>`,
    ),
  )
}

const snapshot = await processor.getActualKey(comparison)
await processor.notify(await processor.publish(snapshot))
