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
 * @param {number} milliseconds
 */
const wait = (milliseconds) =>
  new Promise((onDone) => {
    setTimeout(onDone, milliseconds)
  })

/**
 * A stand-in for the browser: each page is a plain object, and every
 * open, close and shot is written to one log in the order it happened.
 *
 * @param {{
 *   isCloseBroken?: boolean,
 *   isCloseStalled?: boolean,
 *   openLimit?: number,
 *   openDelayMs?: (pageId: number, workerIndex: number) => number,
 * }} [options]
 */
const makeBrowser = ({
  isCloseBroken = false,
  isCloseStalled = false,
  openLimit = Number.POSITIVE_INFINITY,
  openDelayMs = () => 0,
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

    const delay = openDelayMs(pages.length, workerIndex)

    if (delay > 0) {
      await wait(delay)
    }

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

        if (isCloseStalled) {
          return new Promise(() => {})
        }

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

  it("stops the run on a capture error the caller says no later shot can survive", async () => {
    class OversizedError extends Error {}

    const { log, openPage, pages } = makeBrowser()
    /** @type {{ fileName: string, message: string }[]} */
    const reported = []
    /** @type {string[]} */
    const events = []

    await expect(
      drainShots({
        capture: async (page, shot) => {
          events.push(`start ${shot.fileName}`)
          await wait(5)

          if (shot.fileName === "story-01.png") {
            events.push(`end ${shot.fileName}`)

            throw new Error("Timeout 15000ms exceeded.")
          }

          if (shot.fileName === "story-04.png") {
            events.push(`end ${shot.fileName}`)

            throw new OversizedError(
              "story-04.png is too large",
            )
          }

          await shoot(page, shot)
          events.push(`end ${shot.fileName}`)
        },
        isRunStoppingError: (error) =>
          error instanceof OversizedError,
        onFailure: (failure) => {
          reported.push(failure)
        },
        openPage,
        shots: makeShots(40),
        shotsPerPage: 3,
        workerCount: 2,
      }).finally(() => {
        events.push("settled")
      }),
    ).rejects.toThrow(OversizedError)

    // Any other error is still one failed shot, and the stopping error
    // is the run's error, not a failed shot.
    expect(reported).toEqual([
      {
        fileName: "story-01.png",
        message: "Error: Timeout 15000ms exceeded.",
      },
    ])

    const startCount = events.filter((event) =>
      event.startsWith("start"),
    ).length

    // The other worker finished the shot it was on and claimed no more.
    expect(
      events.filter((event) => event.startsWith("end")),
    ).toHaveLength(startCount)
    expect(events.at(-1)).toBe("settled")
    expect(startCount).toBeLessThan(10)
    // Every page that opened was closed exactly once.
    for (const page of pages) {
      expect(
        log.filter((entry) => entry === `close ${page.id}`),
      ).toHaveLength(1)
    }
  })

  it("calls onStop at once, so a shot that would never settle can be ended and the error still reported", async () => {
    class OversizedError extends Error {}

    const { openPage } = makeBrowser()
    /** @type {() => void} */
    let closeBrowser = () => {}
    const browserClosed = new Promise((_, onClosed) => {
      closeBrowser = () => {
        onClosed(
          new Error(
            "Target page, context or browser has been closed",
          ),
        )
      }
    })
    /** @type {unknown[]} */
    const stops = []
    /** @type {{ fileName: string, message: string }[]} */
    const reported = []

    await expect(
      drainShots({
        capture: async (_page, shot) => {
          if (shot.fileName === "story-00.png") {
            // A wait with no timeout of its own: only the browser closing
            // ends it.
            await browserClosed
          }

          await wait(5)

          throw new OversizedError(
            `${shot.fileName} is too large`,
          )
        },
        isRunStoppingError: (error) =>
          error instanceof OversizedError,
        onFailure: (failure) => {
          reported.push(failure)
        },
        onStop: (error) => {
          stops.push(error)
          closeBrowser()
        },
        openPage,
        shots: makeShots(10),
        shotsPerPage: 0,
        workerCount: 2,
      }),
    ).rejects.toThrow("story-01.png is too large")

    expect(stops).toHaveLength(1)
    expect(stops[0]).toBeInstanceOf(OversizedError)
    expect(reported).toEqual([
      {
        fileName: "story-00.png",
        message:
          "Error: Target page, context or browser has been closed",
      },
    ])
  })

  it("ignores an onStop that throws, and still reports the error that stopped the run", async () => {
    const { openPage } = makeBrowser({ openLimit: 1 })

    await expect(
      drainShots({
        capture: () => wait(5),
        onStop: () => {
          throw new Error("onStop failed")
        },
        openPage,
        shots: makeShots(4),
        shotsPerPage: 1,
        workerCount: 1,
      }),
    ).rejects.toThrow(/browser has been closed/)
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

  it("rejects the run when a fresh page cannot be opened, with no shot claimed and left unshot", async () => {
    const { log, openPage, pages } = makeBrowser({
      openLimit: 1,
    })

    await expect(
      drainShots({
        capture: shoot,
        openPage,
        shots: makeShots(3),
        shotsPerPage: 2,
        workerCount: 1,
      }),
    ).rejects.toThrow(/browser has been closed/)
    expect(pages.map((page) => page.shots)).toEqual([
      ["story-00.png", "story-01.png"],
    ])
    // Closed once, before the replacement was tried, and never again.
    expect(log).toEqual(["open 0", "close 0"])
  })

  it("starts shots in list order across workers, even while one waits for a fresh page", async () => {
    // Every page after the first two is a replacement, and worker 0's
    // replacements are slow to open. A worker that claimed its shot
    // before replacing its page would let worker 1 start a later shot
    // first.
    const { openPage } = makeBrowser({
      openDelayMs: (pageId, workerIndex) =>
        pageId >= 2 && workerIndex === 0 ? 25 : 0,
    })
    /** @type {string[]} */
    const started = []

    const result = await drainShots({
      capture: async (page, shot) => {
        started.push(shot.fileName)
        await wait(5)
        await shoot(page, shot)
      },
      openPage,
      shots: makeShots(8),
      shotsPerPage: 1,
      workerCount: 2,
    })

    expect(result.failures).toEqual([])
    expect(started).toEqual(
      makeShots(8).map((shot) => shot.fileName),
    )
  })

  it("lets the other workers finish their shot and claim no more when a page cannot be opened", async () => {
    // Pages 0 and 1 are the two workers' first pages; page 2 is the
    // first replacement, and the one after it fails to open.
    const { log, openPage, pages } = makeBrowser({
      openLimit: 3,
    })
    /** @type {string[]} */
    const events = []

    await expect(
      drainShots({
        capture: async (page, shot) => {
          events.push(`start ${shot.fileName}`)
          await wait(10)
          await shoot(page, shot)
          events.push(`end ${shot.fileName}`)
        },
        openPage,
        shots: makeShots(20),
        shotsPerPage: 1,
        workerCount: 2,
      }).finally(() => {
        events.push("settled")
      }),
    ).rejects.toThrow(/browser has been closed/)

    const startCount = events.filter((event) =>
      event.startsWith("start"),
    ).length

    // Every shot that started also finished, before the run settled.
    expect(
      events.filter((event) => event.startsWith("end")),
    ).toHaveLength(startCount)
    expect(events.at(-1)).toBe("settled")
    expect(startCount).toBeLessThan(20)
    expect(
      pages.flatMap((page) => page.shots),
    ).toHaveLength(startCount)
    // Every page that opened was closed exactly once.
    for (const page of pages) {
      expect(
        log.filter((entry) => entry === `close ${page.id}`),
      ).toHaveLength(1)
    }
  })

  it("lets go of a crashed page that never finishes closing", async () => {
    const shots = makeShots(3)
    const { openPage, pages } = makeBrowser({
      isCloseStalled: true,
    })

    const result = await drainShots({
      capture: async (page, shot) => {
        await shoot(page, shot)
        // Every page crashes after its shot, so each stalled close is a
        // renderer that is already gone.
        page.hasCrashed = true
      },
      closeTimeoutMs: 20,
      openPage,
      shots,
      shotsPerPage: 0,
      workerCount: 1,
    })

    expect(result).toEqual({ failures: [], pagesOpened: 3 })
    expect(pages.flatMap((page) => page.shots)).toEqual(
      shots.map((shot) => shot.fileName),
    )
  })

  it("stops the run when a live page never finishes closing, so pages cannot pile up", async () => {
    const { openPage, pages } = makeBrowser({
      isCloseStalled: true,
    })

    await expect(
      drainShots({
        capture: shoot,
        closeTimeoutMs: 20,
        openPage,
        shots: makeShots(6),
        shotsPerPage: 1,
        workerCount: 1,
      }),
    ).rejects.toThrow(/not confirmed closed within 20 ms/)
    expect(pages).toHaveLength(1)
    expect(pages[0].shots).toEqual(["story-00.png"])
  })

  it("does not open, or fail on, a page nobody needs any more", async () => {
    // Worker 0 is held inside close() until worker 1 has shot the last
    // shot. Worker 0 can never open a second page.
    /** @type {() => void} */
    let releaseClose = () => {}
    const heldClose = new Promise((onRelease) => {
      releaseClose = () => onRelease(undefined)
    })
    /** @type {number[]} */
    const openedBy = []
    /** @type {string[]} */
    const shot = []

    const result = await drainShots({
      capture: async (_page, { fileName }) => {
        shot.push(fileName)
        await wait(5)

        if (fileName === "story-02.png") {
          releaseClose()
        }
      },
      openPage: async (workerIndex) => {
        if (
          workerIndex === 0 &&
          openedBy.includes(workerIndex)
        ) {
          throw new Error("browser has been closed")
        }

        openedBy.push(workerIndex)

        return {
          close: () =>
            workerIndex === 0
              ? heldClose
              : Promise.resolve(),
          isUsable: () => true,
          page: workerIndex,
        }
      },
      shots: makeShots(3),
      shotsPerPage: 1,
      workerCount: 2,
    })

    expect(result.failures).toEqual([])
    expect(shot).toEqual(
      makeShots(3).map(({ fileName }) => fileName),
    )
    expect(openedBy).toEqual([0, 1, 1])
  })

  it("stops the run when a live page's close is rejected, opening no replacement", async () => {
    let opened = 0

    await expect(
      drainShots({
        capture: async () => {},
        openPage: async (workerIndex) => {
          opened += 1

          return {
            close: async () => {
              throw new Error("Protocol error")
            },
            isUsable: () => true,
            page: workerIndex,
          }
        },
        shots: makeShots(4),
        shotsPerPage: 1,
        workerCount: 1,
      }),
    ).rejects.toThrow(/not confirmed closed/)
    expect(opened).toBe(1)
  })

  it("finishes normally when a stalled close outlasts the last shot", async () => {
    // Worker 0's live page never closes; worker 1 shoots the rest well
    // inside the close deadline.
    /** @type {string[]} */
    const shot = []

    const result = await drainShots({
      capture: async (_page, { fileName }) => {
        shot.push(fileName)
        await wait(2)
      },
      closeTimeoutMs: 60,
      openPage: async (workerIndex) => ({
        close: () =>
          workerIndex === 0
            ? new Promise(() => {})
            : Promise.resolve(),
        isUsable: () => true,
        page: workerIndex,
      }),
      shots: makeShots(3),
      shotsPerPage: 1,
      workerCount: 2,
    })

    expect(result.failures).toEqual([])
    expect(shot).toEqual(
      makeShots(3).map(({ fileName }) => fileName),
    )
  })

  it("stops the run when a page never opens while shots are waiting", async () => {
    let opened = 0

    const startedAt = Date.now()

    await expect(
      drainShots({
        capture: () => wait(2),
        openPage: async (workerIndex) => {
          opened += 1

          if (opened > 1) {
            return new Promise(() => {})
          }

          return {
            close: async () => {},
            isUsable: () => true,
            page: workerIndex,
          }
        },
        openTimeoutMs: 30,
        shots: makeShots(4),
        shotsPerPage: 1,
        workerCount: 1,
      }),
    ).rejects.toThrow(/did not open within 30 ms/)
    expect(Date.now() - startedAt).toBeLessThan(1_000)
  })

  it("finishes normally, and closes the late page, when a replacement opens after the queue is empty", async () => {
    /** @type {() => void} */
    let releaseOpen = () => {}
    const heldOpen = new Promise((onRelease) => {
      releaseOpen = () => onRelease(undefined)
    })
    /** @type {number[]} */
    const openedBy = []
    /** @type {string[]} */
    const closed = []

    /**
     * @param {string} name
     */
    const makeLease = (name) => ({
      close: async () => {
        closed.push(name)
      },
      isUsable: () => true,
      page: name,
    })

    const result = await drainShots({
      capture: () => wait(2),
      openPage: async (workerIndex) => {
        openedBy.push(workerIndex)

        // Worker 0's replacement is slow; it arrives after the run.
        if (
          workerIndex === 0 &&
          openedBy.filter((index) => index === 0).length > 1
        ) {
          await heldOpen

          return makeLease("late")
        }

        return makeLease(`page ${openedBy.length}`)
      },
      openTimeoutMs: 40,
      shots: makeShots(4),
      shotsPerPage: 1,
      workerCount: 2,
    })

    expect(result.failures).toEqual([])
    expect(closed).not.toContain("late")

    releaseOpen()
    await wait(5)

    expect(closed).toContain("late")
  })

  it("treats a close that throws synchronously like a rejected one", async () => {
    let opened = 0

    const result = await drainShots({
      capture: async () => {},
      openPage: async (workerIndex) => {
        opened += 1

        return {
          close: () => {
            throw new Error("Target crashed")
          },
          // Crashed, so a failed close is let go.
          isUsable: () => false,
          page: workerIndex,
        }
      },
      shots: makeShots(3),
      shotsPerPage: 0,
      workerCount: 2,
    })

    expect(result.failures).toEqual([])
    // Both workers may start a replacement while one shot is left; the
    // one that loses the race closes its page unused.
    expect(opened).toBeGreaterThanOrEqual(3)
  })

  it("reports the error that stopped the run, not a later one", async () => {
    let opened = 0

    await expect(
      drainShots({
        capture: () => wait(5),
        openPage: async (workerIndex) => {
          opened += 1

          if (opened <= 2) {
            return {
              close: async () => {},
              isUsable: () => true,
              page: workerIndex,
            }
          }

          // Worker 1 fails first; worker 0 fails 20 ms later.
          if (workerIndex === 0) {
            await wait(20)

            throw new Error("second failure")
          }

          throw new Error("first failure")
        },
        shots: makeShots(10),
        shotsPerPage: 1,
        workerCount: 2,
      }),
    ).rejects.toThrow("first failure")
  })
})
