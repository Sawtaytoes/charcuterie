/**
 * Review round 11 of DOM-owned controls, each name checked against
 * Chromium's own accessibility tree. An element with `display: none`
 * renders no box, so it sets no words apart, while a rendered flex item
 * whose content is hidden still does. A control whose content is all
 * hidden is named by its own `title`, as Chromium names it. A control
 * named by its own `aria-label` still keeps its content's hidden text
 * for the echo check. Each repro below failed before the change.
 */

import type { ReactNode } from "react"
import { createElement } from "react"
import { expect, test } from "vitest"
import { readChromiumTexts } from "../../../testHelpers/chromiumText.ts"
import { createAgentBridge } from "../createAgentBridge.ts"
import type { AgentReadContext } from "../types.ts"
import { useAgentControl } from "./index.ts"
import {
  Field,
  findEntry,
  listEntries,
  mount,
  readOutputs,
} from "./ownSources.testHelpers.ts"

type Children = Parameters<typeof createElement>[2]

type ControlProps = {
  children?: Children
  naming?: Record<string, string>
}

/**
 * A button named through the seam: a flex box, as a stock `Button` is,
 * so each child is a flex item.
 */
const FlexButton = ({ children, naming }: ControlProps) => {
  const ref = useAgentControl<HTMLButtonElement>(
    undefined,
    "Button",
    "button",
  )

  return createElement(
    "button",
    {
      ...naming,
      ref,
      style: {
        alignItems: "center",
        display: "inline-flex",
      },
      type: "button",
    },
    children,
  )
}

/** A plain button, whose inline children set nothing apart. */
const PlainButton = ({
  children,
  naming,
}: ControlProps) => {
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

/** A link named through the seam. */
const PlainLink = ({ children, naming }: ControlProps) => {
  const ref = useAgentControl<HTMLAnchorElement>(
    undefined,
    "Link",
    "link",
  )

  return createElement(
    "a",
    { ...naming, href: "#round-11", ref },
    children,
  )
}

/** `first`, a `<span>` with `props` holding `inner`, then `second`. */
const toSplitText = (
  first: string,
  props: Record<string, unknown>,
  inner: Children,
  second: string,
) => [
  first,
  createElement("span", { ...props, key: "split" }, inner),
  second,
]

/**
 * Reads every control's name three ways: Chromium's, the page's form a
 * policy sees, and the output's, under a policy that denies `denied`.
 */
const readThreeWays = async (
  controls: readonly ReactNode[],
  denied: readonly string[],
) => {
  const page = await mount(
    createElement("div", null, controls),
  )

  const seen: string[] = []

  const canRead = ({ kind, label }: AgentReadContext) => {
    if (kind === "button" || kind === "link") {
      seen.push(label)
    }

    return !denied.includes(label)
  }

  const outputs = createAgentBridge(page.registry, {
    canRead,
  })
    .snapshot()
    .flatMap((entry) =>
      "component" in entry &&
      (entry.component === "Button" ||
        entry.component === "Link")
        ? [entry.label]
        : [],
    )

  // One batch: each protocol round trip is slow on a busy runner.
  const chromium = (
    await readChromiumTexts([
      ...page.container.querySelectorAll("button, a"),
    ])
  ).map(({ name }) => name)

  await page.unmount()

  return { chromium, outputs, seen }
}

test("an element with display: none sets no words apart, as Chromium's name does, while a rendered flex item whose content is hidden does", async () => {
  const { chromium, outputs, seen } = await readThreeWays(
    [
      createElement(
        FlexButton,
        { key: "attribute" },
        toSplitText(
          "Left",
          { hidden: true },
          "Gone",
          "Right",
        ),
      ),
      createElement(
        FlexButton,
        { key: "style" },
        toSplitText(
          "Port",
          { style: { display: "none" } },
          createElement("div", null, "Gone"),
          "Side",
        ),
      ),
      createElement(
        FlexButton,
        { key: "flex" },
        toSplitText(
          "One",
          { "aria-hidden": "true" },
          createElement("br"),
          "Two",
        ),
      ),
      createElement(
        PlainButton,
        { key: "plain" },
        toSplitText(
          "Fore",
          { hidden: true },
          "Gone",
          "Aft",
        ),
      ),
      createElement(
        PlainLink,
        { key: "link" },
        toSplitText("Up", { hidden: true }, "Gone", "Down"),
      ),
    ],
    ["LeftRight", "PortSide", "UpDown"],
  )

  // Chromium 153 gives these names.
  expect(chromium).toEqual([
    "LeftRight",
    "PortSide",
    "One Two",
    "ForeAft",
    "UpDown",
  ])

  expect(seen).toEqual(chromium)

  // The exact denies on the page's names hold.
  expect(outputs).toEqual(["One Two", "ForeAft"])
})

test("a control whose content is all hidden is named by its own title, as Chromium names it, in the page's form and the output", async () => {
  const hidden = createElement(
    "span",
    { "aria-hidden": "true" },
    "Glyph",
  )

  const { chromium, outputs, seen } = await readThreeWays(
    [
      createElement(
        FlexButton,
        { key: "button", naming: { title: "Titled 801" } },
        hidden,
      ),
      createElement(
        PlainLink,
        { key: "link", naming: { title: "Titled 802" } },
        hidden,
      ),
      // Content names it first, and the title is not used.
      createElement(
        PlainButton,
        { key: "content", naming: { title: "Unused 803" } },
        "Shown 803",
      ),
      // A title gives no name inside a hidden region.
      createElement(
        PlainButton,
        {
          key: "region",
          naming: {
            "data-agent-hidden": "",
            title: "Hidden 804",
          },
        },
        hidden,
      ),
    ],
    ["Titled 802"],
  )

  // Chromium 153 gives these names; it does not read the agent marks.
  expect(chromium).toEqual([
    "Titled 801",
    "Titled 802",
    "Shown 803",
    "Hidden 804",
  ])

  expect(seen).toEqual([
    "Titled 801",
    "Titled 802",
    "Shown 803",
  ])

  expect(outputs).toEqual(["Titled 801", "Shown 803"])
})

test("a control named by its own aria-label keeps its content's hidden text, so a name or description elsewhere that spells it is withheld", async () => {
  // Spread: the markup itself is what is tested.
  const iconLabel = { "aria-label": "Icon attribute 731" }

  const page = await mount(
    createElement(
      "div",
      null,
      createElement(
        PlainButton,
        { naming: { "aria-label": "Named icon" } },
        createElement(
          "span",
          { "aria-hidden": "true" },
          createElement("span", iconLabel),
          createElement("span", null, "Icon rendered 732"),
        ),
      ),
      createElement(
        PlainButton,
        null,
        "Icon attribute 731",
      ),
      createElement(PlainButton, null, "Icon rendered 732"),
      createElement(Field, {
        description: "Icon rendered 732",
        id: "echo",
        label: "Echo field",
      }),
    ),
  )

  expect(
    listEntries(page.registry)
      .filter((entry) => entry.component === "Button")
      .map(({ isNameWithheld, label }) => [
        label,
        isNameWithheld === true,
      ]),
  ).toEqual([
    ["Named icon", false],
    ["", true],
    ["", true],
  ])

  expect(
    findEntry(page.registry, "Echo field"),
  ).not.toHaveProperty("description")

  expect(
    await readOutputs(page.registry, [
      "Echo field",
      "Named icon",
    ]),
  ).not.toMatch(/731|732/)

  await page.unmount()
})
