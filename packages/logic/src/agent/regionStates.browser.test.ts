/**
 * A `content-visibility: auto` region in Chromium: whether its content
 * is drawn, and so named, comes from an element with a box in it,
 * through `checkVisibility`, or, for a region with none, such as one
 * holding text alone, from the state Chromium last gave through
 * `contentvisibilityautostatechange`. Each name is compared with
 * Chromium's own.
 */

import { afterEach, expect, test } from "vitest"

import { readChromiumTexts } from "../../testHelpers/chromiumText.ts"

import { createAgentBridge } from "./createAgentBridge.ts"
import { createAgentRegistry } from "./createAgentRegistry.ts"
import { readNameFromDom } from "./names.ts"
import { readRegionSkipped } from "./regionStates.ts"

// A bridge starts before any list mounts, as a provider does, and
// listens to the document's region states from then on.
createAgentBridge(
  createAgentRegistry({ generation: "test" }),
)

afterEach(() => {
  scrollTo(0, 0)

  document.body.replaceChildren()
})

const mount = (html: string) => {
  const container = document.createElement("div")

  container.innerHTML = html

  document.body.append(container)

  return container
}

const find = (container: ParentNode, selector: string) => {
  const found = container.querySelector(selector)

  if (!found) {
    throw new Error(`Nothing matches ${selector}`)
  }

  return found
}

const waitForFrames = async (count: number) => {
  for (let index = 0; index < count; index += 1) {
    await new Promise(requestAnimationFrame)
  }
}

/** Waits until Chromium has said whether `region` skips, as `isSkipped`. */
const waitForRegionState = async (
  region: Element,
  isSkipped: boolean,
) => {
  for (let frame = 0; frame < 60; frame += 1) {
    if (readRegionSkipped(region) === isSkipped) {
      return
    }

    await new Promise(requestAnimationFrame)
  }

  throw new Error(
    `The region never had skipped=${isSkipped}`,
  )
}

/**
 * Each option's name from the engine and from Chromium, read in one
 * batch, since each protocol round trip is slow on a busy runner.
 */
const readNamesBothWays = async (
  options: readonly Element[],
) => {
  const chromium = await readChromiumTexts(options)

  return {
    chromium: options.map((option, index) => [
      option.id,
      chromium[index]?.name,
    ]),
    engine: options.map((option) => [
      option.id,
      readNameFromDom(option).text,
    ]),
  }
}

const listOptions = (container: ParentNode) => [
  ...container.querySelectorAll("[role=option]"),
]

const WRAPPERS = {
  bare: "Wrapped",
  beside: `<span style="display: contents">Wrapped</span><i></i>`,
  contents: `<span style="display: contents">Wrapped</span>`,
  nested: `<span style="display: contents"><span style="display: contents">Wrapped</span></span>`,
  normal: `<span>Wrapped</span>`,
}

const mountRegions = (where: string) =>
  `<div role="listbox">${Object.entries(WRAPPERS)
    .map(
      ([kind, html]) =>
        `<div id="${where}-${kind}" role="option"><div style="content-visibility: auto">${html}</div></div>`,
    )
    .join("")}</div>`

test("text in a content-visibility: auto region is drawn wherever Chromium lays out the region's content, onscreen or near it, and hidden where it skips, bare, wrapped, or beside an element, as in Chromium", async () => {
  const container = mount(`
    ${mountRegions("onscreen")}
    <div style="height: ${innerHeight + 40}px"></div>
    ${mountRegions("near")}
    <div style="height: ${innerHeight * 3}px"></div>
    ${mountRegions("far")}
  `)

  // `content-visibility: auto` skips its content until a frame finds
  // it near the viewport.
  await waitForFrames(3)

  const { chromium, engine } = await readNamesBothWays(
    listOptions(container),
  )

  expect(chromium).toEqual(
    ["onscreen", "near", "far"].flatMap((where) =>
      Object.keys(WRAPPERS).map((kind) => [
        `${where}-${kind}`,
        where === "far" ? "" : "Wrapped",
      ]),
    ),
  )

  expect(engine).toEqual(chromium)
})

