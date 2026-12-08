/**
 * A `content-visibility: auto` region in Chromium. Whether its content
 * is drawn, and so named, is asked of an element with a box in it,
 * through `checkVisibility`, which Chromium answers as it is now. A
 * region that holds its label alone has no such element, so its text
 * is always hidden; a consumer wraps the label in an element. Each case
 * has both: the label alone, always hidden, and the label in a
 * `<span>`, named as Chromium names it.
 */

import { afterEach, expect, test } from "vitest"

import { readChromiumTexts } from "../../testHelpers/chromiumText.ts"

import { createAgentBridge } from "./createAgentBridge.ts"
import { createAgentRegistry } from "./createAgentRegistry.ts"
import { readNameFromDom } from "./names.ts"

// A bridge starts before any list mounts, as a provider does.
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

/** The first match in any of `scopes`. */
const find = (
  scopes: ParentNode | readonly ParentNode[],
  selector: string,
) => {
  for (const scope of [scopes].flat()) {
    const found = scope.querySelector(selector)

    if (found) {
      return found
    }
  }

  throw new Error(`Nothing matches ${selector}`)
}

const waitForFrames = async (count: number) => {
  for (let index = 0; index < count; index += 1) {
    await new Promise(requestAnimationFrame)
  }
}

/**
 * Two options for a case, in a listbox: `<id>-text`, whose region holds
 * its label alone, and `<id>-wrapped`, whose region holds it in a
 * `<span>`.
 */
const optionPair = (
  id: string,
  label = "Owned",
  regionStyle = "",
) =>
  `<div role="listbox"><div id="${id}-text" role="option"><div style="content-visibility: auto; ${regionStyle}">${label}</div></div><div id="${id}-wrapped" role="option"><div style="content-visibility: auto; ${regionStyle}"><span>${label}</span></div></div></div>`

/**
 * A wrapped label's name: one Chromium and the engine share, or each
 * one's where they differ. Chromium's is `null` where it depends on
 * whether its accessibility tree read the region while it drew: the
 * tree keeps that name after the region skips.
 */
type ExpectedName =
  | string
  | { chromium: string | null; engine: string }

/**
 * Each case's two options in `scope`: the label alone always gives
 * nothing, with hidden text; the wrapped label gives `expected`, as
 * Chromium does, read in one batch.
 */
const expectPairs = async (
  scope: ParentNode | readonly ParentNode[],
  expected: Readonly<Record<string, ExpectedName>>,
) => {
  const ids = Object.keys(expected)

  const wrapped = ids.map((id) =>
    find(scope, `#${id}-wrapped`),
  )

  const chromium = await readChromiumTexts(wrapped)

  expect(
    ids.map((id, index) => [
      id,
      chromium[index]?.name,
      readNameFromDom(wrapped[index] as Element).text,
    ]),
  ).toEqual(
    ids.map((id, index) => {
      const name = expected[id] ?? ""

      return typeof name === "string"
        ? [id, name, name]
        : [
            id,
            name.chromium ?? chromium[index]?.name,
            name.engine,
          ]
    }),
  )

  expect(
    ids.map((id) => [
      id,
      readNameFromDom(find(scope, `#${id}-text`)),
    ]),
  ).toEqual(
    ids.map((id) => [
      id,
      { hasHiddenText: true, text: "" },
    ]),
  )
}

