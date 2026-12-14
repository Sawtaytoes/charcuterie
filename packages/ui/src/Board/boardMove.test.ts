import { expect, test } from "vitest"

import type {
  BoardDropLane,
  BoardRect,
} from "./boardMove.ts"
import {
  chooseDropIndex,
  chooseDropTarget,
  chooseGridSlot,
  describeMove,
  getGridIndicator,
  getIsMoveMeaningful,
  getIsMultiColumnGrid,
  groupIntoRows,
  toSettledIndex,
} from "./boardMove.ts"

/**
 * The geometry, in Node, against fixtures — because the browser
 * cannot test it honestly.
 *
 * `userEvent` will dispatch every `pointermove` you ask it for, but
 * nothing in a `jsdom`-shaped world has laid out, and even in the
 * real chromium the test canvas is mounted, measured and torn down
 * inside one frame. Every rectangle the drop calculation would
 * reason about is plausible-looking garbage, so a browser test of
 * "did it pick the right lane" is a test of whether two zeroes
 * compare equal.
 *
 * Split out, the rule is exact: these are the numbers, this is the
 * answer, including the ties.
 */

const toRect = (
  top: number,
  height: number,
): BoardRect => ({
  height,
  left: 0,
  top,
  width: 100,
})

/** Three cards, 40px each, stacked from y=0. */
const CARD_RECTS: BoardRect[] = [
  toRect(0, 40),
  toRect(40, 40),
  toRect(80, 40),
]

const LANES: BoardDropLane[] = [
  {
    cardRects: CARD_RECTS,
    key: "todo",
    rect: { height: 200, left: 0, top: 0, width: 100 },
  },
  {
    cardRects: [toRect(0, 40)],
    key: "doing",
    rect: { height: 200, left: 120, top: 0, width: 100 },
  },
  {
    cardRects: [],
    key: "done",
    rect: { height: 200, left: 240, top: 0, width: 100 },
  },
]

test("the insertion point flips at a card's midpoint, not its edge", () => {
  // Above the first midpoint: before everything.
  expect(chooseDropIndex(CARD_RECTS, { x: 10, y: 5 })).toBe(
    0,
  )

  // Still in the first card, but past its centre: after it.
  expect(
    chooseDropIndex(CARD_RECTS, { x: 10, y: 25 }),
  ).toBe(1)

  expect(
    chooseDropIndex(CARD_RECTS, { x: 10, y: 65 }),
  ).toBe(2)

  // Below everything.
  expect(
    chooseDropIndex(CARD_RECTS, { x: 10, y: 300 }),
  ).toBe(3)
})

test("exactly on a midpoint counts as before, not after", () => {
  // The tie, stated rather than discovered. `>` and not `>=`, so a
  // pointer resting precisely on the centre line does not oscillate
  // between two indices as the last sub-pixel rounds.
  expect(
    chooseDropIndex(CARD_RECTS, { x: 10, y: 20 }),
  ).toBe(0)
})

test("an empty lane accepts a drop at index 0", () => {
  expect(
    chooseDropTarget(LANES, { x: 250, y: 100 }),
  ).toEqual({ index: 0, laneKey: "done" })
})

test("the pointer picks the lane it is inside", () => {
  expect(chooseDropTarget(LANES, { x: 10, y: 90 })).toEqual(
    { index: 2, laneKey: "todo" },
  )

  expect(
    chooseDropTarget(LANES, { x: 130, y: 10 }),
  ).toEqual({ index: 0, laneKey: "doing" })
})

test("a release just outside a lane still lands in the nearest one", () => {
  // Two pixels past the edge is a drop, not a cancel. Returning
  // `null` here is how a board earns "it sometimes just puts the
  // card back".
  expect(
    chooseDropTarget(LANES, { x: 105, y: 100 }),
  ).toEqual({ index: 2, laneKey: "todo" })

  expect(
    chooseDropTarget(LANES, { x: 400, y: 100 }),
  ).toEqual({ index: 0, laneKey: "done" })
})

test("there is no target when there are no lanes", () => {
  expect(chooseDropTarget([], { x: 0, y: 0 })).toBeNull()
})

test("dropping a card back where it was is not a move", () => {
  // Both sides of its own midpoint resolve to "no change", because
  // removing the card shifts everything below it up by one.
  expect(
    getIsMoveMeaningful({
      fromIndex: 2,
      fromLaneKey: "todo",
      toIndex: 2,
      toLaneKey: "todo",
    }),
  ).toBe(false)

  expect(
    getIsMoveMeaningful({
      fromIndex: 2,
      fromLaneKey: "todo",
      toIndex: 3,
      toLaneKey: "todo",
    }),
  ).toBe(false)

  expect(
    getIsMoveMeaningful({
      fromIndex: 2,
      fromLaneKey: "todo",
      toIndex: 4,
      toLaneKey: "todo",
    }),
  ).toBe(true)
})

