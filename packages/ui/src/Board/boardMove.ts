/**
 * Everything about a board move that is arithmetic rather than
 * React — so it can be tested in Node, exhaustively, without a
 * browser and without a pointer.
 *
 * That split is not tidiness. The pointer path is the one part of
 * this component a test cannot drive convincingly: `userEvent` can
 * dispatch `pointermove`, but it cannot lay anything out, so every
 * rectangle it would reason about is `0x0` in a test environment
 * that has not painted. Pulling the geometry out means the *rule* —
 * which lane, which index, what happens on a tie — is red/green in
 * Node, and the browser test is left proving only the wiring.
 */

/**
 * A lane as the drop calculation sees it: a box, a key, and the
 * boxes of the cards inside it.
 *
 * Deliberately plain data rather than elements. `chooseDropTarget`
 * never touches the DOM, which is why it can be called with
 * fixtures.
 */
export type BoardDropLane = {
  cardRects: readonly BoardRect[]
  /**
   * The cards wrap into rows, as in a multi-column CSS grid, so the
   * drop index follows reading order through the rows rather than
   * the cards' vertical midpoints alone. Absent is a single column,
   * which is every lane `Board` draws.
   */
  isGrid?: boolean
  /**
   * The lane reads right to left, so a row's first card is its
   * rightmost one. Read only when `isGrid` is set: a single column
   * has no inline order to reverse.
   */
  isRightToLeft?: boolean
  key: string
  rect: BoardRect
}

export type BoardPoint = {
  x: number
  y: number
}

/**
 * The subset of `DOMRect` this needs. Named rather than reusing
 * `DOMRect`, because `DOMRect` is a browser global and this module
 * is imported by the Node test project.
 */
export type BoardRect = {
  height: number
  left: number
  top: number
  width: number
}

export type BoardDropTarget = {
  index: number
  laneKey: string
}

/**
 * `left`/`top` rather than `insetInlineStart`, and that is not a
 * violation of the logical-properties rule.
 *
 * The rule is scoped to `className` literals, because a Tailwind
 * utility is a *style* and a style has a writing direction.
 * `getBoundingClientRect()` returns physical pixels in the
 * viewport's own coordinate space; there is no logical version of it
 * to prefer, and inventing one here would mean re-deriving a number
 * the browser already gave us. The lint rule carves this out
 * explicitly.
 */
const getIsPointInside = (
  rect: BoardRect,
  point: BoardPoint,
): boolean =>
  point.x >= rect.left &&
  point.x <= rect.left + rect.width &&
  point.y >= rect.top &&
  point.y <= rect.top + rect.height

/**
 * How far a point is from a rectangle, zero when it is inside.
 *
 * Used only as a fallback, and the fallback is the reason a drag
 * feels finished rather than cancelled: a pointer released two
 * pixels past a lane's edge is a drop *on that lane* as far as the
 * person doing it is concerned, and returning `null` there is how a
 * board earns "it just puts the card back sometimes".
 */
const getDistanceToRect = (
  rect: BoardRect,
  point: BoardPoint,
): number => {
  const dx = Math.max(
    rect.left - point.x,
    0,
    point.x - (rect.left + rect.width),
  )

  const dy = Math.max(
    rect.top - point.y,
    0,
    point.y - (rect.top + rect.height),
  )

  return Math.sqrt(dx * dx + dy * dy)
}

/**
 * Where in a lane a point lands: the number of cards whose midpoint
 * is above it.
 *
 * Midpoints rather than edges, so the insertion flips when the
 * pointer passes the *centre* of a card. Against edges, the top
 * half of every card is a dead zone that means "same place you
 * already were", and the indicator stutters.
 */
export const chooseDropIndex = (
  cardRects: readonly BoardRect[],
  point: BoardPoint,
): number =>
  cardRects.filter(
    (rect) => point.y > rect.top + rect.height / 2,
  ).length

/**
 * One wrapped row of a grid: the index of its first card, and the
 * rectangles of the cards in it, in reading order.
 */
export type BoardGridRow = {
  /** The lowest edge of any card in the row. */
  bottom: number
  rects: readonly BoardRect[]
  startIndex: number
  /** The highest edge of any card in the row. */
  top: number
}