test("a region's wrapped label is named as Chromium names it, onscreen, near, and far, under clips, a fixed element, and scrollers, in a list item and a top-layer popover; its label alone is hidden", async () => {
  const container = mount(`
    ${optionPair("onscreen")}
    <ul role="listbox">
      <li id="item-text" role="option" style="content-visibility: auto">Label</li>
      <li id="item-wrapped" role="option" style="content-visibility: auto"><span>Label</span></li>
    </ul>
    <div style="overflow: clip; height: 35px"><div style="height: 1400px"></div>${optionPair("clip")}</div>
    <div style="overflow: clip; overflow-clip-margin: 20px; height: 35px">${optionPair("clipMargin")}</div>
    <div style="overflow-x: clip">${optionPair("clipX")}</div>
    <div style="display: contents; overflow: hidden">${optionPair("contentsClip")}</div>
    <div style="position: fixed; top: 0; left: 0">${optionPair("fixed")}</div>
    <div style="content-visibility: auto; overflow: clip; height: 35px"><div style="height: 1400px"></div>${optionPair("nested")}</div>
    <div style="overflow: auto; height: 35px"><div style="height: 1400px"></div>${optionPair("scrolledFar")}</div>
    <div class="scroller" style="overflow: auto; height: 40px">${optionPair("scrolledNear")}<div style="height: 400px"></div></div>
    <div popover="manual" class="popover">${optionPair("popover")}</div>
    <div style="height: ${innerHeight + 40}px"></div>
    ${optionPair("near")}
    <div style="height: ${innerHeight * 3}px"></div>
    ${optionPair("far")}
  `)

  find(container, ".scroller").scrollTop = 200
  ;(
    find(container, ".popover") as HTMLElement
  ).showPopover()

  // `content-visibility: auto` skips its content until a frame finds
  // it near the viewport.
  await waitForFrames(3)

  // Chromium skips a region a clip keeps far from view, and draws the
  // rest: one just scrolled out of a scroller is within its margin.
  await expectPairs(container, {
    clip: "",
    clipMargin: "Owned",
    clipX: "Owned",
    contentsClip: "Owned",
    far: "",
    fixed: "Owned",
    item: "Label",
    near: "Owned",
    nested: "",
    onscreen: "Owned",
    popover: "Owned",
    scrolledFar: "",
    scrolledNear: "Owned",
  })
})

test("a region in the viewport that an open details' ::details-content clips far away: its wrapped label is hidden, as in Chromium, and its label alone too", async () => {
  const container = mount(`
    <style>#clipped::details-content { overflow: clip; height: 30px; }</style>
    <details open id="clipped">
      <summary>Summary</summary>
      <div style="height: 1400px"></div>
      ${optionPair("inside", "Owned", "contain-intrinsic-size: 20px")}
    </details>
    <div style="height: 4000px"></div>
  `)

  const option = find(container, "#inside-wrapped")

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

  await expectPairs(container, { inside: "" })
})

test("regions in a frame mirrored upside down: the wrapped label at the frame's bottom, drawn at the top of the page, is named, and at its top, drawn far below, is not, as in Chromium; each label alone is hidden", async () => {
  const frame = document.createElement("iframe")

  frame.style.cssText = `display: block; transform: scaleY(-1); width: 300px; height: ${innerHeight * 4}px; border: 7px solid; border-top-width: 1px`

  document.body.append(frame)

  const frameDocument = frame.contentDocument

  if (!frameDocument) {
    throw new Error("The frame has no document")
  }

  frameDocument.body.style.margin = "0"

  frameDocument.body.innerHTML = `${optionPair("top")}<div style="height: ${innerHeight * 4 - 160}px"></div>${optionPair("bottom", "Bottom")}`

  await waitForFrames(3)

  await expectPairs(frameDocument, {
    bottom: "Bottom",
    top: "",
  })
})

