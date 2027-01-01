/**
 * Wait for the pages INSIDE a story before the shot.
 *
 * A story can draw itself in an `<iframe>`: CastKit shows each view at the
 * real size of its panel that way, and the inner page is the same Storybook
 * with another story id. Everything else in the capture looks at the outer
 * page only. Its root has children as soon as the `<iframe>` is there, its
 * render is finished, and its `document.fonts` knows nothing about the
 * fonts of another document. So on a busy runner the shot could be taken
 * while the inner page still painted its fallback font. Two of CastKit's
 * calendar shots became the baseline that way.
 *
 * The order matters. `document.fonts.ready` is already resolved in a page
 * that has no text yet, so the inner story has to be drawn first.
 */

import {
  isStoryRenderSettled,
  STORY_RENDER_TIMEOUT_MS,
} from "./storyRenderPhase.js"

/**
 * Runs IN THE PAGE, like `isStoryRenderSettled`, so it must use nothing from
 * this module's scope.
 *
 * @returns {Promise<boolean>}
 */
export const waitForFonts = async () => {
  await globalThis.document.fonts.ready

  return true
}

/**
 * Runs IN THE PAGE. An `<iframe loading="lazy">` outside the viewport never
 * loads, and one without an address has nothing to load.
 *
 * @param {{ getAttribute: (name: string) => string | null }} element
 * @returns {boolean}
 */
export const isNeverLoading = (element) =>
  element.getAttribute("loading") === "lazy" ||
  !element.getAttribute("src")

/** @param {string} url */
const isBlank = (url) => url === "" || url === "about:blank"

/**
 * @param {import("playwright").Frame} frame
 * @param {number} timeout
 */
const waitForInnerPage = async (frame, timeout) => {
  if (isBlank(frame.url())) {
    const element = await frame.frameElement()

    if (await element.evaluate(isNeverLoading)) {
      return
    }

    await frame.waitForURL((url) => !isBlank(url.href), {
      timeout,
      waitUntil: "load",
    })
  }

  await frame.waitForLoadState("load", { timeout })
  await frame.waitForFunction(
    isStoryRenderSettled,
    undefined,
    { timeout },
  )
  await frame.waitForFunction(waitForFonts, undefined, {
    timeout,
  })
}

/**
 * Wait until every inner page has drawn its story with its own fonts.
 *
 * An inner page that never gets there is not an error: the shot is taken as
 * it is, as it was before this wait existed, and the result names the page
 * so the caller can say so. A page that goes away meanwhile is not waited
 * for.
 *
 * @param {{
 *   page: Pick<import("playwright").Page, "frames" | "mainFrame">,
 *   timeout?: number,
 * }} options
 * @returns {Promise<string[]>} the addresses of the pages that did not settle
 */
export const waitForInnerPages = async ({
  page,
  timeout = STORY_RENDER_TIMEOUT_MS,
}) => {
  const unsettled = await Promise.all(
    page
      .frames()
      .filter((frame) => frame !== page.mainFrame())
      .map((frame) =>
        waitForInnerPage(frame, timeout).then(
          () => null,
          () => (frame.isDetached() ? null : frame.url()),
        ),
      ),
  )

  return unsettled.filter((url) => url != null)
}

/**
 * What the capture should say about inner pages that did not settle, in the
 * form of `describeStoryRender`.
 *
 * @param {{
 *   env?: Record<string, string | undefined>,
 *   fileName: string,
 *   unsettledUrls: readonly string[],
 * }} options
 * @returns {string[]}
 */
export const describeInnerPages = ({
  env = {},
  fileName,
  unsettledUrls,
}) =>
  unsettledUrls.length === 0
    ? []
    : [
        `${env.GITHUB_ACTIONS === "true" ? "::warning::[vrt]" : "[vrt]"} ${fileName}: ${unsettledUrls.length} inner page(s) had not finished drawing, the first one ${unsettledUrls[0] || "without an address"}; shooting it as it is.`,
      ]
