import { runInNewContext } from "node:vm"
import { describe, expect, it } from "vitest"

import {
  describeInnerPages,
  isNeverLoading,
  waitForFonts,
  waitForInnerPages,
} from "./innerPages.js"
import { isStoryRenderSettled } from "./storyRenderPhase.js"

const STORY_URL = "http://127.0.0.1:1/iframe.html?id=inner"

/** An `<iframe>` element with these attributes. */
const createElement = (attributes) => ({
  getAttribute: (name) => attributes[name] ?? null,
})

/** A frame that records, in order, what was waited for. */
const createFrame = ({
  attributes = { src: STORY_URL },
  fails,
  isDetached = false,
  url = STORY_URL,
} = {}) => {
  const waits = []
  const state = { url }
  const record = async (name) => {
    waits.push(name)

    if (fails === name) {
      throw new Error(`${name} timed out`)
    }
  }

  return {
    frameElement: async () => ({
      evaluate: async (predicate) =>
        predicate(createElement(attributes)),
    }),
    isDetached: () => isDetached,
    url: () => state.url,
    waitForFunction: (predicate) =>
      record(
        predicate === isStoryRenderSettled
          ? "story"
          : "fonts",
      ),
    waitForLoadState: (loadState) => record(loadState),
    waitForURL: async (matches) => {
      await record("address")
      state.url = STORY_URL
      expect(matches(new URL("about:blank"))).toBe(false)
      expect(matches(new URL(STORY_URL))).toBe(true)
    },
    waits,
  }
}

const createPage = (...innerFrames) => {
  const mainFrame = createFrame()

  return {
    frames: () => [mainFrame, ...innerFrames],
    mainFrame: () => mainFrame,
  }
}

describe("waitForInnerPages", () => {
  it("waits for the inner story first, and then for its fonts", async () => {
    const frame = createFrame()

    expect(
      await waitForInnerPages({ page: createPage(frame) }),
    ).toEqual([])
    expect(frame.waits).toEqual(["load", "story", "fonts"])
  })

  it("waits for every inner page, and not for the outer one", async () => {
    const frames = [createFrame(), createFrame()]
    const page = createPage(...frames)

    await waitForInnerPages({ page })

    expect(frames.map(({ waits }) => waits.length)).toEqual(
      [3, 3],
    )
    expect(page.mainFrame().waits).toEqual([])
  })

  it("waits for the address of an inner page that has not begun to load", async () => {
    const frame = createFrame({ url: "" })

    await waitForInnerPages({ page: createPage(frame) })

    expect(frame.waits).toEqual([
      "address",
      "load",
      "story",
      "fonts",
    ])
  })

  it.each([
    [
      "a lazy page outside the viewport",
      { loading: "lazy", src: STORY_URL },
    ],
    ["a page without an address", {}],
  ])("does not wait for %s", async (_, attributes) => {
    const frame = createFrame({
      attributes,
      url: "about:blank",
    })

    expect(
      await waitForInnerPages({ page: createPage(frame) }),
    ).toEqual([])
    expect(frame.waits).toEqual([])
  })

  it.each(["load", "story", "fonts"])(
    "names a page whose wait for %s ends without it",
    async (fails) => {
      expect(
        await waitForInnerPages({
          page: createPage(
            createFrame(),
            createFrame({ fails }),
          ),
        }),
      ).toEqual([STORY_URL])
    },
  )

  it("says nothing about a page that went away", async () => {
    expect(
      await waitForInnerPages({
        page: createPage(
          createFrame({ fails: "story", isDetached: true }),
        ),
      }),
    ).toEqual([])
  })
})

// Playwright sends the source of these functions to the page, so a reference
// to anything in the module's scope would throw there.
describe("the functions that run in the page", () => {
  it("wait for the fonts from their source alone", async () => {
    const fonts = Promise.withResolvers()
    let isReady = false
    const waiting = runInNewContext(
      `(${waitForFonts.toString()})()`,
      { document: { fonts: { ready: fonts.promise } } },
    ).then((value) => {
      isReady = value
    })

    await Promise.resolve()
    expect(isReady).toBe(false)

    fonts.resolve()
    await waiting
    expect(isReady).toBe(true)
  })

  it("tell from their source alone whether a page never loads", () => {
    const run = (attributes) =>
      runInNewContext(
        `(${isNeverLoading.toString()})(element)`,
        { element: createElement(attributes) },
      )

    expect(run({ src: STORY_URL })).toBe(false)
    expect(run({ loading: "lazy", src: STORY_URL })).toBe(
      true,
    )
    expect(run({})).toBe(true)
  })
})

describe("describeInnerPages", () => {
  it("says nothing when every page settled", () => {
    expect(
      describeInnerPages({
        fileName: "a.png",
        unsettledUrls: [],
      }),
    ).toEqual([])
  })

  it("names the shot and the first page, as a workflow warning in CI", () => {
    const lines = describeInnerPages({
      env: { GITHUB_ACTIONS: "true" },
      fileName: "a.png",
      unsettledUrls: [STORY_URL, ""],
    })

    expect(lines).toHaveLength(1)
    expect(lines[0]).toMatch(
      /^::warning::\[vrt\] a\.png: 2 /,
    )
    expect(lines[0]).toContain(STORY_URL)
  })
})
