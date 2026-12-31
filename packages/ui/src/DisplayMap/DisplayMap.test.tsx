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

test("words never spill out of their monitor, at any map width", async () => {
  const expectWordsToFit = (
    monitors: readonly HTMLElement[],
  ) => {
    monitors.forEach((option) => {
      expect(option.scrollWidth).toBeLessThanOrEqual(
        option.clientWidth,
      )
      expect(option.scrollHeight).toBeLessThanOrEqual(
        option.clientHeight,
      )
      // A cut line that shrank would show half of its words.
      Array.from(option.children)
        .filter((line) => {
          const { overflowY, position } =
            getComputedStyle(line)

          return (
            overflowY === "hidden" &&
            position !== "absolute"
          )
        })
        .forEach((line) => {
          expect(line.clientHeight).toBeGreaterThanOrEqual(
            Number.parseFloat(
              getComputedStyle(line).fontSize,
            ),
          )
        })
    })
  }

  expectWordsToFit(
    getMonitors((await mountStory(Playground)).canvas),
  )
  expectWordsToFit(
    getMonitors((await mountStory(Responsive)).canvas),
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

  expectWordsToFit(monitors)
  // The words follow the density's text size, so their limits must too.
  ;["comfortable", "kiosk"].forEach((density) => {
    canvasElement.dataset.density = density
    Array.from(
      { length: 45 },
      (_, index) => 100 + index * 14,
    ).forEach((width) => {
      wrappers.forEach((wrapper) => {
        wrapper.style.maxWidth = "none"
        wrapper.style.width = `${width}px`
      })
      expectWordsToFit(monitors)
    })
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
