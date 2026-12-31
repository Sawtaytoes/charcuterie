/** A rectangle in the coordinates the operating system arranges its displays in. */
export type DisplayBounds = {
  readonly height: number
  readonly width: number
  readonly x: number
  readonly y: number
}

/** One monitor in the arrangement. */
export type ArrangedDisplay<DisplayId> = {
  readonly bounds: DisplayBounds
  readonly id: DisplayId
  readonly isPrimary?: boolean
}

export type DisplayPosition<DisplayId> = {
  readonly id: DisplayId
  /** Such as "Left", "Center", or "Bottom right". Unique in the arrangement. */
  readonly position: string
}

const ROW_NAMES: Record<number, readonly string[]> = {
  1: [""],
  2: ["left", "right"],
  3: ["left", "center", "right"],
  4: ["far left", "left", "right", "far right"],
  5: ["far left", "left", "center", "right", "far right"],
}

/** Every display is in one column, from the top down. */
const COLUMN_NAMES: Record<number, readonly string[]> = {
  2: ["Top", "Bottom"],
  3: ["Top", "Center", "Bottom"],
  4: ["Top", "Upper center", "Lower center", "Bottom"],
  5: [
    "Top",
    "Upper center",
    "Center",
    "Lower center",
    "Bottom",
  ],
}

/** A column of displays on one side of the main one, from the top down. */
const STACK_NAMES: Record<number, readonly string[]> = {
  2: ["upper", "lower"],
  3: ["upper", "middle", "lower"],
}

const getCenterX = ({ width, x }: DisplayBounds) =>
  x + width / 2

const getCenterY = ({ height, y }: DisplayBounds) =>
  y + height / 2

const getOverlap = ({
  firstLength,
  firstStart,
  secondLength,
  secondStart,
}: {
  firstLength: number
  firstStart: number
  secondLength: number
  secondStart: number
}) =>
  Math.min(
    firstStart + firstLength,
    secondStart + secondLength,
  ) - Math.max(firstStart, secondStart)

/** Side by side: they share at least half of the shorter one's height. */
const getIsSameRow = (
  first: DisplayBounds,
  second: DisplayBounds,
) =>
  getOverlap({
    firstLength: first.height,
    firstStart: first.y,
    secondLength: second.height,
    secondStart: second.y,
  }) *
    2 >=
  Math.min(first.height, second.height)

/** One above the other: they share at least half of the narrower one's width. */
const getIsSameColumn = (
  first: DisplayBounds,
  second: DisplayBounds,
) =>
  getOverlap({
    firstLength: first.width,
    firstStart: first.x,
    secondLength: second.width,
    secondStart: second.x,
  }) *
    2 >=
  Math.min(first.width, second.width)

const toSentenceCase = (text: string) =>
  `${text.slice(0, 1).toUpperCase()}${text.slice(1)}`

const sortLeftToRight = <DisplayId>(
  displays: readonly ArrangedDisplay<DisplayId>[],
) =>
  [...displays].sort(
    (first, second) =>
      getCenterX(first.bounds) -
        getCenterX(second.bounds) ||
      getCenterY(first.bounds) - getCenterY(second.bounds),
  )

const sortTopToBottom = <DisplayId>(
  displays: readonly ArrangedDisplay<DisplayId>[],
) =>
  [...displays].sort(
    (first, second) =>
      getCenterY(first.bounds) -
        getCenterY(second.bounds) ||
      getCenterX(first.bounds) - getCenterX(second.bounds),
  )

/** One is above the other. */
const getIsPairStacked = <DisplayId>(
  first: ArrangedDisplay<DisplayId>,
  second: ArrangedDisplay<DisplayId>,
) =>
  getIsSameColumn(first.bounds, second.bounds) &&
  !getIsSameRow(first.bounds, second.bounds)

/** Two or more, each one below the one before it. */
const getIsStack = <DisplayId>(
  displays: readonly ArrangedDisplay<DisplayId>[],
) =>
  displays.length > 1 &&
  sortTopToBottom(displays).every(
    (display, index, sorted) => {
      const previous = sorted[index - 1]

      return (
        previous === undefined ||
        getIsPairStacked(previous, display)
      )
    },
  )

/** Any two are one above the other, so left and right cannot name them. */
const getHasStackedPair = <DisplayId>(
  displays: readonly ArrangedDisplay<DisplayId>[],
) =>
  displays.some((first, index) =>
    displays
      .slice(index + 1)
      .some((second) => getIsPairStacked(first, second)),
  )

const nameInOrder = <DisplayId>({
  displays,
  getName,
}: {
  displays: readonly ArrangedDisplay<DisplayId>[]
  getName: (index: number) => string
}): DisplayPosition<DisplayId>[] =>
  displays.map(({ id }, index) => ({
    id,
    position: toSentenceCase(getName(index)),
  }))

const nameRow = <DisplayId>({
  displays,
  rowName,
}: {
  displays: readonly ArrangedDisplay<DisplayId>[]
  rowName: string
}) =>
  nameInOrder({
    displays: sortLeftToRight(displays),
    getName: (index) =>
      `${rowName} ${ROW_NAMES[displays.length]?.[index] ?? index + 1}`.trim(),
  })