/**
 * The rows a grid's cards have wrapped into, in reading order.
 *
 * The cards arrive in DOM order, which is reading order for a grid
 * that auto-places them, so a row is a run of consecutive cards. A
 * card joins the row so far when it overlaps that row vertically, and
 * starts a new one when its top is at or below the row's bottom.
 * Overlap rather than an equal `top`, so cards of different heights
 * are one row however they are aligned: to the start, the centre, or
 * the end, and with the tall card first or last.
 *
 * It reads auto-placed cards that flow by row and span one cell each.
 * A card spanning two rows, or `grid-auto-flow: dense`, puts cards out
 * of reading order on screen, and those grids are not supported.
 */
export const groupIntoRows = (
  cardRects: readonly BoardRect[],
): BoardGridRow[] =>
  cardRects.reduce<
    (BoardGridRow & { rects: BoardRect[] })[]
  >((rows, rect, index) => {
    const row = rows.at(-1)

    const bottom = rect.top + rect.height

    // Half a pixel of slack, so a row gap of zero, measured in
    // fractional pixels, still starts a new row.
    if (row && rect.top < row.bottom - 0.5) {
      row.rects.push(rect)

      row.bottom = Math.max(row.bottom, bottom)

      row.top = Math.min(row.top, rect.top)

      return rows
    }

    rows.push({
      bottom,
      rects: [rect],
      startIndex: index,
      top: rect.top,
    })

    return rows
  }, [])

/**
 * The row and slot a point lands on in a grid.
 *
 * `rowIndex` is returned with `index` because the two ends of a
 * wrap are the same index and are not the same place: "after the
 * last card of row one" and "before the first card of row two" both
 * insert at the same position, and the indicator belongs in the row
 * the pointer is over.
 */
export type BoardGridSlot = {
  index: number
  rowIndex: number
}

/**
 * Whether a grid currently has at least one row with more than one
 * card. A responsive grid that has wrapped down to one column on a
 * narrow screen is visually a vertical stack: choosing slots by
 * horizontal midpoint would require dragging sideways across a card
 * to move it up or down, and a grip on the right edge would never
 * drop before the card above it when dragged straight up.
 */
export const getIsMultiColumnGrid = (
  cardRects: readonly BoardRect[],
): boolean =>
  groupIntoRows(cardRects).some(
    (row) => row.rects.length > 1,
  )

/**
 * Where in a grid a point lands.
 *
 * The row first, by the pointer's height: each row owns its own
 * band, and the gap between two rows is split at its middle. Above
 * the first row is the first row, below the last is the last. Then
 * the slot within that row, by the same midpoint rule as a single
 * column, turned on its side: the number of the row's cards whose
 * horizontal midpoint the pointer has passed in reading direction.
 */
export const chooseGridSlot = (
  cardRects: readonly BoardRect[],
  point: BoardPoint,
  isRightToLeft = false,
): BoardGridSlot => {
  const rows = groupIntoRows(cardRects)

  const rowIndex = rows.filter((row, index) => {
    const next = rows[index + 1]

    return (
      next !== undefined &&
      point.y > (row.bottom + next.top) / 2
    )
  }).length

  const row = rows[rowIndex]

  if (!row) {
    return { index: 0, rowIndex: 0 }
  }

  const passed = row.rects.filter((rect) => {
    const middle = rect.left + rect.width / 2

    return isRightToLeft
      ? point.x < middle
      : point.x > middle
  }).length

  return { index: row.startIndex + passed, rowIndex }
}

/**
 * Where a grid's drop indicator goes: a bar standing in the gap
 * beside the slot, as tall as the row it is in.
 *
 * Every number is in the lane's own box: `blockOffset` from its top
 * edge, and `inlineOffset` from its inline-start edge — the left in
 * a left-to-right lane, the right in a right-to-left one — so a host
 * positions the bar with `inset-block-start` and `inset-inline-start`
 * and never asks which way the text runs.
 *
 * The bar sits halfway across the gap between two cards. At either
 * end of a row there is no second card, so it sits half a column gap
 * outside the card it is beside, which is where the gap would be, and
 * never outside the lane.
 */
export type BoardGridIndicator = {
  blockOffset: number
  blockSize: number
  inlineOffset: number
}

