import type { ReactNode } from "react"
import {
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
} from "react"

import { toClassName } from "../toClassName.ts"

export type DisplayMapFaceProps = {
  detail?: string
  name: string
  position: string
  status?: string
}

/** What a monitor has room for: nothing, its position, or every line. */
type Room = "everything" | "nothing" | "position"

// A name is cut short, so it needs a width worth reading, not its own.
const EXTRA_LINE_MIN_EMS = 6

const EXTRA_LINE_CLASS =
  "max-w-full shrink-0 truncate text-content-secondary text-xs"

const toPixels = (value: string) =>
  Number.parseFloat(value) || 0

const measureRoom = ({
  extraLineCount,
  line,
  tile,
}: {
  extraLineCount: number
  line: HTMLElement
  tile: HTMLElement
}): Room => {
  const tileStyle = getComputedStyle(tile)
  const lineStyle = getComputedStyle(line)
  const width =
    tile.clientWidth -
    toPixels(tileStyle.paddingLeft) -
    toPixels(tileStyle.paddingRight)
  const height =
    tile.clientHeight -
    toPixels(tileStyle.paddingTop) -
    toPixels(tileStyle.paddingBottom)

  // The line wraps at the tile's width, so it is wider than itself only
  // when one of its words is.
  if (
    line.scrollWidth > line.clientWidth ||
    line.offsetHeight > height
  ) {
    return "nothing"
  }

  // `normal` has no pixels.
  const extraLineHeight =
    (toPixels(tileStyle.lineHeight) ||
      1.5 * toPixels(tileStyle.fontSize)) +
    toPixels(tileStyle.rowGap)

  return width >=
    EXTRA_LINE_MIN_EMS * toPixels(lineStyle.fontSize) &&
    height >=
      line.offsetHeight + extraLineCount * extraLineHeight
    ? "everything"
    : "position"
}

/**
 * What one monitor says. A small monitor has room for its position
 * only, so its name and status leave the picture there and stay in
 * its accessible name. One too small for its position is drawn blank.
 * The tile's `title` shows everything to a pointer.
 *
 * It measures the words instead of comparing the tile with a fixed
 * size: "Left" fits where "Bottom right" does not, and the text's size
 * follows the density and the font.
 */
export const DisplayMapFace = ({
  detail,
  name,
  position,
  status,
}: DisplayMapFaceProps): ReactNode => {
  const lineRef = useRef<HTMLSpanElement>(null)
  const [room, setRoom] = useState<Room>("position")
  const extraLineCount = status ? 2 : 1

  const measure = useCallback(() => {
    const line = lineRef.current
    const tile = line?.parentElement

    if (line && tile) {
      setRoom(measureRoom({ extraLineCount, line, tile }))
    }
  }, [extraLineCount])

  // After every render: other words can need other room in a line of the
  // same size, and no observer reports that.
  useLayoutEffect(measure)

  useLayoutEffect(() => {
    const line = lineRef.current
    const tile = line?.parentElement

    if (!line || !tile) {
      return undefined
    }

    // The line changes size without the tile when the font or the
    // density does.
    const observer = new ResizeObserver(measure)

    observer.observe(tile)
    observer.observe(line)
    // Some test environments have no fonts, or only `ready`.
    document.fonts?.addEventListener?.(
      "loadingdone",
      measure,
    )

    return () => {
      observer.disconnect()
      document.fonts?.removeEventListener?.(
        "loadingdone",
        measure,
      )
    }
  }, [measure])

  const extraLineClass =
    room === "everything" ? EXTRA_LINE_CLASS : "sr-only"

  return (
    <>
      <span
        className={toClassName(
          "max-w-full shrink-0 font-semibold text-content-primary text-xs leading-none text-balance",
          // Still laid out, so it can be measured again, and clipped,
          // so it never makes the map or its page scroll.
          room === "nothing"
            ? "overflow-x-clip text-ellipsis opacity-0"
            : undefined,
        )}
        ref={lineRef}
      >
        {position}
      </span>
      <span className={extraLineClass}>{name}</span>
      {detail ? (
        <span className="sr-only">{detail}</span>
      ) : null}
      {status ? (
        <span className={extraLineClass}>{status}</span>
      ) : null}
    </>
  )
}
