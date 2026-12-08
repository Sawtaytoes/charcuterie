/**
 * Not a visual test: it never compares pictures. It reads where this
 * window saves a screenshot, which is the same path logic a failure
 * screenshot uses. On Vitest 4 that path names no window, so four
 * windows that fail one test write one file at once, and Vitest's copy
 * of it into `.vitest-attachments/` can loop forever. Each window has
 * its own directory instead; see `createViewportInstances` in
 * `@charcuterie/vitest-config` and `vitest.browser.config.ts` beside
 * this file.
 */

import { afterEach, expect, inject, test } from "vitest"
import { commands, page } from "vitest/browser"

afterEach(() => {
  document.body.replaceChildren()
})

test("each window saves screenshots in its own directory", async () => {
  const paragraph = document.createElement("p")
  paragraph.textContent = "window screenshot path"
  document.body.append(paragraph)

  const screenshotPath = await page.screenshot()
  await commands.removeFile(screenshotPath)

  const pathSegments = screenshotPath.split(/[/\\]/)

  expect(
    pathSegments.at(
      pathSegments.indexOf("__screenshots__") + 1,
    ),
  ).toBe(`logic-dom-${inject("viewport")}`)
})
