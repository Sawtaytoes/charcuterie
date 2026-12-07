import { describe, expect, it } from "vitest"

import { drainShots, isFreshPageDue } from "./shotPool.js"

/**
 * @param {number} count
 */
const makeShots = (count) =>
  Array.from({ length: count }, (_, index) => ({
    fileName: `story-${String(index).padStart(2, "0")}.png`,
  }))

/**
 * A stand-in for the browser: each page is a plain object, and every
 * open, close and shot is written to one log in the order it happened.
 *
 * @param {{ isCloseBroken?: boolean, openLimit?: number }} [options]
 */
const makeBrowser = ({
  isCloseBroken = false,
  openLimit = Number.POSITIVE_INFINITY,
} = {}) => {
  /** @type {string[]} */
  const log = []
  /** @type {{ id: number, workerIndex: number, hasCrashed: boolean, isClosed: boolean, shots: string[] }[]} */
  const pages = []

  /**
   * @param {number} workerIndex
   */
  const openPage = async (workerIndex) => {
    await Promise.resolve()

    if (pages.length >= openLimit) {
      throw new Error("browser has been closed")
    }

    const page = {
      hasCrashed: false,
      id: pages.length,
      isClosed: false,
      shots: /** @type {string[]} */ ([]),
      workerIndex,
    }

    pages.push(page)
    log.push(`open ${page.id}`)

    return {
      close: async () => {
        log.push(`close ${page.id}`)
        page.isClosed = true

        if (isCloseBroken) {
          throw new Error("Target crashed")
        }
      },
      isUsable: () => !page.hasCrashed && !page.isClosed,
      page,
    }
  }

  return { log, openPage, pages }
}

/**
 * @param {{ shots: string[], isClosed: boolean, id: number }} page
 * @param {{ fileName: string }} shot
 */
const shoot = async (page, shot) => {
  await Promise.resolve()

  if (page.isClosed) {
    throw new Error(`page ${page.id} was closed`)
  }

  page.shots.push(shot.fileName)
}

describe("isFreshPageDue", () => {
  it("is due once the page has taken its share of shots", () => {
    expect(
      isFreshPageDue({
        isPageUsable: true,
        shotsOnPage: 49,
        shotsPerPage: 50,
      }),
    ).toBe(false)
    expect(
      isFreshPageDue({
        isPageUsable: true,
        shotsOnPage: 50,
        shotsPerPage: 50,
      }),
    ).toBe(true)
  })

  it("is never due on count when shots per page is 0", () => {
    expect(
      isFreshPageDue({
        isPageUsable: true,
        shotsOnPage: 10_000,
        shotsPerPage: 0,
      }),
    ).toBe(false)
  })

  it("is always due when the page has crashed or closed", () => {
    expect(
      isFreshPageDue({
        isPageUsable: false,
        shotsOnPage: 0,
        shotsPerPage: 0,
      }),
    ).toBe(true)
  })
})

