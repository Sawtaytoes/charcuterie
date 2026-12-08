import { readFile } from "node:fs/promises"
import { join } from "node:path"

import { expect, test } from "vitest"

import {
  toDisclosureMotionClass,
  toFadeMotionClass,
  toOverlayMotionClass,
} from "./usePresence.ts"

/**
 * The class helpers return their names from a function, where
 * `tailwindCandidates.test.ts` does not look: it reads `className`
 * attributes, `toClassName` calls, and `*_CLASS` maps. So their names
 * are checked against `styles.css` here, the same two ways.
 */
const helpers = {
  toDisclosureMotionClass,
  toFadeMotionClass,
  toOverlayMotionClass,
}

const classNames = Object.values(helpers).flatMap(
  (toClass) => [toClass(false), toClass(true)],
)

const readStyles = () =>
  readFile(
    join(import.meta.dirname, "..", "styles.css"),
    "utf8",
  )

test("each motion class helper returns a distinct enter and exit class", () => {
  for (const [name, toClass] of Object.entries(helpers)) {
    expect(
      toClass(false),
      `${name}(false) and ${name}(true)`,
    ).not.toBe(toClass(true))
  }
})

test("every class a motion helper returns is defined in styles.css, and switched off under reduced motion", async () => {
  const styles = await readStyles()

  const reducedMotionBlock = styles.slice(
    styles.indexOf(
      "@media (prefers-reduced-motion: reduce)",
    ),
  )

  for (const className of classNames) {
    expect(styles).toContain(`.${className} {`)

    expect(reducedMotionBlock).toContain(`.${className}`)
  }
})