test("a cross-lane move to the same index is always meaningful", () => {
  expect(
    getIsMoveMeaningful({
      fromIndex: 1,
      fromLaneKey: "todo",
      toIndex: 1,
      toLaneKey: "doing",
    }),
  ).toBe(true)
})

test("a downward within-lane index is corrected for the removal", () => {
  expect(
    toSettledIndex({
      fromIndex: 0,
      fromLaneKey: "todo",
      toIndex: 3,
      toLaneKey: "todo",
    }),
  ).toBe(2)

  // Upward inside the lane, and any cross-lane move, are already
  // quoted against the list the card is not in.
  expect(
    toSettledIndex({
      fromIndex: 3,
      fromLaneKey: "todo",
      toIndex: 1,
      toLaneKey: "todo",
    }),
  ).toBe(1)

  expect(
    toSettledIndex({
      fromIndex: 0,
      fromLaneKey: "todo",
      toIndex: 3,
      toLaneKey: "doing",
    }),
  ).toBe(3)
})

test("the announcement names the destination and the position, one-based", () => {
  expect(
    describeMove({
      index: 2,
      laneLabel: "In Progress",
      laneSize: 6,
      title: "Unify the page chrome",
    }),
  ).toBe(
    "Moved Unify the page chrome to In Progress, position 3 of 6.",
  )
})

/**
 * A wrapping grid: three 100x60 cards to a row, 20px gaps both
 * ways, in a lane 340px wide from the origin. Five cards, so the
 * second row stops short.
 *
 *   row 0, y 0–60:   [0] x 0–100   [1] x 120–220   [2] x 240–340
 *   row 1, y 80–140: [3] x 0–100   [4] x 120–220
 */
const toGridRect = (
  left: number,
  top: number,
  height = 60,
): BoardRect => ({ height, left, top, width: 100 })

const GRID_RECTS: BoardRect[] = [
  toGridRect(0, 0),
  toGridRect(120, 0),
  toGridRect(240, 0),
  toGridRect(0, 80),
  toGridRect(120, 80),
]

/** The same five cards, read right to left. */
const RTL_GRID_RECTS: BoardRect[] = [
  toGridRect(240, 0),
  toGridRect(120, 0),
  toGridRect(0, 0),
  toGridRect(240, 80),
  toGridRect(120, 80),
]

const GRID_LANE = {
  cardRects: GRID_RECTS,
  columnGap: 20,
  rect: { height: 140, left: 0, top: 0, width: 340 },
}

test("a grid's cards wrap into rows in reading order", () => {
  expect(
    groupIntoRows(GRID_RECTS).map(
      ({ bottom, startIndex, top }) => ({
        bottom,
        startIndex,
        top,
      }),
    ),
  ).toEqual([
    { bottom: 60, startIndex: 0, top: 0 },
    { bottom: 140, startIndex: 3, top: 80 },
  ])

  expect(groupIntoRows([])).toEqual([])
})

test("cards of different heights aligned to a row's start are still one row", () => {
  expect(
    groupIntoRows([
      toGridRect(0, 0, 60),
      toGridRect(120, 0, 24),
      toGridRect(240, 0, 60),
      toGridRect(0, 80, 24),
    ]).map((row) => row.startIndex),
  ).toEqual([0, 3])

  // The short card first, and a card more than twice its height after
  // it: still one row, and a pointer past the last card is that row's
  // end.
  const shortFirst = [
    toGridRect(0, 0, 40),
    toGridRect(120, 0, 200),
    toGridRect(240, 0, 40),
    toGridRect(0, 210, 40),
  ]

  expect(
    groupIntoRows(shortFirst).map((row) => row.startIndex),
  ).toEqual([0, 3])

  expect(
    chooseGridSlot(shortFirst, { x: 345, y: 20 }),
  ).toEqual({ index: 3, rowIndex: 0 })
})

test("cards centred in a row of different heights are one row", () => {
  expect(
    groupIntoRows([
      toGridRect(0, 40, 20),
      toGridRect(120, 0, 100),
      toGridRect(240, 30, 40),
      toGridRect(0, 120, 100),
    ]).map(({ bottom, startIndex, top }) => ({
      bottom,
      startIndex,
      top,
    })),
  ).toEqual([
    { bottom: 100, startIndex: 0, top: 0 },
    { bottom: 220, startIndex: 3, top: 120 },
  ])
})

