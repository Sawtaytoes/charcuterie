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
 * Storybook 10 records where a story is in its lifecycle on the preview's
 * current render (`__STORYBOOK_PREVIEW__.currentRender`). Two fields are
 * read, because neither is enough alone:
 *
 *   - `phase` ends in `finished`, after the play, Storybook's own
 *     `completing` wait for animations, and `afterEach`. Every failure path
 *     (`errored`) and a remount (`aborted`) also continue to `finished`, so
 *     neither is an end on its own.
 *   - `phase` is one field shared by every render of the story. When the
 *     args change during a play (`useArgs`), Storybook re-renders at once
 *     without the play, and that render reaches `finished` while the first
 *     play is still running. `disableKeyListeners` is true for exactly as
 *     long as a play runs; Storybook reads it itself to tell whether a play
 *     is in progress. Storybook 10's default
 *     (`throwPlayFunctionExceptions: false`) logs a play that throws and
 *     clears the flag. A story that sets it to true rethrows instead: the
 *     flag stays set, but the error display (`sb-show-errordisplay` on
 *     <body>) is up before the render reaches `finished`, so that counts as
 *     over too.
 *
 * Waiting for `finished` also waits for Storybook's `completing` step: at
 * least 100 ms, and up to 5 s while a script-started animation
 * (`element.animate`) runs, which the capture's freeze CSS cannot stop.
 * This needs Storybook 10; a Storybook that never reports `finished` waits
 * out the bound on every shot.
 */

/** The class Storybook's preview puts on <body> while it shows an error. */
export const ERROR_DISPLAY_CLASS = "sb-show-errordisplay"

/**
 * How long a play may run before the capture gives up waiting and shoots.
 * A play can wait seconds for its own data; this is a bound for a play that
 * never ends, not a settle time. Every settled story stops waiting the
 * moment it settles.
 */
export const STORY_RENDER_TIMEOUT_MS = 30_000

/**
 * Runs IN THE PAGE through `page.waitForFunction`, so it must use nothing
 * from this module's scope — not even the constants above. The test runs it
 * in an empty context to hold that.
 *
 * A page with no Storybook preview object has nothing to wait for. A preview
 * with no current render yet is still booting.
 *
 * @returns {boolean}
 */
export const isStoryRenderSettled = () => {
  const preview = globalThis.__STORYBOOK_PREVIEW__

  if (preview == null) {
    return true
  }

  const render = preview.currentRender

  if (render == null || render.phase !== "finished") {
    return false
  }

  return (
    render.disableKeyListeners !== true ||
    globalThis.document?.body?.classList.contains(
      "sb-show-errordisplay",
    ) === true
  )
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
 * @returns {Promise<{
 *   hasErrorDisplay: boolean,
 *   isSettled: boolean,
 *   phase: string | null,
 * }>}
 */
export const waitForStoryRender = async ({
  page,
  timeout = STORY_RENDER_TIMEOUT_MS,
}) => {
  const isSettled = await page
    .waitForFunction(isStoryRenderSettled, undefined, {
      timeout,
    })
    .then(
      () => true,
      (error) => {
        if (
          error instanceof Error &&
          error.name === "TimeoutError"
        ) {
          return false
        }

        throw error
      },
    )

  const state = await page
    .evaluate(
      (errorDisplayClass) => ({
        hasErrorDisplay:
          globalThis.document?.body?.classList.contains(
            errorDisplayClass,
          ) === true,
        phase:
          globalThis.__STORYBOOK_PREVIEW__?.currentRender
            ?.phase ?? null,
      }),
      ERROR_DISPLAY_CLASS,
    )
    .catch(() => ({ hasErrorDisplay: false, phase: null }))

  return { ...state, isSettled }
}

/**
 * What the capture should say about a story's render, if anything. Inside
 * GitHub Actions or Forgejo Actions each line is a `::warning::` workflow
 * command, so the story is named on the run's summary and not only in a
 * long log.
 *
 * @param {{
 *   env?: Record<string, string | undefined>,
 *   fileName: string,
 *   storyRender: { hasErrorDisplay: boolean, isSettled: boolean, phase: string | null },
 * }} options
 * @returns {string[]}
 */
export const describeStoryRender = ({
  env = {},
  fileName,
  storyRender,
}) => {
  const prefix =
    env.GITHUB_ACTIONS === "true"
      ? "::warning::[vrt]"
      : "[vrt]"

  return [
    storyRender.isSettled
      ? null
      : `${prefix} ${fileName}: the story was still "${storyRender.phase ?? "unknown"}" when the wait for its play function ended; shooting it as it is.`,
    storyRender.hasErrorDisplay
      ? `${prefix} ${fileName}: Storybook is showing an error instead of the story (its render or play function threw); shooting the error.`
      : null,
  ].filter((line) => line != null)
}