test("an onscreen list item that is a content-visibility: auto region holding its label alone is named by it, as in Chromium", async () => {
  const container = mount(`
    <ul role="listbox">
      <li id="first" role="option" style="content-visibility: auto">Label</li>
      <li id="second" role="option" style="content-visibility: auto">Other <span style="display: contents">label</span></li>
    </ul>
  `)

  await waitForFrames(3)

  const { chromium, engine } = await readNamesBothWays(
    listOptions(container),
  )

  expect(chromium).toEqual([
    ["first", "Label"],
    ["second", "Other label"],
  ])

  expect(engine).toEqual(chromium)
})

/**
 * A region holding text alone, onscreen or within a viewport's height
 * of it, under an element that clips it, wholly or in part, or moves
 * it.
 */
const PLACED_REGIONS = {
  clip: `<div style="overflow: clip; height: 35px"><div style="height: 1400px"></div><div style="content-visibility: auto; contain-intrinsic-size: 20px">Owned</div></div>`,
  clipMargin: `<div style="overflow: clip; overflow-clip-margin: 20px; height: 35px"><div style="content-visibility: auto">Owned</div></div>`,
  clipX: `<div style="overflow-x: clip"><div style="content-visibility: auto">Owned</div></div>`,
  contentsClip: `<div style="display: contents; overflow: hidden"><div style="content-visibility: auto">Owned</div></div>`,
  fixed: `<div style="position: fixed; top: 0; left: 0"><div style="content-visibility: auto">Owned</div></div>`,
  nested: `<div style="content-visibility: auto; overflow: clip; height: 35px"><div style="height: 1400px"></div><div style="content-visibility: auto; contain-intrinsic-size: 20px">Owned</div></div>`,
  scrolledFar: `<div style="overflow: auto; height: 35px"><div style="height: 1400px"></div><div style="content-visibility: auto; contain-intrinsic-size: 20px">Owned</div></div>`,
  scrolledNear: `<div class="scroller" style="overflow: auto; height: 40px"><div style="content-visibility: auto">Owned</div><div style="height: 400px"></div></div>`,
}

test("text alone in a content-visibility: auto region under clips or a fixed element, or scrolled in a scroller, is drawn as Chromium draws it, and hidden where it skips", async () => {
  const container = mount(`
    <div role="listbox">
      ${Object.entries(PLACED_REGIONS)
        .map(
          ([kind, html]) =>
            `<div id="${kind}" role="option">${html}</div>`,
        )
        .join("")}
    </div>
  `)

  find(container, ".scroller").scrollTop = 200

  await waitForFrames(3)

  const { chromium, engine } = await readNamesBothWays(
    listOptions(container),
  )

  // Chromium skips a region a clip keeps far from view, and draws the
  // rest: a region just scrolled out of a scroller is within its
  // margin.
  expect(chromium).toEqual(
    Object.keys(PLACED_REGIONS).map((kind) => [
      kind,
      ["clip", "nested", "scrolledFar"].includes(kind)
        ? ""
        : "Owned",
    ]),
  )

  expect(engine).toEqual(chromium)

  expect(readNameFromDom(find(container, "#clip"))).toEqual(
    {
      hasHiddenText: true,
      text: "",
    },
  )
})

test("text alone in a content-visibility: auto region that a clip path hides whole is hidden once Chromium skips it, though Chromium's accessibility tree keeps the name it read while the region drew", async () => {
  const container = mount(`
    <div role="listbox"><div id="clipped" role="option"><div style="clip-path: inset(0 0 100% 0)"><div class="region" style="content-visibility: auto">Owned</div></div></div></div>
  `)

  const region = find(container, ".region")

  // Chromium draws the region for a frame, then skips it.
  await waitForRegionState(region, false)

  await waitForRegionState(region, true)

  await waitForFrames(3)

  expect(readRegionSkipped(region)).toBe(true)

  expect(
    readNameFromDom(find(container, "#clipped")),
  ).toEqual({
    hasHiddenText: true,
    text: "",
  })
})

