import { afterEach, describe, expect, it } from "vitest"

import {
  isStoryRenderSettled,
  SETTLED_RENDER_PHASES,
  STORY_RENDER_TIMEOUT_MS,
  waitForStoryRender,
} from "./storyRenderPhase.js"

const setPreview = (preview) => {
  globalThis.__STORYBOOK_PREVIEW__ = preview
}

afterEach(() => {
  delete globalThis.__STORYBOOK_PREVIEW__
})

describe("isStoryRenderSettled", () => {
  it.each(["finished", "errored", "aborted"])(
    "is settled once the render is %s",
    (phase) => {
      setPreview({ currentRender: { phase } })

      expect(
        isStoryRenderSettled(SETTLED_RENDER_PHASES),
      ).toBe(true)
    },
  )

  // Storybook 10's StoryRender phases, in order, up to the last one before
  // `finished`. `playing` is the one the PathValueInput shot was taken in.
  it.each([
    "preparing",
    "loading",
    "beforeEach",
    "rendering",
    "playing",
    "played",
    "completing",
    "completed",
    "afterEach",
  ])("is not settled while the render is %s", (phase) => {
    setPreview({ currentRender: { phase } })

    expect(
      isStoryRenderSettled(SETTLED_RENDER_PHASES),
    ).toBe(false)
  })

  it("is not settled while the preview has no current render", () => {
    setPreview({ currentRender: undefined })

    expect(
      isStoryRenderSettled(SETTLED_RENDER_PHASES),
    ).toBe(false)
  })

  it("has nothing to wait for on a page with no Storybook preview", () => {
    expect(
      isStoryRenderSettled(SETTLED_RENDER_PHASES),
    ).toBe(true)
  })
})

/**
 * A page whose render moves through `phases`, one per poll. When no phase
 * settles, the render is left in the last one and the wait times out the
 * way Playwright's does.
 */
const createPage = (phases) => {
  const calls = { evaluate: 0, waitForFunction: [] }

  return {
    calls,
    evaluate: async (pageFunction) => {
      calls.evaluate += 1

      return pageFunction()
    },
    waitForFunction: async (
      pageFunction,
      argument,
      options,
    ) => {
      calls.waitForFunction.push({ argument, options })

      const isSettled = phases.some((phase) => {
        setPreview({ currentRender: { phase } })

        return pageFunction(argument)
      })

      if (!isSettled) {
        const error = new Error(
          `page.waitForFunction: Timeout ${options.timeout}ms exceeded.`,
        )

        error.name = "TimeoutError"

        throw error
      }

      return true
    },
  }
}

describe("waitForStoryRender", () => {
  it("waits through the play function until the render is finished", async () => {
    const page = createPage([
      "rendering",
      "playing",
      "completing",
      "completed",
      "afterEach",
      "finished",
    ])

    await expect(
      waitForStoryRender({ page }),
    ).resolves.toEqual({ isSettled: true })
    expect(page.calls.waitForFunction).toEqual([
      {
        argument: SETTLED_RENDER_PHASES,
        options: { timeout: STORY_RENDER_TIMEOUT_MS },
      },
    ])
    expect(page.calls.evaluate).toBe(0)
  })

  it("passes a caller's bound through", async () => {
    const page = createPage(["finished"])

    await waitForStoryRender({ page, timeout: 1_234 })

    expect(page.calls.waitForFunction[0].options).toEqual({
      timeout: 1_234,
    })
  })

  it("reports the phase a play that never ends was stuck in, instead of failing the shot", async () => {
    const page = createPage(["rendering", "playing"])

    await expect(
      waitForStoryRender({ page }),
    ).resolves.toEqual({
      isSettled: false,
      phase: "playing",
    })
  })

  it("reports an unknown phase when the page cannot be read after the bound", async () => {
    const page = {
      evaluate: async () => {
        throw new Error("Target page has been closed")
      },
      waitForFunction: async () => {
        const error = new Error("Timeout exceeded")

        error.name = "TimeoutError"

        throw error
      },
    }

    await expect(
      waitForStoryRender({ page }),
    ).resolves.toEqual({ isSettled: false, phase: null })
  })

  it("rethrows anything that is not the bound running out", async () => {
    const page = {
      evaluate: async () => null,
      waitForFunction: async () => {
        throw new Error("Target crashed")
      },
    }

    await expect(
      waitForStoryRender({ page }),
    ).rejects.toThrow("Target crashed")
  })
})
