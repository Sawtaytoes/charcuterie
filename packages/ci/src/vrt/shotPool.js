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
 * Shoot every shot, `workerCount` at a time, each worker on its own page.
 * Shots are claimed from the front of the list in order, exactly as
 * before pages were replaced; a replacement happens after a worker has
 * claimed its next shot and before it shoots it.
 *
 * A failed shot is recorded and the run goes on. A page that cannot be
 * OPENED is not a shot failure: it means the browser is gone, so it
 * rejects the whole run, the same way the first page always did.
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
}) => {
  /** @type {ShotFailure[]} */
  const failures = []
  let cursor = 0
  let pagesOpened = 0

  /**
   * @param {number} workerIndex
   */
  const open = async (workerIndex) => {
    const lease = await openPage(workerIndex)

    pagesOpened += 1

    return lease
  }

  /**
   * @param {number} workerIndex
   */
  const worker = async (workerIndex) => {
    let lease = await open(workerIndex)
    let shotsOnPage = 0

    try {
      while (cursor < shots.length) {
        const shot = shots[cursor]

        cursor += 1

        if (
          isFreshPageDue({
            isPageUsable: lease.isUsable(),
            shotsOnPage,
            shotsPerPage,
          })
        ) {
          // A crashed page can refuse to close cleanly; its renderer is
          // already gone, so there is nothing left to free.
          await lease.close().catch(() => {})

          lease = await open(workerIndex)
          shotsOnPage = 0
        }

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
    } finally {
      await lease.close().catch(() => {})
    }
  }

  await Promise.all(
    Array.from({ length: workerCount }, (_, workerIndex) =>
      worker(workerIndex),
    ),
  )

  return { failures, pagesOpened }
}