test("text alone in a content-visibility: auto region in a top-layer popover is drawn, as in Chromium", async () => {
  const container = mount(`
    <div popover="manual" id="popover">
      <div role="listbox"><div id="popped" role="option"><div style="content-visibility: auto">Owned</div></div></div>
    </div>
  `)

  ;(
    find(container, "#popover") as HTMLElement
  ).showPopover()

  await waitForFrames(3)

  const { chromium, engine } = await readNamesBothWays(
    listOptions(container),
  )

  expect(chromium).toEqual([["popped", "Owned"]])

  expect(engine).toEqual(chromium)
})

test("text alone in a content-visibility: auto region in the viewport, but clipped far away by an open details' ::details-content, is hidden, as in Chromium", async () => {
  const container = mount(`
    <style>#clipped::details-content { overflow: clip; height: 30px; }</style>
    <details open id="clipped">
      <summary>Summary</summary>
      <div style="height: 1400px"></div>
      <div role="listbox"><div id="inside" role="option"><div style="content-visibility: auto; contain-intrinsic-size: 20px">Owned</div></div></div>
    </details>
    <div style="height: 4000px"></div>
  `)

  const option = find(container, "#inside")

  // The page scrolls to where the region lies, which the clip, now far
  // above, does not reach.
  scrollTo(0, option.getBoundingClientRect().top - 100)

  expect(
    option.getBoundingClientRect().top,
  ).toBeGreaterThan(0)

  expect(option.getBoundingClientRect().top).toBeLessThan(
    innerHeight,
  )

  await waitForFrames(3)

  const { chromium, engine } = await readNamesBothWays([
    option,
  ])

  expect(chromium).toEqual([["inside", ""]])

  expect(engine).toEqual(chromium)
})

test("text alone in a content-visibility: auto region in a frame mirrored upside down is drawn where Chromium draws it: the frame's bottom, drawn at the top of the page, and not its top, drawn far below", async () => {
  const frame = document.createElement("iframe")

  frame.style.cssText = `display: block; transform: scaleY(-1); width: 300px; height: ${innerHeight * 4}px; border: 7px solid; border-top-width: 1px`

  document.body.append(frame)

  const frameDocument = frame.contentDocument

  if (!frameDocument) {
    throw new Error("The frame has no document")
  }

  // The engine's first read in the frame listens to its document, as
  // it does to every document a source renders in.
  frameDocument.body.innerHTML = `<button>First</button>`

  expect(
    readNameFromDom(find(frameDocument, "button")).text,
  ).toBe("First")

  frameDocument.body.style.margin = "0"

  frameDocument.body.insertAdjacentHTML(
    "beforeend",
    `<div role="listbox">
      <div id="top" role="option"><div style="content-visibility: auto">Owned</div></div>
      <div style="height: ${innerHeight * 4 - 120}px"></div>
      <div id="bottom" role="option"><div style="content-visibility: auto">Bottom</div></div>
    </div>`,
  )

  await waitForFrames(3)

  const { chromium, engine } = await readNamesBothWays(
    listOptions(frameDocument),
  )

  expect(chromium).toEqual([
    ["top", ""],
    ["bottom", "Bottom"],
  ])

  expect(engine).toEqual(chromium)
})

test("a scroll during a read leaves a skipped region hidden until Chromium draws it, and then it is named, as in Chromium", async () => {
  const container = mount(`
    <div class="scroller" style="overflow: auto; height: 60px">
      <div style="height: 3000px"></div>
      <div role="listbox"><div id="scrolled" role="option"><div class="region" style="content-visibility: auto; contain-intrinsic-size: 20px">Owned</div></div></div>
    </div>
  `)

  const scroller = find(container, ".scroller")

  const option = find(container, "#scrolled")

  const region = find(container, ".region")

  await waitForRegionState(region, true)

  expect((await readChromiumTexts([option]))[0]?.name).toBe(
    "",
  )

  const registry = createAgentRegistry({
    generation: "test",
  })

  const names: string[] = []

  registry.register({
    component: "Tabs",
    getChoices: () => {
      // The page scrolls the region into view during the read.
      scroller.scrollTop = 3000

      names.push(readNameFromDom(option).text)

      return []
    },
    kind: "singlePicker",
    label: "Sections",
    ownership: "component",
    read: () => "",
  })

  const bridge = createAgentBridge(registry)

  bridge.snapshot()

  // Chromium draws nothing new before its next rendering update.
  expect(names).toEqual([""])

  await waitForRegionState(region, false)

  bridge.snapshot()

  expect(names.at(-1)).toBe("Owned")

  expect((await readChromiumTexts([option]))[0]?.name).toBe(
    "Owned",
  )
})

