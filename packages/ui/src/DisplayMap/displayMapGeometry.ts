import type { DisplayBounds } from "@charcuterie/logic"
import type { CSSProperties } from "react"

/** The smallest rectangle that holds every display. */
export const getArrangementBounds = (
  bounds: readonly DisplayBounds[],
): DisplayBounds => {
  if (bounds.length === 0) {
    return { height: 1, width: 1, x: 0, y: 0 }
  }

  const left = Math.min(...bounds.map((one) => one.x))
  const top = Math.min(...bounds.map((one) => one.y))

  return {
    height: Math.max(
      1,
      Math.max(...bounds.map((one) => one.y + one.height)) -
        top,
    ),
    width: Math.max(
      1,
      Math.max(...bounds.map((one) => one.x + one.width)) -
        left,
    ),
    x: left,
    y: top,
  }
}

const toPercent = (part: number, whole: number) =>
  `${(part / whole) * 100}%`

/**
 * Where one display sits, as a share of the whole arrangement.
 *
 * `left`, not `insetInlineStart`: a monitor on the person's left is
 * on their left in a right-to-left interface too.
 */
export const getDisplayStyle = ({
  arrangement,
  bounds,
}: {
  arrangement: DisplayBounds
  bounds: DisplayBounds
}): CSSProperties => ({
  height: toPercent(bounds.height, arrangement.height),
  left: toPercent(
    bounds.x - arrangement.x,
    arrangement.width,
  ),
  top: toPercent(
    bounds.y - arrangement.y,
    arrangement.height,
  ),
  width: toPercent(bounds.width, arrangement.width),
})
