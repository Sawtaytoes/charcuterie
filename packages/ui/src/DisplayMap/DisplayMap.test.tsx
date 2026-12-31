import { composeStories } from "@storybook/react"
import { expect, userEvent, waitFor } from "storybook/test"
import { test } from "vitest"

import { expectNoAxeViolations } from "../expectNoAxeViolations.testHelpers.ts"
import { mountStory } from "../mountStory.testHelpers.ts"
import { expectAgentDrivable } from "../testing/index.ts"
import * as stories from "./DisplayMap.stories.tsx"

type Canvas = Awaited<
  ReturnType<typeof mountStory>
>["canvas"]

/** Every monitor in `canvas`, or in the map named `mapName`. */
const getMonitors = (
  canvas: Canvas,
  mapName?: string,
): readonly HTMLButtonElement[] =>
  mapName === undefined
    ? canvas.getAllByRole("radio")
    : Array.from(
        (
          canvas.getByRole("radiogroup", {
            name: mapName,
          }) as HTMLElement
        ).querySelectorAll<HTMLButtonElement>(
          "[role=radio]",
        ),
      )

const {
  AllStates,
  AllVariants,
  Interactive,
  Playground,
  Responsive,
} = composeStories(stories)

test("each monitor is a choice named by its place, its model, and its state", async () => {
  const { canvas, canvasElement } =
    await mountStory(Playground)

  expectAgentDrivable(canvas, {
    name: "Open on",
    role: "radiogroup",
  })
  await expect(
    getMonitors(canvas).map((option) => option.textContent),
  ).toEqual([
    "TopWide 383840 x 1600HDR off",
    "LeftPortrait 221080 x 1920",
    "CenterMain 454096 x 1728HDR on",
    "RightPortrait 221080 x 1920",
    "Bottom leftPanel 101024 x 600",
    "Bottom rightPanel 101024 x 600",
  ])
  await expect(
    canvas.getByRole("radio", { name: /^Center/ }),
  ).toBeChecked()
  await expectNoAxeViolations(canvasElement)
})

test("the monitors are drawn where they stand", async () => {
  const { canvas } = await mountStory(Playground)
  const boxOf = (name: RegExp) =>
    canvas
      .getByRole("radio", { name })
      .getBoundingClientRect()
  const center = boxOf(/^Center/)

  await expect(boxOf(/^Top/).bottom).toBeLessThanOrEqual(
    center.top + 1,
  )
  await expect(boxOf(/^Left/).right).toBeLessThanOrEqual(
    center.left + 1,
  )
  await expect(boxOf(/^Right/).left).toBeGreaterThanOrEqual(
    center.right - 1,
  )
  await expect(
    boxOf(/^Bottom left/).right,
  ).toBeLessThanOrEqual(boxOf(/^Bottom right/).left)
  await expect(center.width / center.height).toBeCloseTo(
    4096 / 1728,
    1,
  )
})

test("Tab enters once, and the arrows choose in reading order and wrap", async () => {
  const { canvas } = await mountStory(Interactive)
  const option = (name: RegExp) =>
    canvas.getByRole("radio", { name })

  await waitFor(() => {
    expect(
      getMonitors(canvas).filter(
        (one) => one.tabIndex === 0,
      ),
    ).toEqual([option(/^Center/)])
  })
  await userEvent.tab()
  await expect(option(/^Center/)).toHaveFocus()

  await userEvent.keyboard("{ArrowRight}")
  await expect(option(/^Right/)).toHaveFocus()
  await expect(option(/^Right/)).toBeChecked()

  await userEvent.keyboard("{End}")
  await expect(option(/^Bottom right/)).toBeChecked()

  await userEvent.keyboard("{ArrowDown}")
  await expect(option(/^Top/)).toHaveFocus()

  await userEvent.keyboard("{ArrowUp}")
  await expect(option(/^Bottom right/)).toHaveFocus()

  await userEvent.keyboard("{Home}")
  await expect(option(/^Top/)).toBeChecked()
})

test("a click chooses, and the pointer reports its monitor", async () => {
  const { canvas } = await mountStory(Interactive)
  const left = canvas.getByRole("radio", { name: /^Left/ })

  await userEvent.click(left)
  await expect(left).toBeChecked()
  await expect(
    canvas.getByText(
      "Chosen: tall-left. Pointed at: tall-left.",
    ),
  ).toBeVisible()

  await userEvent.unhover(left)
  await waitFor(() => {
    expect(
      canvas.getByText(
        "Chosen: tall-left. Pointed at: none.",
      ),
    ).toBeVisible()
  })
})

test("without onChoose it is a list with nothing to press", async () => {
  const { canvas, canvasElement } =
    await mountStory(AllVariants)
  const list = expectAgentDrivable(canvas, {
    name: "Monitors",
    role: "list",
  })

  await expect(list.querySelectorAll("li")).toHaveLength(6)
  await expect(
    list.querySelectorAll("button"),
  ).toHaveLength(0)
  await expectNoAxeViolations(canvasElement)
})