test("Chromium's state for a region agrees with checkVisibility on an element in it, onscreen, far below, and after a scroll", async () => {
  const container = mount(`
    <div class="region" id="onscreen" style="content-visibility: auto"><span>Near</span></div>
    <div style="height: ${innerHeight * 4}px"></div>
    <div class="region" id="far" style="content-visibility: auto"><span>Far</span></div>
  `)

  const readStates = () =>
    [...container.querySelectorAll(".region")].map(
      (region) => [
        region.id,
        readRegionSkipped(region),
        !region.firstElementChild?.checkVisibility({
          contentVisibilityAuto: true,
        }),
      ],
    )

  const onscreen = find(container, "#onscreen")

  const far = find(container, "#far")

  await waitForRegionState(onscreen, false)

  await waitForRegionState(far, true)

  expect(readStates()).toEqual([
    ["onscreen", false, false],
    ["far", true, true],
  ])

  far.scrollIntoView()

  await waitForRegionState(far, false)

  await waitForRegionState(onscreen, true)

  expect(readStates()).toEqual([
    ["onscreen", true, true],
    ["far", false, false],
  ])
})

test("a region that settled in a shadow root before any read listened there stays hidden until its state next changes, and then is named, as in Chromium", async () => {
  const host = document.createElement("div")

  document.body.append(host)

  const root = host.attachShadow({ mode: "open" })

  root.innerHTML = `<div role="listbox"><div id="settled" role="option"><div class="region" style="content-visibility: auto">Owned</div></div></div>`

  const option = find(root, "#settled")

  const region = find(root, ".region") as HTMLElement

  await waitForFrames(3)

  // Chromium named it before the engine listened in the root, which
  // its first read now does.
  expect((await readChromiumTexts([option]))[0]?.name).toBe(
    "Owned",
  )

  expect(readNameFromDom(option)).toEqual({
    hasHiddenText: true,
    text: "",
  })

  region.style.marginTop = `${innerHeight * 4}px`

  await waitForRegionState(region, true)

  region.style.marginTop = ""

  await waitForRegionState(region, false)

  expect(readNameFromDom(option).text).toBe("Owned")

  expect((await readChromiumTexts([option]))[0]?.name).toBe(
    "Owned",
  )
})

test("a content-visibility: auto region asks the elements a slot in it renders, as in Chromium", async () => {
  const container = mount(`
    <div role="listbox"><div id="slot-onscreen" role="option">Owned <b>Bold</b></div></div>
    <div style="height: ${innerHeight * 3}px"></div>
    <div role="listbox"><div id="slot-far" role="option">Owned <b>Bold</b></div></div>
  `)

  const options = listOptions(container)

  // Light-DOM text renders through the slot, whose parent is the
  // region: only the slotted `<b>` has a box to ask.
  for (const option of options) {
    option.attachShadow({
      mode: "open",
    }).innerHTML = `<div style="content-visibility: auto"><slot></slot></div>`
  }

  await waitForFrames(3)

  const { chromium, engine } =
    await readNamesBothWays(options)

  expect(chromium).toEqual([
    ["slot-onscreen", "Owned Bold"],
    ["slot-far", ""],
  ])

  expect(engine).toEqual(chromium)
})

test("a region state event that page code dispatches is ignored", async () => {
  const container = mount(`
    <div style="height: ${innerHeight * 4}px"></div>
    <div role="listbox"><div id="forged" role="option"><div class="region" style="content-visibility: auto">Owned</div></div></div>
  `)

  const region = find(container, ".region")

  await waitForRegionState(region, true)

  const forged = new Event(
    "contentvisibilityautostatechange",
    {
      bubbles: true,
    },
  )

  Object.defineProperty(forged, "skipped", { value: false })

  region.dispatchEvent(forged)

  expect(readRegionSkipped(region)).toBe(true)

  expect(
    readNameFromDom(find(container, "#forged")),
  ).toEqual({
    hasHiddenText: true,
    text: "",
  })
})
