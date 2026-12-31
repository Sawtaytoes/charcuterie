import type { DisplayBounds } from "@charcuterie/logic"
import { act } from "react"
import { userEvent } from "storybook/test"
import { expect, test, vi } from "vitest"

import {
  findEntry,
  renderForAgent,
} from "../agentBridge.testHelpers.tsx"
import type { DisplayMapItem } from "./DisplayMap.tsx"
import { DisplayMap } from "./DisplayMap.tsx"

const createDisplay = (
  id: string,
  [left, top, width, height]: readonly [
    number,
    number,
    number,
    number,
  ],
  details: Partial<DisplayMapItem> = {},
): DisplayMapItem => ({
  bounds: {
    height,
    width,
    x: left,
    y: top,
  } satisfies DisplayBounds,
  id,
  name: `Model ${id}`,
  ...details,
})

const createRow = (...ids: readonly string[]) =>
  ids.map((id, index) =>
    createDisplay(id, [index * 1920, 0, 1920, 1080]),
  )

const readTabStops = (container: HTMLElement) =>
  Array.from(
    container.querySelectorAll<HTMLButtonElement>(
      "[role=radio]",
    ),
  )
    .filter(({ tabIndex }) => tabIndex === 0)
    .map((option) => option.dataset.displayMapId)

const point = (element: Element | null) => {
  element?.dispatchEvent(
    new PointerEvent("pointerover", { bubbles: true }),
  )
}

test("the pointer reports each monitor once, and nothing for the space between them", async () => {
  const onPoint = vi.fn()
  const page = await renderForAgent(
    <ul>
      <li>
        <DisplayMap
          displays={[
            createDisplay("above", [0, -1080, 1920, 1080]),
            createDisplay("main", [0, 0, 1920, 1080], {
              isPrimary: true,
            }),
            createDisplay("right", [1920, 0, 1920, 1080]),
          ]}
          label="Monitors"
          onChoose={() => undefined}
          onPoint={onPoint}
        />
      </li>
    </ul>,
  )
  const main = page.container.querySelector(
    "[data-display-map-id=main]",
  )

  point(page.canvas.getByRole("radiogroup"))
  expect(onPoint).not.toHaveBeenCalled()

  point(main)
  Array.from(main?.children ?? []).forEach(point)
  point(page.canvas.getByRole("radiogroup"))

  expect(onPoint.mock.calls).toEqual([["main"], [null]])
  await page.unmount()
})

test("Tab still reaches the chosen monitor after the map was disabled", async () => {
  const createMap = (isDisabled: boolean) => (
    <DisplayMap
      displays={createRow("one", "two")}
      isDisabled={isDisabled}
      label="Monitors"
      onChoose={() => undefined}
      selectedId="two"
    />
  )
  const page = await renderForAgent(createMap(false))

  await page.rerender(createMap(true))
  expect(readTabStops(page.container)).toEqual([])
  expect(
    findEntry(page.bridge(), "Monitors"),
  ).toMatchObject({ isDisabled: true })

  await page.rerender(createMap(false))
  expect(readTabStops(page.container)).toEqual(["two"])
  await page.unmount()
})

test("the arrow keys follow monitors that were swapped and rearranged", async () => {
  const onChoose = vi.fn()
  const createMap = (...ids: readonly string[]) => (
    <DisplayMap
      displays={createRow(...ids)}
      label="Monitors"
      onChoose={onChoose}
    />
  )
  const page = await renderForAgent(
    createMap("old", "gone"),
  )

  await page.rerender(createMap("first", "second"))
  await page.rerender(createMap("second", "first"))
  expect(readTabStops(page.container)).toEqual(["second"])

  await userEvent.tab()
  await userEvent.keyboard("{ArrowRight}")
  expect(onChoose.mock.calls).toEqual([["first"]])
  await page.unmount()
})

test("a repeated monitor is left out, and the first one stays", async () => {
  const page = await renderForAgent(
    <DisplayMap
      displays={[
        ...createRow("one", "two"),
        createDisplay("one", [3840, 0, 1920, 1080], {
          name: "Again",
        }),
      ]}
      label="Monitors"
      onChoose={() => undefined}
    />,
  )

  expect(
    page.canvas
      .getAllByRole("radio")
      .map((option: HTMLElement) => option.title),
  ).toEqual(["Left: Model one", "Right: Model two"])
  await page.unmount()
})

test("the tooltip says everything, and no monitors draw nothing", async () => {
  const page = await renderForAgent(
    <DisplayMap
      displays={[
        createDisplay("one", [0, 0, 1920, 1080], {
          detail: "1920 x 1080",
          status: "HDR on",
        }),
        createDisplay("two", [1920, 0, 1920, 1080], {
          detail: "",
        }),
      ]}
      label="Monitors"
    />,
  )

  expect(
    page.canvas
      .getAllByRole("listitem")
      .map((item: HTMLElement) => item.title),
  ).toEqual([
    "Left: Model one, 1920 x 1080, HDR on",
    "Right: Model two",
  ])

  await page.rerender(
    <DisplayMap displays={[]} label="Monitors" />,
  )
  expect(page.container.textContent).toBe("")
  expect(page.container.firstElementChild).toBeNull()
  await page.unmount()
})

