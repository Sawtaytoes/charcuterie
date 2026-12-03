import { open } from "node:fs/promises"

export const MAX_SCREENSHOT_PIXELS = 10_000_000

const PNG_SIGNATURE = Buffer.from([
  137, 80, 78, 71, 13, 10, 26, 10,
])

/** Read the PNG signature and IHDR dimensions without decoding pixels. */
export const pngDimensions = (header, name) => {
  const hasDimensions =
    header.length >= 24 &&
    header.subarray(0, 8).equals(PNG_SIGNATURE) &&
    header.readUInt32BE(8) === 13 &&
    header.toString("ascii", 12, 16) === "IHDR"

  if (!hasDimensions) {
    throw new Error(`[vrt] Invalid PNG header for ${name}`)
  }

  const width = header.readUInt32BE(16)
  const height = header.readUInt32BE(20)

  if (width === 0 || height === 0) {
    throw new Error(
      `[vrt] Invalid PNG dimensions for ${name}`,
    )
  }

  return { width, height }
}

export const readPngDimensions = async (path) => {
  const file = await open(path, "r")

  try {
    const header = Buffer.alloc(24)
    const { bytesRead } = await file.read(header)

    return pngDimensions(
      header.subarray(0, bytesRead),
      path,
    )
  } finally {
    await file.close()
  }
}

export class ScreenshotBudgetError extends Error {}

export const exceedsScreenshotBudget = ({
  width,
  height,
}) => width * height > MAX_SCREENSHOT_PIXELS

export const assertScreenshotBudget = (
  name,
  dimensions,
) => {
  if (!exceedsScreenshotBudget(dimensions)) return

  const { width, height } = dimensions

  throw new ScreenshotBudgetError(
    `[vrt] ${name} is ${width} × ${height} pixels (${width * height} total), above the ${MAX_SCREENSHOT_PIXELS}-pixel budget. Bound the story's scroll region or capture its viewport.`,
  )
}
