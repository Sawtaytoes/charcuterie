import { describe, expect, test } from "vitest"

import {
  type ArrangedDisplay,
  nameDisplayPositions,
} from "./nameDisplayPositions.ts"

const display = (
  id: string,
  [left, top, width, height]: readonly [
    number,
    number,
    number,
    number,
  ],
  isPrimary = false,
): ArrangedDisplay<string> => ({
  bounds: { height, width, x: left, y: top },
  id,
  isPrimary,
})

const readNames = (
  displays: readonly ArrangedDisplay<string>[],
) =>
  Object.fromEntries(
    nameDisplayPositions(displays).map(
      ({ id, position }) => [id, position],
    ),
  )

describe("nameDisplayPositions", () => {
  test("names six monitors around a main one, in reading order", () => {
    expect(
      nameDisplayPositions([
        display("wide", [128, -1600, 3840, 1600]),
        display("main", [0, 0, 4096, 1728], true),
        display("small right", [2560, 1728, 1024, 600]),
        display("tall left", [-1080, 40, 1080, 1920]),
        display("tall right", [4096, 40, 1080, 1920]),
        display("small left", [768, 1728, 1024, 600]),
      ]),
    ).toEqual([
      { id: "wide", position: "Top" },
      { id: "tall left", position: "Left" },
      { id: "main", position: "Center" },
      { id: "tall right", position: "Right" },
      { id: "small left", position: "Bottom left" },
      { id: "small right", position: "Bottom right" },
    ])
  })

  test("two side by side are left and right, whichever is primary", () => {
    const left = [0, 0, 1920, 1080] as const
    const right = [1920, 0, 1920, 1080] as const
    const expected = { a: "Left", b: "Right" }

    expect(
      readNames([
        display("a", left, true),
        display("b", right),
      ]),
    ).toEqual(expected)
    expect(
      readNames([
        display("a", left),
        display("b", right, true),
      ]),
    ).toEqual(expected)
  })

  test("three in a row are left, center, and right with the primary at one end", () => {
    expect(
      readNames([
        display("a", [0, 0, 1920, 1080], true),
        display("c", [3840, 0, 1920, 1080]),
        display("b", [1920, 0, 1920, 1080]),
      ]),
    ).toEqual({ a: "Left", b: "Center", c: "Right" })
  })

  test("two on one side of the main display are told apart", () => {
    expect(
      readNames([
        display("a", [-3840, 0, 1920, 1080]),
        display("b", [-1920, 0, 1920, 1080]),
        display("main", [0, 0, 1920, 1080], true),
        display("c", [1920, 0, 1920, 1080]),
      ]),
    ).toEqual({
      a: "Far left",
      b: "Left",
      c: "Right",
      main: "Center",
    })
  })

  test("two stacked beside a tall main display are upper and lower", () => {
    expect(
      readNames([
        display("a", [-1920, 0, 1920, 1080]),
        display("b", [-1920, 1080, 1920, 1080]),
        display("main", [0, 0, 3840, 2160], true),
      ]),
    ).toEqual({
      a: "Upper left",
      b: "Lower left",
      main: "Right",
    })
  })

  test("three stacked beside a tall main display stay on its side", () => {
    expect(
      readNames([
        display("a", [-1920, 0, 1920, 1080]),
        display("b", [-1920, 1080, 1920, 1080]),
        display("c", [-1920, 2160, 1920, 1080]),
        display("main", [0, 0, 3840, 3240], true),
      ]),
    ).toEqual({
      a: "Upper left",
      b: "Middle left",
      c: "Lower left",
      main: "Right",
    })
  })

  test("a column is named from the top down, whichever is primary", () => {
    const createColumn = (
      count: number,
      primaryIndex: number,
    ) =>
      Array.from({ length: count }, (_, index) =>
        display(
          `${index}`,
          [0, index * 1080, 1920, 1080],
          index === primaryIndex,
        ),
      )

    ;[0, 1, 2].forEach((primaryIndex) => {
      expect(
        readNames(createColumn(3, primaryIndex)),
      ).toEqual({ 0: "Top", 1: "Center", 2: "Bottom" })
    })
    expect(readNames(createColumn(4, 0))).toEqual({
      0: "Top",
      1: "Upper center",
      2: "Lower center",
      3: "Bottom",
    })
  })

  test("two stacked below a main row are near and far, not left and right", () => {
    expect(
      readNames([
        display("main", [0, 0, 1920, 1080], true),
        display("beside", [1920, 0, 1920, 1080]),
        display("near", [0, 1080, 1920, 1080]),
        display("far", [0, 2160, 1920, 1080]),
      ]),
    ).toEqual({
      beside: "Right",
      far: "Far bottom",
      main: "Left",
      near: "Bottom",
    })
  })

  test("a monitor above a laptop is top and bottom", () => {
    expect(
      readNames([
        display("laptop", [0, 0, 1512, 982], true),
        display("monitor", [-500, -1440, 2560, 1440]),
      ]),
    ).toEqual({ laptop: "Bottom", monitor: "Top" })
  })

  test("a single display needs no direction", () => {
    expect(
      readNames([display("a", [0, 0, 1920, 1080], true)]),
    ).toEqual({ a: "Only display" })
    expect(nameDisplayPositions([])).toEqual([])
  })

  test("with no primary given, the first display is the main one", () => {
    expect(
      readNames([
        display("a", [0, 0, 1920, 1080]),
        display("b", [0, 1080, 1920, 1080]),
      ]),
    ).toEqual({ a: "Top", b: "Bottom" })
  })

  test("every name is unique in long rows and duplicated bounds", () => {
    const row = Array.from({ length: 8 }, (_, index) =>
      display(
        `row ${index}`,
        [index * 1920, 0, 1920, 1080],
        index === 0,
      ),
    )
    const mirrored = Array.from({ length: 4 }, (_, index) =>
      display(
        `mirror ${index}`,
        [0, 0, 1920, 1080],
        index === 1,
      ),
    )
    const top = Array.from({ length: 7 }, (_, index) =>
      display(`top ${index}`, [
        index * 800,
        -600,
        800,
        600,
      ]),
    )

    ;[row, mirrored, [...row, ...top]].forEach(
      (displays) => {
        const positions = nameDisplayPositions(
          displays,
        ).map(({ position }) => position)
        expect(new Set(positions).size).toBe(
          displays.length,
        )
      },
    )
  })
})