describe("drainShots", () => {
  it("keeps one page per worker for the whole run when shots per page is 0", async () => {
    const shots = makeShots(9)
    const { log, openPage, pages } = makeBrowser()

    const result = await drainShots({
      capture: shoot,
      openPage,
      shots,
      shotsPerPage: 0,
      workerCount: 3,
    })

    expect(result).toEqual({ failures: [], pagesOpened: 3 })
    expect(pages.map((page) => page.workerIndex)).toEqual([
      0, 1, 2,
    ])
    expect(
      pages.flatMap((page) => page.shots).sort(),
    ).toEqual(shots.map((shot) => shot.fileName))
    expect(
      log.filter((entry) => entry.startsWith("close")),
    ).toHaveLength(3)
  })

  it("opens a fresh page every N shots and shoots in list order", async () => {
    const shots = makeShots(10)
    const { log, openPage, pages } = makeBrowser()

    const result = await drainShots({
      capture: shoot,
      openPage,
      shots,
      shotsPerPage: 3,
      workerCount: 1,
    })

    expect(result).toEqual({ failures: [], pagesOpened: 4 })
    expect(pages.map((page) => page.shots.length)).toEqual([
      3, 3, 3, 1,
    ])
    expect(pages.flatMap((page) => page.shots)).toEqual(
      shots.map((shot) => shot.fileName),
    )
    // Each page is closed before its replacement opens, so a worker never
    // holds two renderers at once.
    expect(log).toEqual([
      "open 0",
      "close 0",
      "open 1",
      "close 1",
      "open 2",
      "close 2",
      "open 3",
      "close 3",
    ])
  })

  it("opens no extra page when the shots divide evenly", async () => {
    const { openPage, pages } = makeBrowser()

    const result = await drainShots({
      capture: shoot,
      openPage,
      shots: makeShots(6),
      shotsPerPage: 3,
      workerCount: 1,
    })

    expect(result.pagesOpened).toBe(2)
    expect(pages.map((page) => page.shots.length)).toEqual([
      3, 3,
    ])
  })

  it("shoots every shot exactly once across workers, none past its page's share", async () => {
    const shots = makeShots(23)
    const { openPage, pages } = makeBrowser()

    const result = await drainShots({
      capture: shoot,
      openPage,
      shots,
      shotsPerPage: 4,
      workerCount: 3,
    })

    expect(result.failures).toEqual([])
    expect(
      pages.flatMap((page) => page.shots).sort(),
    ).toEqual(shots.map((shot) => shot.fileName))
    expect(
      pages.every((page) => page.shots.length <= 4),
    ).toBe(true)
    expect(result.pagesOpened).toBe(pages.length)
  })

  it("records a failed shot with the first line of its error and goes on", async () => {
    const shots = makeShots(5)
    const { openPage, pages } = makeBrowser()
    /** @type {{ fileName: string, message: string }[]} */
    const reported = []

    const result = await drainShots({
      capture: async (page, shot) => {
        if (shot.fileName === "story-02.png") {
          throw new Error(
            "Timeout 15000ms exceeded.\nCall log: ...",
          )
        }

        await shoot(page, shot)
      },
      onFailure: (failure) => {
        reported.push(failure)
      },
      openPage,
      shots,
      shotsPerPage: 2,
      workerCount: 1,
    })

    const failure = {
      fileName: "story-02.png",
      message: "Error: Timeout 15000ms exceeded.",
    }

    expect(result.failures).toEqual([failure])
    expect(reported).toEqual([failure])
    expect(pages.flatMap((page) => page.shots)).toEqual([
      "story-00.png",
      "story-01.png",
      "story-03.png",
      "story-04.png",
    ])
    // A failed shot still counts toward its page's share.
    expect(pages.map((page) => page.shots.length)).toEqual([
      2, 1, 1,
    ])
  })

  it("replaces a crashed page, so one crash costs one shot instead of the rest of the queue", async () => {
    const shots = makeShots(6)
    const { openPage, pages } = makeBrowser({
      isCloseBroken: true,
    })

    const result = await drainShots({
      capture: async (page, shot) => {
        if (shot.fileName === "story-01.png") {
          page.hasCrashed = true

          throw new Error("page.goto: Page crashed")
        }

        await shoot(page, shot)
      },
      openPage,
      shots,
      shotsPerPage: 0,
      workerCount: 1,
    })

    expect(result).toEqual({
      failures: [
        {
          fileName: "story-01.png",
          message: "Error: page.goto: Page crashed",
        },
      ],
      pagesOpened: 2,
    })
    expect(pages.map((page) => page.shots)).toEqual([
      ["story-00.png"],
      [
        "story-02.png",
        "story-03.png",
        "story-04.png",
        "story-05.png",
      ],
    ])
  })

  it("rejects the run when a fresh page cannot be opened", async () => {
    const { openPage } = makeBrowser({ openLimit: 1 })

    await expect(
      drainShots({
        capture: shoot,
        openPage,
        shots: makeShots(3),
        shotsPerPage: 2,
        workerCount: 1,
      }),
    ).rejects.toThrow(/browser has been closed/)
  })
})