test("with nothing chosen the first monitor takes Tab, and a disabled map takes none", async () => {
  const { canvas } = await mountStory(AllStates)
  const optionsOf = (name: string) =>
    getMonitors(canvas, name)

  await waitFor(() => {
    expect(
      optionsOf("Two monitors").map(
        ({ tabIndex }) => tabIndex,
      ),
    ).toEqual([0, -1])
  })
  await expect(
    optionsOf("Two monitors").map((option) =>
      option.getAttribute("aria-checked"),
    ),
  ).toEqual(["false", "false"])
  optionsOf("Disabled monitors").forEach((option) => {
    expect(option).toBeDisabled()
  })
})

const getVisibleLines = (monitor: HTMLElement) =>
  Array.from(monitor.children).filter((line) => {
    const { opacity, position } = getComputedStyle(line)

    return opacity !== "0" && position !== "absolute"
  })

/** The monitors measure their words after the layout, then draw again. */
const waitForMeasuring = () =>
  new Promise((resolve) => {
    requestAnimationFrame(() => {
      requestAnimationFrame(() => setTimeout(resolve))
    })
  })

test("words never spill out of their monitor, at any map width or density", async () => {
  // One check for a whole map: a check for each line at each width is
  // thousands of them, which takes CI longer than a test may run.
  const expectWordsToFit = async (
    monitors: readonly HTMLElement[],
    situation: string,
  ) => {
    await waitForMeasuring()

    const spills = monitors
      .filter((monitor) => {
        const tile = monitor.getBoundingClientRect()

        return getVisibleLines(monitor).some((line) => {
          const { bottom, left, right, top } =
            line.getBoundingClientRect()
          const { fontSize, overflowX } =
            getComputedStyle(line)

          return (
            top < tile.top ||
            bottom > tile.bottom ||
            left < tile.left ||
            right > tile.right ||
            // A cut line that shrank would show half of its words.
            line.clientHeight <
              Number.parseFloat(fontSize) - 1 ||
            (overflowX !== "hidden" &&
              line.scrollWidth > line.clientWidth)
          )
        })
      })
      .map(({ clientHeight, clientWidth, title }) => ({
        clientHeight,
        clientWidth,
        situation,
        title,
      }))

    expect(spills).toEqual([])
  }

  await expectWordsToFit(
    getMonitors((await mountStory(Playground)).canvas),
    "Playground",
  )
  await expectWordsToFit(
    getMonitors((await mountStory(Responsive)).canvas),
    "Responsive",
  )

  const { canvas, canvasElement } =
    await mountStory(AllStates)
  const maps: readonly HTMLElement[] =
    canvas.getAllByRole("radiogroup")
  const wrappers = maps.flatMap(
    (map) => map.parentElement?.parentElement ?? [],
  )
  // Found once: a search by role at every width takes most of a minute.
  const monitors = getMonitors(canvas)

  await expectWordsToFit(monitors, "AllStates")
  await Array.from(
    { length: 24 },
    (_, index) => 100 + index * 27,
  )
    // The density changes the words without resizing the monitors.
    .flatMap((width) =>
      ["comfortable", "kiosk"].map((density) => ({
        density,
        width,
      })),
    )
    .reduce(async (previous, { density, width }) => {
      await previous
      canvasElement.dataset.density = density
      wrappers.forEach((wrapper) => {
        wrapper.style.maxWidth = "none"
        wrapper.style.width = `${width}px`
      })
      await expectWordsToFit(
        monitors,
        `${density} at ${width}px`,
      )
    }, Promise.resolve())
})

test("a monitor is blank only when its own position does not fit", async () => {
  const { canvas, canvasElement } =
    await mountStory(AllStates)
  const wrapper = canvas.getByRole("radiogroup", {
    name: "Two monitors",
  }).parentElement?.parentElement
  const monitors = getMonitors(canvas, "Two monitors")
  const readLineCounts = () =>
    monitors.map(
      (monitor) => getVisibleLines(monitor).length,
    )
  const setWidth = (width: number) => {
    if (wrapper) {
      wrapper.style.maxWidth = "none"
      wrapper.style.width = `${width}px`
    }
  }

  setWidth(600)
  await waitFor(() => {
    expect(readLineCounts()).toEqual([2, 2])
  })
  setWidth(120)
  await waitFor(() => {
    expect(readLineCounts()).toEqual([1, 1])
  })
  // Larger words, in monitors of the same size.
  setWidth(84)
  await waitFor(() => {
    expect(readLineCounts()).toEqual([1, 1])
  })
  canvasElement.dataset.density = "kiosk"
  await waitFor(() => {
    expect(readLineCounts()).toEqual([1, 0])
  })
  // The words that are not drawn take no room either.
  setWidth(40)
  await waitFor(() => {
    expect(readLineCounts()).toEqual([0, 0])
  })
  monitors.forEach((monitor) => {
    expect(monitor.scrollWidth).toBeLessThanOrEqual(
      monitor.clientWidth,
    )
  })
})

test("the map fits every container width", async () => {
  const { canvas } = await mountStory(Responsive)

  const maps: readonly HTMLElement[] =
    canvas.getAllByRole("radiogroup")

  maps.forEach((map) => {
    expect(map.scrollWidth).toBeLessThanOrEqual(
      map.clientWidth,
    )
  })
})
