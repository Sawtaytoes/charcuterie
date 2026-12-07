/**
 * Review round 12 of DOM-owned controls. A descendant's own shown
 * label stands for its content in a name, but hidden text below it is
 * still kept for the echo check, and the name is unchanged: checked
 * against Chromium's own accessibility tree. The repro below failed
 * before the change.
 */

import { createElement } from "react"
import { expect, test } from "vitest"

import { readChromiumText } from "../../../testHelpers/chromiumText.ts"
import { useAgentControl } from "./index.ts"
import {
  Field,
  findEntry,
  listEntries,
  mount,
  readOutputs,
} from "./ownSources.testHelpers.ts"

type Children = Parameters<typeof createElement>[2]

/** A button named through the seam. */
const SeamButton = ({
  children,
  naming,
}: {
  children?: Children
  naming?: Record<string, string>
}) => {
  const ref = useAgentControl<HTMLButtonElement>(
    undefined,
    "Button",
    "button",
  )

  return createElement(
    "button",
    { ...naming, ref, type: "button" },
    children,
  )
}

/** A shown image labelled `label`, holding hidden text `text`. */
const toLabelledImage = (label: string, text: string) => {
  // Spread: the markup itself is what is tested.
  const naming = { "aria-label": label, role: "img" }

  return createElement(
    "span",
    { ...naming, key: "image" },
    createElement("span", { "aria-hidden": "true" }, text),
  )
}

test("hidden text below a descendant's shown label is kept, so a name or description elsewhere that spells it is withheld, and the names stay Chromium's", async () => {
  const page = await mount(
    createElement(
      "div",
      null,
      createElement(
        SeamButton,
        { naming: { "aria-label": "Outer named" } },
        toLabelledImage(
          "Picture 775",
          "Nested private 776",
        ),
      ),
      createElement(SeamButton, null, [
        "Open ",
        toLabelledImage(
          "Picture 777",
          "Nested private 778",
        ),
      ]),
      createElement(SeamButton, null, "Nested private 776"),
      createElement(SeamButton, null, "Nested private 778"),
      createElement(Field, {
        description: "Nested private 778",
        id: "echo",
        label: "Echo field",
      }),
    ),
  )

  const [outer, inner] =
    page.container.querySelectorAll("button")

  if (!outer || !inner) {
    throw new Error("the buttons did not render")
  }

  // Chromium 153 gives these names.
  expect([
    (await readChromiumText(outer)).name,
    (await readChromiumText(inner)).name,
  ]).toEqual(["Outer named", "Open Picture 777"])

  expect(
    listEntries(page.registry)
      .filter((entry) => entry.component === "Button")
      .map(({ isNameWithheld, label }) => [
        label,
        isNameWithheld === true,
      ]),
  ).toEqual([
    ["Outer named", false],
    ["Open Picture 777", false],
    ["", true],
    ["", true],
  ])

  expect(
    findEntry(page.registry, "Echo field"),
  ).not.toHaveProperty("description")

  expect(
    await readOutputs(page.registry, [
      "Echo field",
      "Outer named",
      "Open",
    ]),
  ).not.toMatch(/776|778/)

  await page.unmount()
})
