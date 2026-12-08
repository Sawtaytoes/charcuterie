/**
 * Wait for a story's play function before the shot.
 *
 * A story with a `play` function changes after it mounts: the play types,
 * clicks, and waits for whatever it opened. Storybook starts that play
 * itself when the story loads, so the capture sees the story's root gain
 * children long before the play is over. The other waits do not cover it
 * either. A built Storybook usually answers its requests inside the page
 * (a mock `fetch`), so the network goes idle while the play is still
 * waiting for its data, and the 400 ms settle is a fixed time that a busy
 * runner outlasts. mux-magic's `pickers-pathvalueinput--autocomplete` was
 * shot with its suggestion list still reading "Loading..." that way.
 *
 * Storybook records where each story is in its lifecycle on the preview
 * (`__STORYBOOK_PREVIEW__.currentRender.phase`). A play ends in `finished`
 * after Storybook's own `completing` step has waited for animations and
 * `afterEach` has run; a render that failed ends in `errored` and a replaced
 * one in `aborted`. Any of the three means nothing more will happen to the
 * story, so the capture waits for one of them.
 */

/** The phases after which a story's render and play are over. */
export const SETTLED_RENDER_PHASES = [
  "finished",
  "errored",
  "aborted",
]

/**
 * How long a play may run before the capture gives up waiting and shoots.
 * A play can wait seconds for its own data; this is a bound for a play that
 * never ends, not a settle time. Every settled story stops waiting the
 * moment its phase changes.
 */
export const STORY_RENDER_TIMEOUT_MS = 30_000

/**
 * Runs IN THE PAGE through `page.waitForFunction`, so it must use nothing
 * from this module's scope.
 *
 * A page with no Storybook preview object has nothing to wait for. A preview
 * with no current render yet is still booting.
 *
 * @param {string[]} settledPhases
 * @returns {boolean}
 */
export const isStoryRenderSettled = (settledPhases) => {
  const preview = globalThis.__STORYBOOK_PREVIEW__

  if (preview == null) {
    return true
  }

  const phase = preview.currentRender?.phase

  return phase != null && settledPhases.includes(phase)
}

/**
 * Wait until the story's render and play are over.
 *
 * A play still running at the bound is not an error: the shot is taken as
 * it is, as it was before this wait existed, and the result names the phase
 * it was stuck in so the caller can say which story did not settle.
 *
 * @param {{
 *   page: Pick<import("playwright").Page, "evaluate" | "waitForFunction">,
 *   timeout?: number,
 * }} options
 * @returns {Promise<{ isSettled: true } | { isSettled: false, phase: string | null }>}
 */
export const waitForStoryRender = async ({
  page,
  timeout = STORY_RENDER_TIMEOUT_MS,
}) => {
  try {
    await page.waitForFunction(
      isStoryRenderSettled,
      SETTLED_RENDER_PHASES,
      { timeout },
    )

    return { isSettled: true }
  } catch (error) {
    if (
      !(error instanceof Error) ||
      error.name !== "TimeoutError"
    ) {
      throw error
    }

    const phase = await page
      .evaluate(
        () =>
          globalThis.__STORYBOOK_PREVIEW__?.currentRender
            ?.phase ?? null,
      )
      .catch(() => null)

    return { isSettled: false, phase }
  }
}