/** The displays above or below the main row. */
const nameOutside = <DisplayId>({
  displays,
  rowName,
}: {
  displays: readonly ArrangedDisplay<DisplayId>[]
  rowName: "bottom" | "top"
}) => {
  if (!getHasStackedPair(displays)) {
    return nameRow({ displays, rowName })
  }

  const names =
    displays.length !== 2
      ? undefined
      : rowName === "top"
        ? ["far top", "top"]
        : ["bottom", "far bottom"]

  return nameInOrder({
    displays: sortTopToBottom(displays),
    getName: (index) =>
      names?.[index] ?? `${rowName} ${index + 1}`,
  })
}

/** The displays on one side of the main display. */
const nameSide = <DisplayId>({
  displays,
  side,
}: {
  displays: readonly ArrangedDisplay<DisplayId>[]
  side: "left" | "right"
}) => {
  if (getIsStack(displays)) {
    return nameInOrder({
      displays: sortTopToBottom(displays),
      getName: (index) => {
        const name = STACK_NAMES[displays.length]?.[index]

        return name === undefined
          ? `${side} ${index + 1}`
          : `${name} ${side}`
      },
    })
  }

  const names: readonly string[] | undefined =
    displays.length === 1
      ? [side]
      : displays.length === 2
        ? side === "left"
          ? ["far left", "left"]
          : ["right", "far right"]
        : undefined

  return nameInOrder({
    displays: sortLeftToRight(displays),
    getName: (index) =>
      names?.[index] ?? `${side} ${index + 1}`,
  })
}

const nameMainDisplay = ({
  hasDisplayAbove,
  hasDisplayBelow,
}: {
  hasDisplayAbove: boolean
  hasDisplayBelow: boolean
}) => {
  if (hasDisplayAbove && hasDisplayBelow) {
    return "Center"
  }

  if (hasDisplayAbove) {
    return "Bottom"
  }

  return hasDisplayBelow ? "Top" : "Only display"
}

/**
 * Names each monitor by where it sits: "Left", "Center", "Top",
 * "Bottom right".
 *
 * A model name says nothing when two monitors are the same model,
 * and a number has to be looked up. A person already knows where
 * each monitor is.
 *
 * The primary display sets the main row. Monitors beside it are named
 * by side, and monitors above and below it are "Top" and "Bottom",
 * with a side when there are several. Every name is unique, so it is
 * safe as a label. The result is in reading order: the top row, the
 * main row, then the bottom row, each from left to right. Displays in
 * a column go from the top down.
 *
 * Coordinates are physical, so "left" is the person's left in a
 * right-to-left interface too.
 *
 * Every `id` must be different.
 */
export const nameDisplayPositions = <DisplayId>(
  displays: readonly ArrangedDisplay<DisplayId>[],
): DisplayPosition<DisplayId>[] => {
  const mainIndex = Math.max(
    0,
    displays.findIndex(({ isPrimary }) => isPrimary),
  )
  const main = displays[mainIndex]

  if (main === undefined) {
    return []
  }

  if (getIsStack(displays)) {
    return nameInOrder({
      displays: sortTopToBottom(displays),
      getName: (index) =>
        COLUMN_NAMES[displays.length]?.[index] ??
        `display ${index + 1}`,
    })
  }

  const others = displays.filter(
    (_, index) => index !== mainIndex,
  )
  const beside = others.filter(({ bounds }) =>
    getIsSameRow(bounds, main.bounds),
  )
  const outside = others.filter(
    (display) => !beside.includes(display),
  )
  const above = outside.filter(
    ({ bounds }) =>
      getCenterY(bounds) < getCenterY(main.bounds),
  )
  const below = outside.filter(
    (display) => !above.includes(display),
  )
  const before = beside.filter(
    ({ bounds }) =>
      getCenterX(bounds) < getCenterX(main.bounds),
  )
  const after = beside.filter(
    (display) => !before.includes(display),
  )
  const isNamedBySide =
    (before.length > 0 && after.length > 0) ||
    getHasStackedPair(before) ||
    getHasStackedPair(after)

  const mainRow =
    beside.length === 0
      ? [
          {
            id: main.id,
            position: nameMainDisplay({
              hasDisplayAbove: above.length > 0,
              hasDisplayBelow: below.length > 0,
            }),
          },
        ]
      : isNamedBySide
        ? [
            ...nameSide({ displays: before, side: "left" }),
            {
              id: main.id,
              position:
                before.length === 0
                  ? "Left"
                  : after.length === 0
                    ? "Right"
                    : "Center",
            },
            ...nameSide({ displays: after, side: "right" }),
          ]
        : nameRow({
            displays: [...before, main, ...after],
            rowName: beside.length > 4 ? "display" : "",
          })

  return [
    ...nameOutside({ displays: above, rowName: "top" }),
    ...mainRow,
    ...nameOutside({
      displays: below,
      rowName: "bottom",
    }),
  ]
}
