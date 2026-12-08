import { runInNewContext } from "node:vm"
import { afterEach, describe, expect, it } from "vitest"

import {
  describeStoryRender,
  ERROR_DISPLAY_CLASS,
  isStoryRenderSettled,
  STORY_RENDER_TIMEOUT_MS,
  waitForStoryRender,
} from "./storyRenderPhase.js"

/** A <body> whose class list holds `classNames`. */
const createDocument = (classNames = []) => ({
  body: {
    classList: {
      contains: (className) =>
        classNames.includes(className),
    },
  },
})

const setPage = ({ classNames = [], render }) => {
  globalThis.__STORYBOOK_PREVIEW__ =
    render === undefined
      ? undefined
      : { currentRender: render }
  globalThis.document = createDocument(classNames)
}

afterEach(() => {
  delete globalThis.__STORYBOOK_PREVIEW__
  delete globalThis.document
})

describe("isStoryRenderSettled", () => {
  it("is settled once the render is finished and no play is running", () => {
    setPage({
      render: {
        disableKeyListeners: false,
        phase: "finished",
      },
    })

    expect(isStoryRenderSettled()).toBe(true)
  })

  // Storybook 10's StoryRender phases before `finished`. `playing` is the
  // one the PathValueInput shot was taken in; `errored` and `aborted` both
  // continue to `finished`.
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
    "errored",
    "aborted",
  ])("is not settled while the render is %s", (phase) => {
    setPage({
      render: { disableKeyListeners: false, phase },
    })

    expect(isStoryRenderSettled()).toBe(false)
  })

  it("is not settled when a re-render finished while the first play is still running", () => {
    setPage({
      render: {
        disableKeyListeners: true,
        phase: "finished",
      },
    })

    expect(isStoryRenderSettled()).toBe(false)
  })

  it("is settled when a play threw and Storybook shows the error", () => {
    setPage({
      classNames: [ERROR_DISPLAY_CLASS],
      render: {
        disableKeyListeners: true,
        phase: "finished",
      },
    })

    expect(isStoryRenderSettled()).toBe(true)
  })

  it("is settled on a Storybook whose render has no play flag", () => {
    setPage({ render: { phase: "finished" } })

    expect(isStoryRenderSettled()).toBe(true)
  })

  it("is not settled while the preview has no current render", () => {
    setPage({ render: null })

    expect(isStoryRenderSettled()).toBe(false)
  })

  it("has nothing to wait for on a page with no Storybook preview", () => {
    expect(isStoryRenderSettled()).toBe(true)
  })

  // Playwright sends the function's source to the page, so a reference to
  // anything in this module's scope would throw there and fail every shot.
  it("runs from its source alone, as it does in the page", () => {
    const runInPage = (globals) =>
      runInNewContext(
        `(${isStoryRenderSettled.toString()})()`,
        globals,
      )

    expect(
      runInPage({
        __STORYBOOK_PREVIEW__: {
          currentRender: {
            disableKeyListeners: true,
            phase: "finished",
          },
        },
        document: createDocument([ERROR_DISPLAY_CLASS]),
      }),
    ).toBe(true)
    expect(
      runInPage({
        __STORYBOOK_PREVIEW__: {
          currentRender: {
            disableKeyListeners: true,
            phase: "finished",
          },
        },
        document: createDocument(),
      }),
    ).toBe(false)
  })
})

/**
 * A page whose render moves through `renders`, one per poll. When none
 * settles, the last one stays and the wait times out the way Playwright's
 * does.
 */
const createPage = ({ classNames = [], renders }) => {
  const calls = { waitForFunction: [] }

  return {
    calls,
    evaluate: async (pageFunction, argument) =>
      pageFunction(argument),
    waitForFunction: async (
      pageFunction,
      argument,
      options,
    ) => {
      calls.waitForFunction.push({ argument, options })

      const isSettled = renders.some((render) => {
        setPage({ classNames, render })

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
    const page = createPage({
      renders: [
        { disableKeyListeners: false, phase: "rendering" },
        { disableKeyListeners: true, phase: "playing" },
        { disableKeyListeners: false, phase: "completing" },
        { disableKeyListeners: false, phase: "afterEach" },
        { disableKeyListeners: false, phase: "finished" },
      ],
    })

    await expect(
      waitForStoryRender({ page }),
    ).resolves.toEqual({
      hasErrorDisplay: false,
      isSettled: true,
      phase: "finished",
    })
    expect(page.calls.waitForFunction).toEqual([
      {
        argument: undefined,
        options: { timeout: STORY_RENDER_TIMEOUT_MS },
      },
    ])
  })

  it("passes a caller's bound through", async () => {
    const page = createPage({
      renders: [
        { disableKeyListeners: false, phase: "finished" },
      ],
    })

    await waitForStoryRender({ page, timeout: 1_234 })

    expect(page.calls.waitForFunction[0].options).toEqual({
      timeout: 1_234,
    })
  })

  it("reports the phase a play that never ends was stuck in, instead of failing the shot", async () => {
    const page = createPage({
      renders: [
        { disableKeyListeners: false, phase: "rendering" },
        { disableKeyListeners: true, phase: "playing" },
      ],
    })

    await expect(
      waitForStoryRender({ page }),
    ).resolves.toEqual({
      hasErrorDisplay: false,
      isSettled: false,
      phase: "playing",
    })
  })

  it("reports a play that threw", async () => {
    const page = createPage({
      classNames: [ERROR_DISPLAY_CLASS],
      renders: [
        { disableKeyListeners: true, phase: "finished" },
      ],
    })

    await expect(
      waitForStoryRender({ page }),
    ).resolves.toEqual({
      hasErrorDisplay: true,
      isSettled: true,
      phase: "finished",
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
    ).resolves.toEqual({
      hasErrorDisplay: false,
      isSettled: false,
      phase: null,
    })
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

describe("describeStoryRender", () => {
  const settled = {
    hasErrorDisplay: false,
    isSettled: true,
    phase: "finished",
  }

  it("says nothing about a story that settled", () => {
    expect(
      describeStoryRender({
        fileName: "a__dark.png",
        storyRender: settled,
      }),
    ).toEqual([])
  })

  it("names a story whose play did not end, and the phase it was in", () => {
    expect(
      describeStoryRender({
        fileName: "a__dark.png",
        storyRender: {
          ...settled,
          isSettled: false,
          phase: "playing",
        },
      }),
    ).toEqual([
      '[vrt] a__dark.png: the story was still "playing" when the wait for its play function ended; shooting it as it is.',
    ])
  })

  it("names a story that shows Storybook's error display, as a workflow warning in CI", () => {
    const [line] = describeStoryRender({
      env: { GITHUB_ACTIONS: "true" },
      fileName: "a__dark.png",
      storyRender: { ...settled, hasErrorDisplay: true },
    })

    expect(line).toMatch(
      /^::warning::\[vrt\] a__dark\.png: Storybook is showing an error/,
    )
  })
})