test("a scroll during a read leaves a skipped region's wrapped label hidden until Chromium draws it, and then it is named; its label alone stays hidden", async () => {
  const container = mount(`
    <div class="scroller" style="overflow: auto; height: 60px">
      <div style="height: 3000px"></div>
      ${optionPair("scrolled")}
    </div>
  `)

  const scroller = find(container, ".scroller")

  const wrapped = find(container, "#scrolled-wrapped")

  const span = find(wrapped, "span")

  const text = find(container, "#scrolled-text")

  await waitForFrames(3)

  const registry = createAgentRegistry({
    generation: "test",
  })

  const names: unknown[] = []

  registry.register({
    component: "Tabs",
    getChoices: () => {
      // The page scrolls the region into view during the read.
      scroller.scrollTop = 3000

      names.push([
        readNameFromDom(wrapped).text,
        readNameFromDom(text),
      ])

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
  expect(names).toEqual([
    ["", { hasHiddenText: true, text: "" }],
  ])

  for (
    let frame = 0;
    !span.checkVisibility({ contentVisibilityAuto: true });
    frame += 1
  ) {
    if (frame > 60) {
      throw new Error("Chromium never drew the region")
    }

    await new Promise(requestAnimationFrame)
  }

  bridge.snapshot()

  expect(names.at(-1)).toEqual([
    "Owned",
    { hasHiddenText: true, text: "" },
  ])

  await expectPairs(container, { scrolled: "Owned" })
})

/**
 * An open root, a closed root, and a frame, each far below the
 * viewport, and the pair of options for each, onscreen.
 */
const mountMoves = () => {
  const container = mount(`
    ${optionPair("open")}
    ${optionPair("closed")}
    ${optionPair("frame")}
    <div style="height: ${innerHeight * 6}px"></div>
    <div class="open-host"></div>
    <div class="closed-host"></div>
    <iframe></iframe>
  `)

  const open = find(container, ".open-host").attachShadow({
    mode: "open",
  })

  const closed = find(
    container,
    ".closed-host",
  ).attachShadow({
    mode: "closed",
  })

  const frameDocument = (
    find(container, "iframe") as HTMLIFrameElement
  ).contentDocument

  if (!frameDocument) {
    throw new Error("The frame has no document")
  }

  const destinations = [
    ["open", open],
    ["closed", closed],
    ["frame", frameDocument.body],
  ] as const

  /** A case's listbox, which holds its two options. */
  const findList = (scope: ParentNode, id: string) =>
    find(scope, `#${id}-text`).parentElement as Element

  const moveIn = () => {
    for (const [id, destination] of destinations) {
      destination.append(findList(container, id))
    }
  }

  const moveBack = () => {
    for (const [id, destination] of destinations) {
      container.prepend(findList(destination, id))
    }
  }

  return {
    closed,
    container,
    frameDocument,
    moveBack,
    moveIn,
    open,
  }
}

test("a frame drawn in a region, then pushed far below, is skipped with it: an option in the frame, its label wrapped, is hidden, where Chromium still names it from the frame's last layout; in a region onscreen it is named, as in Chromium", async () => {
  const container = mount(`
    <div style="content-visibility: auto"><iframe class="onscreen"></iframe></div>
    <div class="spacer"></div>
    <div style="content-visibility: auto"><iframe class="far"></iframe></div>
  `)

  const frameDocuments = [".onscreen", ".far"].map(
    (selector) => {
      const frameDocument = (
        find(container, selector) as HTMLIFrameElement
      ).contentDocument

      if (!frameDocument) {
        throw new Error("The frame has no document")
      }

      frameDocument.body.innerHTML = `<div role="listbox"><div role="option"><span>Frame text</span></div></div>`

      return frameDocument
    },
  )

  // Drawn first, then pushed far below: Chromium no longer draws the
  // frame, but the frame's document keeps its last layout, which a
  // frame never drawn does not have.
  await waitForFrames(3)

  ;(
    find(container, ".spacer") as HTMLElement
  ).style.height = `${innerHeight * 6}px`

  await waitForFrames(3)

  const options = frameDocuments.map((frameDocument) =>
    find(frameDocument, "[role=option]"),
  )

  const chromium = await readChromiumTexts(options)

  expect(
    options.map((option, index) => [
      chromium[index]?.name,
      readNameFromDom(option),
    ]),
  ).toEqual([
    [
      "Frame text",
      { hasHiddenText: false, text: "Frame text" },
    ],
    // Intended: the frame element is skipped, so nothing in the frame
    // is drawn, whatever Chromium's tree reads from the frame.
    ["Frame text", { hasHiddenText: true, text: "" }],
  ])

  const farFrame = find(container, ".far")

  expect([
    farFrame.checkVisibility(),
    farFrame.checkVisibility({
      contentVisibilityAuto: true,
    }),
  ]).toEqual([true, false])
})

test("a region moved into an open root, a closed root, or a frame far below is skipped there: its wrapped label is hidden, as in Chromium, and its label alone too", async () => {
  const { closed, frameDocument, moveIn, open } =
    mountMoves()

  await waitForFrames(3)

  moveIn()

  await waitForFrames(3)

  await expectPairs([open, closed, frameDocument], {
    closed: "",
    frame: "",
    open: "",
  })
})

test("a region moved far below and back is named again by its wrapped label, as in Chromium, and its label alone stays hidden", async () => {
  const { container, moveBack, moveIn } = mountMoves()

  await waitForFrames(3)

  moveIn()

  await waitForFrames(3)

  moveBack()

  await waitForFrames(3)

  await expectPairs(container, {
    closed: "Owned",
    frame: "Owned",
    open: "Owned",
  })
})

test("a region skipped with no event Chromium's page can hear: made hidden, moved far below, and made auto again; moved far below while the page swallows the event; or in a panel with display: none. Its wrapped label follows Chromium, and its label alone is hidden", async () => {
  // A page listener, before any other, that stops each event saying a
  // region now skips.
  const swallow = (event: Event) => {
    if ((event as { skipped?: unknown }).skipped === true) {
      event.stopImmediatePropagation()
    }
  }

  addEventListener(
    "contentvisibilityautostatechange",
    swallow,
    {
      capture: true,
    },
  )

  try {
    const container = mount(`
      <div class="toggled">${optionPair("toggled")}</div>
      <div class="swallowed">${optionPair("swallowed")}</div>
      <div class="panel">${optionPair("panel")}</div>
    `)

    await waitForFrames(3)

    const toggledRegions = [
      ...find(
        container,
        ".toggled",
      ).querySelectorAll<HTMLElement>(
        "[role=option] > div",
      ),
    ]

    for (const region of toggledRegions) {
      region.style.contentVisibility = "hidden"
    }

    await waitForFrames(2)

    for (const selector of [".toggled", ".swallowed"]) {
      ;(
        find(container, selector) as HTMLElement
      ).style.marginTop = `${innerHeight * 6}px`
    }

    await waitForFrames(2)

    for (const region of toggledRegions) {
      region.style.contentVisibility = "auto"
    }

    ;(
      find(container, ".panel") as HTMLElement
    ).style.display = "none"

    await waitForFrames(3)

    await expectPairs(container, {
      // A closed panel hides the control, not its name: the wrapped
      // label's `<span>` decides, never the region.
      panel: { chromium: "", engine: "Owned" },
      // Drawn, then skipped: whatever Chromium's tree kept.
      swallowed: { chromium: null, engine: "" },
      toggled: "",
    })

    // Skipped, as Chromium lays it out now.
    expect(
      find(
        container,
        "#swallowed-wrapped span",
      ).checkVisibility({
        contentVisibilityAuto: true,
      }),
    ).toBe(false)
  } finally {
    removeEventListener(
      "contentvisibilityautostatechange",
      swallow,
      { capture: true },
    )
  }
})

test("a region asks the elements a slot in it renders, as in Chromium", async () => {
  const container = mount(`
    <div role="listbox"><div id="slot-onscreen" role="option">Owned <b>Bold</b></div><div id="slot-text" role="option">Owned</div></div>
    <div style="height: ${innerHeight * 3}px"></div>
    <div role="listbox"><div id="slot-far" role="option">Owned <b>Bold</b></div></div>
  `)

  const options = [
    ...container.querySelectorAll("[role=option]"),
  ]

  // Light-DOM text renders through the slot, whose parent is the
  // region: only the slotted `<b>` has a box to ask. A region that
  // slots its text alone has nothing to ask, so its text is hidden
  // where Chromium draws and names it: intended, as for a region that
  // holds its label alone.
  for (const option of options) {
    option.attachShadow({
      mode: "open",
    }).innerHTML = `<div style="content-visibility: auto"><slot></slot></div>`
  }

  await waitForFrames(3)

  const chromium = await readChromiumTexts(options)

  expect(
    options.map((option, index) => [
      option.id,
      chromium[index]?.name,
      readNameFromDom(option),
    ]),
  ).toEqual([
    [
      "slot-onscreen",
      "Owned Bold",
      { hasHiddenText: false, text: "Owned Bold" },
    ],
    [
      "slot-text",
      "Owned",
      { hasHiddenText: true, text: "" },
    ],
    ["slot-far", "", { hasHiddenText: true, text: "" }],
  ])
})
