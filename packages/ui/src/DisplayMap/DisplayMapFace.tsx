import type { ReactNode } from "react"

export type DisplayMapFaceProps = {
  detail?: string
  name: string
  position: string
  status?: string
}

// Shown only where the monitor is large enough for all three lines.
const EXTRA_LINE_CLASS =
  "sr-only [@container_(min-width:7rem)_and_(min-height:4rem)]:not-sr-only [@container_(min-width:7rem)_and_(min-height:4rem)]:max-w-full [@container_(min-width:7rem)_and_(min-height:4rem)]:truncate shrink-0 text-content-secondary text-xs"

/**
 * What one monitor says. A small monitor has room for its position
 * only, so its name and status leave the picture there and stay in
 * its accessible name. That needs the height as well as the width: an
 * ultrawide monitor is wide long before it is tall.
 *
 * A monitor too small for any words is drawn blank: too narrow for
 * one word, too short for one line, or too narrow for its words on
 * one line and too short for two. The tile's `title` shows everything
 * to a pointer.
 */
export const DisplayMapFace = ({
  detail,
  name,
  position,
  status,
}: DisplayMapFaceProps): ReactNode => (
  <>
    <span className="[@container_(max-width:3rem)_or_(max-height:1.25rem)_or_((max-width:6.5rem)_and_(max-height:2.25rem))]:sr-only max-w-full shrink-0 font-semibold text-content-primary text-xs leading-none text-balance">
      {position}
    </span>
    <span className={EXTRA_LINE_CLASS}>{name}</span>
    {detail ? (
      <span className="sr-only">{detail}</span>
    ) : null}
    {status ? (
      <span className={EXTRA_LINE_CLASS}>{status}</span>
    ) : null}
  </>
)
