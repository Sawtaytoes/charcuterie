import type { ReactNode } from "react"

export type DisplayMapFaceProps = {
  detail?: string
  name: string
  position: string
  status?: string
}

// Shown only where the monitor is large enough for all three lines.
const EXTRA_LINE_CLASS =
  "sr-only [@container_(min-width:8em)_and_(min-height:4.25em)]:not-sr-only [@container_(min-width:8em)_and_(min-height:4.25em)]:max-w-full [@container_(min-width:8em)_and_(min-height:4.25em)]:truncate shrink-0 text-content-secondary text-xs"

/**
 * What one monitor says. A small monitor has room for its position
 * only, so its name and status leave the picture there and stay in
 * its accessible name. That needs the height as well as the width: an
 * ultrawide monitor is wide long before it is tall.
 *
 * A monitor too small for any words is drawn blank: too narrow for
 * one word, or too short for the lines its words wrap to at that
 * width. The tile's `title` shows everything to a pointer.
 *
 * The limits are in `em`, which a container query reads from the tile.
 * The tile has the words' own size (`text-xs`), so the limits follow
 * the text when a larger density makes it larger.
 */
export const DisplayMapFace = ({
  detail,
  name,
  position,
  status,
}: DisplayMapFaceProps): ReactNode => (
  <>
    <span className="[@container_(max-width:4em)_or_(max-height:1.25em)_or_((max-width:8em)_and_(max-height:2.25em))_or_((max-width:5em)_and_(max-height:3.25em))]:sr-only max-w-full shrink-0 font-semibold text-content-primary text-xs leading-none text-balance">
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
