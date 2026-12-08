/**
 * The pool of pages the shared Storybook capture drains its shots through.
 * It knows nothing about a browser: `openPage` hands it a lease, and the
 * capture is a callback. That keeps the scheduling a unit test.
 *
 * Why pages are replaced. Chromium in a container does not see the
 * cgroup's memory limit, so a renderer that is reused for hundreds of
 * stories collects lazily and grows to 3-4 GB. mux-magic's first `vrt`
 * run had four such renderers overrun its 8 GB runner, and the kernel
 * killed Chromium mid-run (182 "Page crashed" shots). A loop of plain
 * navigations does not grow, and no single story added more than 60 MB,
 * so the growth is the reuse itself. Closing the page ends its renderer
 * (each worker has its own browser context, and contexts never share a
 * renderer), and a fresh page starts small.
 *
 * Why a crashed page is replaced too. A page that crashed fails every
 * shot after it, so one renderer the kernel killed used to turn the rest
 * of that worker's queue into failures. The shot that was on the page
 * when it crashed still fails and is still reported.
 */

/**
 * @template Page
 * @typedef {{
 *   page: Page,
 *   isUsable: () => boolean,
 *   close: () => Promise<void>,
 * }} PageLease
 */

/**
 * @typedef {{ fileName: string, message: string }} ShotFailure
 */

/**
 * Whether a worker opens a fresh page before its next shot.
 *
 * @param {{ shotsOnPage: number, shotsPerPage: number, isPageUsable: boolean }} state
 * @returns {boolean}
 */
export const isFreshPageDue = ({
  shotsOnPage,
  shotsPerPage,
  isPageUsable,
}) =>
  !isPageUsable ||
  (shotsPerPage > 0 && shotsOnPage >= shotsPerPage)

/**
 * How long a page may take to close before the worker stops waiting for
 * it. Playwright's `page.close()` has no timeout of its own and waits for
 * the target to report that it closed. A renderer the kernel killed
 * normally reports at once, but a worker that waited forever would hold
 * up the whole run, so the wait is bounded and the page is left behind.
 */
export const PAGE_CLOSE_TIMEOUT_MS = 10_000

/**
 * Close a page, giving up after `timeoutMs`. Never rejects: a crashed
 * page can refuse to close cleanly, and its renderer is already gone.
 *
 * @param {{ close: () => Promise<void> }} lease
 * @param {number} timeoutMs
 * @returns {Promise<void>}
 */
const closeWithin = (lease, timeoutMs) => {
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let timer

  return Promise.race([
    lease.close().catch(() => {}),
    new Promise((onTimeout) => {
      timer = setTimeout(onTimeout, timeoutMs)
    }),
  ]).then(() => {
    clearTimeout(timer)
  })
}

/**
 * Shoot every shot, `workerCount` at a time, each worker on its own page.
 *
 * A worker opens any fresh page it is due BEFORE it claims its next shot,
 * then claims and starts that shot with nothing awaited in between. So
 * shots start in list order across workers, exactly as they did when a
 * page lasted the whole run.
 *
 * A failed shot is recorded and the run goes on. A page that cannot be
 * OPENED is not a shot failure: the browser is gone or broken. The other
 * workers finish the shot they are on and claim no more, every page is
 * closed, and then the run rejects with that error. No shot is claimed
 * and left unshot, and the caller never tears the browser down under a
 * worker that is still shooting.
 *
 * @template {{ fileName: string }} Shot
 * @template Page
 * @param {{
 *   shots: readonly Shot[],
 *   workerCount: number,
 *   shotsPerPage: number,
 *   openPage: (workerIndex: number) => Promise<PageLease<Page>>,
 *   capture: (page: Page, shot: Shot) => Promise<void>,
 *   onFailure?: (failure: ShotFailure) => void,
 *   closeTimeoutMs?: number,
 * }} options
 * @returns {Promise<{ failures: ShotFailure[], pagesOpened: number }>}
 */
export const drainShots = async ({
  shots,
  workerCount,
  shotsPerPage,
  openPage,
  capture,
  onFailure = () => {},
  closeTimeoutMs = PAGE_CLOSE_TIMEOUT_MS,
}) => {
  /** @type {ShotFailure[]} */
  const failures = []
  let cursor = 0
  let pagesOpened = 0
  let isStopped = false

  const hasShotsLeft = () =>
    !isStopped && cursor < shots.length

  /**
   * @param {number} workerIndex
   */
  const worker = async (workerIndex) => {
    /** @type {PageLease<Page> | null} */
    let lease = null
    let shotsOnPage = 0

    try {
      while (hasShotsLeft()) {
        if (
          lease == null ||
          isFreshPageDue({
            isPageUsable: lease.isUsable(),
            shotsOnPage,
            shotsPerPage,
          })
        ) {
          if (lease != null) {
            const stale = lease

            lease = null
            await closeWithin(stale, closeTimeoutMs)
          }

          lease = await openPage(workerIndex)
          pagesOpened += 1
          shotsOnPage = 0

          // Another worker may have taken the last shot, or failed, while
          // this one was replacing its page.
          if (!hasShotsLeft()) {
            break
          }
        }

        // Claim and start with nothing awaited in between.
        const shot = shots[cursor]

        cursor += 1
        shotsOnPage += 1

        try {
          await capture(lease.page, shot)
        } catch (error) {
          const failure = {
            fileName: shot.fileName,
            message: String(error).split("\n")[0],
          }

          failures.push(failure)
          onFailure(failure)
        }
      }
    } catch (error) {
      isStopped = true

      throw error
    } finally {
      if (lease != null) {
        await closeWithin(lease, closeTimeoutMs)
      }
    }
  }

  const outcomes = await Promise.allSettled(
    Array.from({ length: workerCount }, (_, workerIndex) =>
      worker(workerIndex),
    ),
  )

  const rejection = outcomes.find(
    (outcome) => outcome.status === "rejected",
  )

  if (rejection != null) {
    throw rejection.reason
  }

  return { failures, pagesOpened }
}