test("rows with no gap between them are still two rows", () => {
  expect(
    groupIntoRows([
      toGridRect(0, 0),
      toGridRect(120, 0),
      toGridRect(0, 60),
    ]).map((row) => row.startIndex),
  ).toEqual([0, 2])
})

test("the first slot of a grid is before its first card", () => {
  expect(
    chooseGridSlot(GRID_RECTS, { x: 10, y: 10 }),
  ).toEqual({ index: 0, rowIndex: 0 })

  // Above and before the whole grid is still the first slot.
  expect(
    chooseGridSlot(GRID_RECTS, { x: -50, y: -50 }),
  ).toEqual({ index: 0, rowIndex: 0 })
})

test("a slot within a row flips at a card's horizontal middle", () => {
  expect(
    chooseGridSlot(GRID_RECTS, { x: 49, y: 30 }),
  ).toEqual({ index: 0, rowIndex: 0 })

  expect(
    chooseGridSlot(GRID_RECTS, { x: 51, y: 30 }),
  ).toEqual({ index: 1, rowIndex: 0 })

  // Exactly on the middle counts as before, as in a single column.
  expect(
    chooseGridSlot(GRID_RECTS, { x: 170, y: 30 }),
  ).toEqual({ index: 1, rowIndex: 0 })
})

test("past a row's last card is the end of that row", () => {
  expect(
    chooseGridSlot(GRID_RECTS, { x: 330, y: 30 }),
  ).toEqual({ index: 3, rowIndex: 0 })
})

test("the start of the next row is the same index in the next row", () => {
  // Index 3 twice, and two different places: the indicator follows
  // the row the pointer is over.
  expect(
    chooseGridSlot(GRID_RECTS, { x: 10, y: 100 }),
  ).toEqual({ index: 3, rowIndex: 1 })
})

test("the gap between two rows is split at its middle", () => {
  expect(
    chooseGridSlot(GRID_RECTS, { x: 10, y: 69 }).rowIndex,
  ).toBe(0)

  expect(
    chooseGridSlot(GRID_RECTS, { x: 10, y: 71 }).rowIndex,
  ).toBe(1)
})

test("the last slot of a grid is after its last card, even in a short row", () => {
  expect(
    chooseGridSlot(GRID_RECTS, { x: 330, y: 100 }),
  ).toEqual({ index: 5, rowIndex: 1 })

  // Below the whole grid is the last row.
  expect(
    chooseGridSlot(GRID_RECTS, { x: 330, y: 900 }),
  ).toEqual({ index: 5, rowIndex: 1 })
})

test("a grid of one row reads every height as that row", () => {
  const row = GRID_RECTS.slice(0, 3)

  expect(chooseGridSlot(row, { x: 10, y: 900 })).toEqual({
    index: 0,
    rowIndex: 0,
  })

  expect(chooseGridSlot(row, { x: 300, y: -900 })).toEqual({
    index: 3,
    rowIndex: 0,
  })
})

test("an empty grid accepts a drop at index 0", () => {
  expect(chooseGridSlot([], { x: 10, y: 10 })).toEqual({
    index: 0,
    rowIndex: 0,
  })
})

test("a right-to-left grid reads each row from its right edge", () => {
  expect(
    chooseGridSlot(RTL_GRID_RECTS, { x: 330, y: 30 }, true),
  ).toEqual({ index: 0, rowIndex: 0 })

  expect(
    chooseGridSlot(RTL_GRID_RECTS, { x: 200, y: 30 }, true),
  ).toEqual({ index: 1, rowIndex: 0 })

  expect(
    chooseGridSlot(RTL_GRID_RECTS, { x: 10, y: 30 }, true),
  ).toEqual({ index: 3, rowIndex: 0 })

  expect(
    chooseGridSlot(RTL_GRID_RECTS, { x: 10, y: 100 }, true),
  ).toEqual({ index: 5, rowIndex: 1 })
})

test("a grid lane drops in reading order and a list lane does not", () => {
  const lane = { ...GRID_LANE, key: "cards" }

  // Over the second card's right half, in the first row. A single
  // column would count the midpoints above the pointer: none.
  expect(
    chooseDropTarget([{ ...lane, isGrid: true }], {
      x: 200,
      y: 10,
    }),
  ).toEqual({ index: 2, laneKey: "cards" })

  expect(
    chooseDropTarget([lane], { x: 200, y: 10 }),
  ).toEqual({ index: 0, laneKey: "cards" })
})