test("a monitor that was unplugged under the pointer is reported again when it returns", async () => {
  const onPoint = vi.fn()
  const createMap = (...ids: readonly string[]) => (
    <DisplayMap
      displays={createRow(...ids)}
      label="Monitors"
      onChoose={() => {}}
      onPoint={onPoint}
    />
  )
  const page = await renderForAgent(createMap("one"))
  const pointAtMonitor = () => {
    page.container
      .querySelector("[role=radio]")
      ?.dispatchEvent(
        new PointerEvent("pointerover", { bubbles: true }),
      )
  }

  pointAtMonitor()
  await page.rerender(createMap())
  await page.rerender(createMap("one"))
  pointAtMonitor()
  expect(onPoint.mock.calls).toEqual([
    ["one"],
    [null],
    ["one"],
  ])
  await page.unmount()
})

test("a map that closes under the pointer points at nothing", async () => {
  const onPoint = vi.fn()
  const page = await renderForAgent(
    <DisplayMap
      displays={createRow("one", "two")}
      label="Monitors"
      onPoint={onPoint}
    />,
  )

  point(
    page.container.querySelector("[data-display-map-id]"),
  )
  await page.unmount()
  expect(onPoint.mock.calls).toEqual([["one"], [null]])
})

test("Tab leaves the map from a choice the caller refused, and never enters one", async () => {
  const createPage = (selectedId: string | null) => (
    <>
      <button type="button">Before</button>
      <DisplayMap
        displays={createRow("one", "two", "three")}
        label="Monitors"
        onChoose={() => {}}
        selectedId={selectedId}
      />
      <button type="button">After</button>
    </>
  )
  const page = await renderForAgent(createPage("one"))
  const readFocus = () =>
    document.activeElement?.textContent

  await userEvent.tab()
  await userEvent.tab()
  await userEvent.keyboard("{ArrowRight}{ArrowRight}")
  await userEvent.tab()
  expect(readFocus()).toBe("After")
  expect(readTabStops(page.container)).toEqual(["one"])

  await userEvent.tab({ shift: true })
  await userEvent.keyboard("{ArrowRight}")
  await userEvent.tab({ shift: true })
  expect(readFocus()).toBe("Before")

  await page.rerender(createPage(null))
  expect(readTabStops(page.container)).toEqual(["one"])
  await page.unmount()
})

test("a monitor that got another position is measured again", async () => {
  const createMap = (mainTop: number) => (
    <div style={{ width: 88 }}>
      <DisplayMap
        displays={[
          createDisplay("main", [0, mainTop, 2000, 1000], {
            isPrimary: true,
          }),
          createDisplay("panel", [0, 1000, 1000, 1000]),
          createDisplay("other", [1000, 1000, 1000, 1000]),
        ]}
        label="Monitors"
        onChoose={() => undefined}
      />
    </div>
  )
  const page = await renderForAgent(createMap(0))
  const line = page.container.querySelector(
    "[data-display-map-id=panel] span",
  )
  const readLine = () => ({
    isBlank:
      line !== null &&
      getComputedStyle(line).opacity === "0",
    position: line?.textContent,
  })

  // The same monitor, the same size, and another word.
  expect(readLine()).toEqual({
    isBlank: true,
    position: "Bottom left",
  })
  await page.rerender(createMap(2000))
  expect(readLine()).toEqual({
    isBlank: false,
    position: "Top left",
  })
  await page.rerender(createMap(0))
  expect(readLine()).toEqual({
    isBlank: true,
    position: "Bottom left",
  })
  await page.unmount()
})

test("a font that loads late is measured, until the map is gone", async () => {
  const page = await renderForAgent(
    <div style={{ width: 120 }}>
      <DisplayMap
        displays={createRow("one", "two")}
        label="Monitors"
        onChoose={() => undefined}
      />
    </div>,
  )
  const line = page.container.querySelector<HTMLElement>(
    "[role=radio] span",
  )
  const readOpacity = () =>
    line === null ? null : getComputedStyle(line).opacity
  const scrollWidth = vi.fn(() => 1000)

  expect(readOpacity()).toBe("1")
  // A wider font in a line of the same size, which no observer reports.
  Object.defineProperty(line, "scrollWidth", {
    get: scrollWidth,
  })
  await act(async () => {
    document.fonts.dispatchEvent(new Event("loadingdone"))
  })
  expect(readOpacity()).toBe("0")

  await page.unmount()
  scrollWidth.mockClear()
  document.fonts.dispatchEvent(new Event("loadingdone"))
  expect(scrollWidth).not.toHaveBeenCalled()
})

test("the map draws where the document has no fonts", async () => {
  Object.defineProperty(document, "fonts", {
    configurable: true,
    value: undefined,
  })

  try {
    const page = await renderForAgent(
      <DisplayMap
        displays={createRow("one")}
        label="Monitors"
        onChoose={() => undefined}
      />,
    )
    expect(
      page.container.querySelectorAll("[role=radio]"),
    ).toHaveLength(1)
    await page.unmount()
  } finally {
    Reflect.deleteProperty(document, "fonts")
  }
})
