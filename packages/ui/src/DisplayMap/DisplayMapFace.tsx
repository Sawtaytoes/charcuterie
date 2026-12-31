import type { ReactNode } from "react"

export type DisplayMapFaceProps = {
  detail?: string
  name: string
  position: string
  status?: ReactNode
}

/**
 * What one monitor says. A small monitor has room for its position
 * only, so its name and status leave the picture there and stay in
 * its accessible name. That needs the height as well as the width: an
 * ultrawide monitor is wide long before it is tall. A monitor too
 * small for any words is drawn blank. The tile's `title` shows
 * everything to a pointer.
 */
export const DisplayMapFace = ({
  detail,
  name,
  position,
  status,
}: DisplayMapFaceProps): ReactNode => (
  <>
    <span className="[@container_(max-width:3rem)_and_(max-height:2rem)]:sr-only max-w-full font-semibold text-content-primary text-xs leading-none text-balance">
      {position}
    </span>
    <span className="sr-only [@container_(min-width:7rem)_and_(min-height:4rem)]:not-sr-only [@container_(min-width:7rem)_and_(min-height:4rem)]:max-w-full [@container_(min-width:7rem)_and_(min-height:4rem)]:truncate text-content-secondary text-xs">
      {name}
    </span>
    {detail === undefined ? null : (
      <span className="sr-only">{detail}</span>
    )}
    {status === undefined ? null : (
      <span className="sr-only [@container_(min-width:7rem)_and_(min-height:4rem)]:not-sr-only [@container_(min-width:7rem)_and_(min-height:4rem)]:max-w-full text-content-secondary text-xs">
        {status}
      </span>
    )}
  </>
)