test("the grid indicator stands in the gap beside its slot, as tall as the row", () => {
  // Before the first card: half a gap outside it, but kept inside
  // the lane, which starts at the first card's edge.
  expect(
    getGridIndicator(GRID_LANE, { index: 0, rowIndex: 0 }),
  ).toEqual({
    blockOffset: 0,
    blockSize: 60,
    inlineOffset: 0,
  })

  // Between two cards: the middle of the gap.
  expect(
    getGridIndicator(GRID_LANE, { index: 1, rowIndex: 0 }),
  ).toEqual({
    blockOffset: 0,
    blockSize: 60,
    inlineOffset: 110,
  })

  // The end of a row, and the start of the next: one index, two
  // places.
  expect(
    getGridIndicator(GRID_LANE, { index: 3, rowIndex: 0 }),
  ).toEqual({
    blockOffset: 0,
    blockSize: 60,
    inlineOffset: 340,
  })

  expect(
    getGridIndicator(GRID_LANE, { index: 3, rowIndex: 1 }),
  ).toEqual({
    blockOffset: 80,
    blockSize: 60,
    inlineOffset: 0,
  })

  // After the last card, in a short row.
  expect(
    getGridIndicator(GRID_LANE, { index: 5, rowIndex: 1 }),
  ).toEqual({
    blockOffset: 80,
    blockSize: 60,
    inlineOffset: 230,
  })
})

test("the grid indicator sits half a gap outside a row's end when the lane has room", () => {
  // The lane has 20px of padding on each side, so the bar can stand
  // in the space where the gap would be.
  const padded = {
    cardRects: GRID_RECTS.map((rect) => ({
      ...rect,
      left: rect.left + 20,
    })),
    columnGap: 20,
    rect: { height: 140, left: 0, top: 0, width: 380 },
  }

  expect(
    getGridIndicator(padded, { index: 0, rowIndex: 0 }),
  ).toEqual({
    blockOffset: 0,
    blockSize: 60,
    inlineOffset: 10,
  })

  expect(
    getGridIndicator(padded, { index: 3, rowIndex: 0 }),
  ).toEqual({
    blockOffset: 0,
    blockSize: 60,
    inlineOffset: 370,
  })
})

test("the grid indicator is measured from the lane's own corner", () => {
  expect(
    getGridIndicator(
      {
        cardRects: GRID_RECTS.map((rect) => ({
          ...rect,
          left: rect.left + 50,
          top: rect.top + 30,
        })),
        columnGap: 20,
        rect: {
          height: 140,
          left: 50,
          top: 30,
          width: 340,
        },
      },
      { index: 1, rowIndex: 0 },
    ),
  ).toEqual({
    blockOffset: 0,
    blockSize: 60,
    inlineOffset: 110,
  })
})

test("a right-to-left grid indicator is measured from the lane's right edge", () => {
  const lane = {
    ...GRID_LANE,
    cardRects: RTL_GRID_RECTS,
    isRightToLeft: true,
  }

  expect(
    getGridIndicator(lane, { index: 0, rowIndex: 0 }),
  ).toEqual({
    blockOffset: 0,
    blockSize: 60,
    inlineOffset: 0,
  })

  expect(
    getGridIndicator(lane, { index: 1, rowIndex: 0 }),
  ).toEqual({
    blockOffset: 0,
    blockSize: 60,
    inlineOffset: 110,
  })

  expect(
    getGridIndicator(lane, { index: 5, rowIndex: 1 }),
  ).toEqual({
    blockOffset: 80,
    blockSize: 60,
    inlineOffset: 230,
  })
})

test("an empty grid's indicator sits at the lane's corner", () => {
  expect(
    getGridIndicator(
      { ...GRID_LANE, cardRects: [] },
      { index: 0, rowIndex: 0 },
    ),
  ).toEqual({
    blockOffset: 0,
    blockSize: 0,
    inlineOffset: 0,
  })
})

test("a grid wrapped down to a single column drops by vertical midpoint, not horizontal", () => {
  expect(getIsMultiColumnGrid(GRID_RECTS)).toBe(true)
  expect(getIsMultiColumnGrid(CARD_RECTS)).toBe(false)
  expect(getIsMultiColumnGrid([])).toBe(false)

  const narrowGridLane: BoardDropLane = {
    cardRects: CARD_RECTS,
    isGrid: true,
    key: "cards",
    rect: { height: 200, left: 0, top: 0, width: 100 },
  }

  // Dragging straight up on the right edge (x = 90 > midpoint 50) into
  // the top half of card 0 lands before card 0, not after it.
  expect(
    chooseDropTarget([narrowGridLane], { x: 90, y: 10 }),
  ).toEqual({ index: 0, laneKey: "cards" })

  // Past card 0's vertical midpoint lands after card 0, even on the left edge.
  expect(
    chooseDropTarget([narrowGridLane], { x: 10, y: 30 }),
  ).toEqual({ index: 1, laneKey: "cards" })
})
