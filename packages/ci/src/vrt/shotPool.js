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
 * How long a page may take to close, or to open, before the worker stops
 * waiting for it. Playwright's `page.close()` and `context.newPage()`
 * have no timeout of their own. A renderer the kernel killed normally
 * reports at once, but a worker that waited forever would hold the whole
 * run until the job's own timeout, with every shot already written.
 */
export const PAGE_CLOSE_TIMEOUT_MS = 10_000
export const PAGE_OPEN_TIMEOUT_MS = 30_000

/**
 * @template Value
 * @param {Promise<Value>} promise
 * @param {number} timeoutMs
 * @returns {Promise<
 *   | { status: "fulfilled", value: Value }
 *   | { status: "rejected", reason: unknown }
 *   | { status: "timedOut" }
 * >}
 */
const settleWithin = (promise, timeoutMs) => {
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let timer

  return Promise.race([
    promise.then(
      (value) =>
        /** @type {const} */ ({
          status: "fulfilled",
          value,
        }),
      (reason) =>
        /** @type {const} */ ({
          status: "rejected",
          reason,
        }),
    ),
    new Promise((onTimeout) => {
      timer = setTimeout(
        () => onTimeout({ status: "timedOut" }),
        timeoutMs,
      )
    }),
  ]).then((outcome) => {
    clearTimeout(timer)

    return outcome
  })
}

/**
 * Close a page, giving up after `timeoutMs`. Never rejects.
 *
 * @param {{ close: () => Promise<void> }} lease
 * @param {number} timeoutMs
 * @returns {Promise<boolean>} whether the page is known to be closed
 */
const closeWithin = async (lease, timeoutMs) =>
  (
    await settleWithin(
      // Called inside a promise so a close that throws synchronously is a
      // rejection like any other.
      Promise.resolve().then(() => lease.close()),
      timeoutMs,
    )
  ).status === "fulfilled"

/**
 * Shoot every shot, `workerCount` at a time, each worker on its own page.
 *
 * A worker opens any fresh page it is due BEFORE it claims its next shot,
 * then claims and starts that shot with nothing awaited in between. So
 * shots start in list order across workers, exactly as they did when a
 * page lasted the whole run. A worker that finds the queue empty after
 * closing or opening a page stops there, so a page nobody needs can
 * neither be opened nor fail the run.
 *
 * A failed shot is recorded and the run goes on. Three things stop the run
 * instead. The first is a capture error that `isRunStoppingError` accepts:
 * the caller's judgement that no later shot can succeed either, such as a
 * screenshot too large for the runner. The other two mean the browser is
 * gone or wedged:
 *
 * - a page that cannot be OPENED, or does not open within
 *   `openTimeoutMs`, while shots are still waiting for it (a page that
 *   opens after that is closed when it arrives);
 * - a page that is still alive and is not confirmed closed within
 *   `closeTimeoutMs`, while shots are still waiting. Opening the next
 *   page anyway would let live pages pile up, which is the memory growth
 *   this pool exists to prevent. A CRASHED page that will not close is
 *   let go: its renderer is gone.
 *
 * By default, the other workers then finish the shot they are on and
 * claim no more. Each worker attempts to close its page, waiting at most
 * `closeTimeoutMs`, and the run rejects with the error that stopped it,
 * not a later one. No shot is claimed and left unshot, and the pool never
 * tears the browser down under a worker that is still shooting.
 *
 * `onStop` is called once, with the stopping error, the moment the run
 * stops, without waiting for the shots in flight. It is for a caller that
 * cannot wait for them: a shot can wait on its page with no timeout of its
 * own, so the run would never settle and the error would never be
 * reported. Such a caller cancels those shots there, for example by
 * closing the browser. A shot cancelled that way does not finish: it is
 * recorded as a failed shot, and the run still rejects with the error
 * that stopped it. An error thrown by `onStop` is ignored.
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
 *   isRunStoppingError?: (error: unknown) => boolean,
 *   onStop?: (error: unknown) => unknown,
 *   closeTimeoutMs?: number,
 *   openTimeoutMs?: number,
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
  isRunStoppingError = () => false,
  onStop = () => {},
  closeTimeoutMs = PAGE_CLOSE_TIMEOUT_MS,
  openTimeoutMs = PAGE_OPEN_TIMEOUT_MS,
}) => {
  /** @type {ShotFailure[]} */
  const failures = []
  let cursor = 0
  let pagesOpened = 0
  /** @type {{ error: unknown } | null} */
  let stopReason = null

  const hasShotsLeft = () =>
    stopReason == null && cursor < shots.length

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

            const isClosed = await closeWithin(
              stale,
              closeTimeoutMs,
            )

            // Another worker may have taken the last shot, or stopped the
            // run, while this one was closing its page.
            if (!hasShotsLeft()) {
              break
            }

            if (!isClosed && stale.isUsable()) {
              throw new Error(
                `A capture page was not confirmed closed within ${closeTimeoutMs} ms. Stopping, so live pages cannot pile up.`,
              )
            }
          }

          const pending = openPage(workerIndex)
          const opened = await settleWithin(
            pending,
            openTimeoutMs,
          )

          if (opened.status !== "fulfilled") {
            if (opened.status === "timedOut") {
              pending.then(
                (late) =>
                  Promise.resolve()
                    .then(() => late.close())
                    .catch(() => {}),
                () => {},
              )
            }

            // No shot was waiting for this page after all.
            if (!hasShotsLeft()) {
              break
            }

            throw opened.status === "rejected"
              ? opened.reason
              : new Error(
                  `A capture page did not open within ${openTimeoutMs} ms.`,
                )
          }

          lease = opened.value

          pagesOpened += 1
          shotsOnPage = 0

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
          // Not recorded as a failed shot: it is the error the run reports.
          if (isRunStoppingError(error)) {
            throw error
          }

          const failure = {
            fileName: shot.fileName,
            message: String(error).split("\n")[0],
          }

          failures.push(failure)
          onFailure(failure)
        }
      }
    } catch (error) {
      // The first error stops the run and is the one reported.
      if (stopReason == null) {
        stopReason = { error }

        // Called inside a promise so a throw, or a rejection, is ignored.
        Promise.resolve()
          .then(() => onStop(error))
          .catch(() => {})
      }
    } finally {
      // Best effort: a page that will not close after its last shot fails
      // no shot, because those shots are already written.
      if (lease != null) {
        await closeWithin(lease, closeTimeoutMs)
      }
    }
  }

  await Promise.all(
    Array.from({ length: workerCount }, (_, workerIndex) =>
      worker(workerIndex),
    ),
  )

  if (stopReason != null) {
    throw stopReason.error
  }

  return { failures, pagesOpened }
}