export const getGridIndicator = (
  {
    cardRects,
    columnGap,
    isRightToLeft = false,
    rect: laneRect,
  }: Pick<
    BoardDropLane,
    "cardRects" | "isRightToLeft" | "rect"
  > & {
    columnGap: number
  },
  slot: BoardGridSlot,
): BoardGridIndicator => {
  const row = groupIntoRows(cardRects)[slot.rowIndex]

  if (!row) {
    return { blockOffset: 0, blockSize: 0, inlineOffset: 0 }
  }

  const laneStart = isRightToLeft
    ? laneRect.left + laneRect.width
    : laneRect.left

  // Distances along the reading direction, from the lane's
  // inline-start edge.
  const getStart = (rect: BoardRect) =>
    isRightToLeft
      ? laneStart - (rect.left + rect.width)
      : rect.left - laneStart

  const getEnd = (rect: BoardRect) =>
    isRightToLeft
      ? laneStart - rect.left
      : rect.left + rect.width - laneStart

  const previous =
    row.rects[slot.index - row.startIndex - 1]

  const next = row.rects[slot.index - row.startIndex]

  const gapOffset =
    previous && next
      ? (getEnd(previous) + getStart(next)) / 2
      : previous
        ? getEnd(previous) + columnGap / 2
        : next
          ? getStart(next) - columnGap / 2
          : 0

  // Kept inside the lane, so a host grid that clips its overflow
  // still shows the bar at either end of a row.
  const inlineOffset = Math.min(
    Math.max(gapOffset, 0),
    laneRect.width,
  )

  return {
    blockOffset: row.top - laneRect.top,
    blockSize: row.bottom - row.top,
    inlineOffset,
  }
}

/**
 * The lane and index a pointer is currently over.
 *
 * Hit test first, nearest-lane second, and `null` only when there
 * are no lanes at all — a drag that started has to end somewhere.
 */
export const chooseDropTarget = (
  lanes: readonly BoardDropLane[],
  point: BoardPoint,
): BoardDropTarget | null => {
  if (lanes.length === 0) {
    return null
  }

  const hitLane = lanes.find((lane) =>
    getIsPointInside(lane.rect, point),
  )

  const lane =
    hitLane ??
    lanes.reduce((nearest, candidate) =>
      getDistanceToRect(candidate.rect, point) <
      getDistanceToRect(nearest.rect, point)
        ? candidate
        : nearest,
    )

  return {
    index:
      lane.isGrid && getIsMultiColumnGrid(lane.cardRects)
        ? chooseGridSlot(
            lane.cardRects,
            point,
            lane.isRightToLeft,
          ).index
        : chooseDropIndex(lane.cardRects, point),
    laneKey: lane.key,
  }
}

/**
 * Whether a move would actually change anything.
 *
 * The subtle half is `toIndex`. Taking a card out of its own lane
 * shifts every card below it up by one, so "drop it back where it
 * was" arrives as both `fromIndex` and `fromIndex + 1` depending on
 * which side of its own midpoint the pointer ended on. Both are
 * no-ops, and a board that fires `onMove` for them makes a consumer
 * re-render — and, if the consumer is optimistic, flash — for a
 * drag that went nowhere.
 */
export const getIsMoveMeaningful = ({
  fromIndex,
  fromLaneKey,
  toIndex,
  toLaneKey,
}: {
  fromIndex: number
  fromLaneKey: string
  toIndex: number
  toLaneKey: string
}): boolean =>
  fromLaneKey !== toLaneKey ||
  (toIndex !== fromIndex && toIndex !== fromIndex + 1)

/**
 * Where a card ends up once it has been removed from its old
 * position.
 *
 * A within-lane move is quoted against the list *including* the
 * card being moved — that is what the pointer was over — but a
 * consumer splicing an array removes it first, so every index below
 * the origin is one too high. Folding that here means the consumer's
 * handler is `splice(from, 1)` then `splice(to, 0, item)` with no
 * arithmetic of its own, which is the version nobody gets wrong.
 */
export const toSettledIndex = ({
  fromIndex,
  fromLaneKey,
  toIndex,
  toLaneKey,
}: {
  fromIndex: number
  fromLaneKey: string
  toIndex: number
  toLaneKey: string
}): number =>
  fromLaneKey === toLaneKey && toIndex > fromIndex
    ? toIndex - 1
    : toIndex

/**
 * What the live region says after a move.
 *
 * A sentence rather than a status word, and it names the
 * **destination position** as well as the lane, because "moved to In
 * Progress" leaves a screen-reader user with no idea whether the
 * card went to the top of the lane or the bottom of thirty. That is
 * the single piece of feedback a sighted user gets for free from
 * watching the card land, and it is the one every drag-and-drop
 * implementation forgets to say out loud.
 *
 * One-based, because it is read to a person.
 */
export const describeMove = ({
  index,
  laneLabel,
  laneSize,
  title,
}: {
  index: number
  laneLabel: string
  laneSize: number
  title: string
}): string =>
  `Moved ${title} to ${laneLabel}, position ${index + 1} of ${laneSize}.`
