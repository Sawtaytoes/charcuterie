/**
 * Review round 10 of DOM-owned controls. An element that is not inline
 * sets its text apart by its computed display, whether or not it gives
 * text, as Chromium's own name does: checked here against Chromium's
 * accessibility tree. A hidden or private `<br>` still gives no space
 * itself. Hidden fragments keep text under a secret mark nested in the
 * element, and a hidden element's naming attribute and rendered text
 * are kept as two phrases. Each repro below failed before the change.
 */

import type { ReactNode } from "react"
import { createElement, useRef } from "react"
import { expect, test } from "vitest"
import {
  readChromiumText,
  readChromiumTexts,
} from "../../../testHelpers/chromiumText.ts"
import { createAgentBridge } from "../createAgentBridge.ts"
import type { AgentReadContext } from "../types.ts"
import {
  readAgentName,
  useAgentControl,
  useAgentEntry,
} from "./index.ts"
import {
  Field,
  findEntry,
  listEntries,
  mount,
  readOutputs,
} from "./ownSources.testHelpers.ts"

type Children = Parameters<typeof createElement>[2]

/**
 * A button named by its own content, through the seam: a flex box, as
 * a stock `Button` is, so each child is a flex item and computes as a
 * block.
 */
const FlexButton = ({
  children,
}: {
  children?: Children
}) => {
  const ref = useAgentControl<HTMLButtonElement>(
    undefined,
    "Button",
    "button",
  )

  return createElement(
    "button",
    {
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
}: {
  children?: Children
}) => {
  const ref = useAgentControl<HTMLButtonElement>(
    undefined,
    "Button",
    "button",
  )

  return createElement(
    "button",
    { ref, type: "button" },
    children,
  )
}

/** `first`, a `<br>` under `mark`, then `second`. */
const toBrokenText = (
  first: string,
  mark: Record<string, string>,
  second: string,
) => [
  first,
  createElement(
    "span",
    { ...mark, key: "mark" },
    createElement("br"),
  ),
  second,
]

/**
 * Each button's text: Chromium's name, the page's name a policy sees,
 * and the name the output shows. Chromium 153 gave the first column.
 */
const BUTTONS: readonly {
  button: (props: { children?: Children }) => ReactNode
  children: () => Children
  name: string
  output: string
  page: string
}[] = [
  {
    button: FlexButton,
    children: () =>
      toBrokenText("One", { "aria-hidden": "true" }, "Two"),
    name: "One Two",
    output: "One Two",
    page: "One Two",
  },
  {
    button: FlexButton,
    children: () =>
      toBrokenText(
        "Three",
        { "data-agent-hidden": "" },
        "Four",
      ),
    name: "Three Four",
    output: "Three Four",
    page: "Three Four",
  },
  {
    button: FlexButton,
    children: () => [
      "North",
      createElement("span", { key: "empty" }),
      "South",
    ],
    name: "North South",
    output: "North South",
    page: "North South",
  },
  {
    button: FlexButton,
    children: () => [
      createElement("div", { key: "upper" }, "Upper"),
      createElement("div", { key: "lower" }, "Lower"),
    ],
    name: "Upper Lower",
    output: "Upper Lower",
    page: "Upper Lower",
  },
  {
    button: PlainButton,
    children: () =>
      toBrokenText(
        "Five",
        { "aria-hidden": "true" },
        "Six",
      ),
    name: "FiveSix",
    output: "FiveSix",
    page: "FiveSix",
  },
  {
    button: PlainButton,
    children: () => [
      "East",
      createElement("span", { key: "empty" }),
      "West",
    ],
    name: "EastWest",
    output: "EastWest",
    page: "EastWest",
  },
]

/**
 * A description's inline break under each hiding mark: Chromium sets
 * words apart where the break is exposed to it, and the output never
 * does, since the break is hidden or private there.
 */
const DESCRIPTION_MARKS: readonly {
  description: string
  mark: Record<string, string>
  name: string
}[] = [
  {
    description: "OneTwo",
    mark: { "aria-hidden": "true" },
    name: "aria-hidden",
  },
  {
    description: "One Two",
    mark: { "data-agent-hidden": "" },
    name: "data-agent-hidden",
  },
  {
    description: "One Two",
    mark: { "data-agent-secret": "" },
    name: "data-agent-secret",
  },
]

test("names set words apart as Chromium's own does: by each element's computed display, and by a break only where it is exposed", async () => {
  const page = await mount(
    createElement(
      "div",
      null,
      BUTTONS.map(({ button, children }, index) =>
        createElement(button, { key: index }, children()),
      ),
    ),
  )

  const seen: string[] = []

  const canRead = ({
    component,
    label,
  }: AgentReadContext) => {
    if (component === "Button") {
      seen.push(label)
    }

    return true
  }

  const outputs = createAgentBridge(page.registry, {
    canRead,
  })
    .snapshot()
    .flatMap((entry) =>
      "component" in entry && entry.component === "Button"
        ? [entry.label]
        : [],
    )

  // One batch: each protocol round trip is slow on a busy runner.
  const chromium = (
    await readChromiumTexts([
      ...document.querySelectorAll<HTMLButtonElement>(
        "button",
      ),
    ])
  ).map(({ name }) => name)

  expect(chromium).toEqual(BUTTONS.map(({ name }) => name))

  expect(seen).toEqual(BUTTONS.map(({ page }) => page))

  expect(outputs).toEqual(
    BUTTONS.map(({ output }) => output),
  )

  // The page's name is Chromium's.
  expect(seen).toEqual(chromium)

  await page.unmount()
})

test.each(DESCRIPTION_MARKS)(
  "a description sets words apart as Chromium's own does, by a break only where it is exposed: under $name",
  async ({ description, mark }) => {
    const page = await mount(
      createElement(Field, {
        description: toBrokenText("One", mark, "Two"),
        id: "broken",
        label: "Broken help",
      }),
    )

    const input = document.getElementById("broken")

    if (!input) {
      throw new Error("the field did not render")
    }

    // Only for Chromium: the engine reads the tracked part itself.
    input.setAttribute(
      "aria-describedby",
      "broken-description",
    )

    expect(
      (await readChromiumText(input)).description,
    ).toBe(description)

    expect(
      findEntry(page.registry, "Broken help"),
    ).toMatchObject({ description: "OneTwo" })

    await page.unmount()
  },
)

/** A secret picker whose choices are named by its own tab elements. */
const SecretTabs = ({
  tabs,
}: {
  tabs: readonly Children[]
}) => {
  const group = useRef<HTMLDivElement>(null)

  useAgentEntry({
    component: "Tabs",
    getChoices: () =>
      [...(group.current?.children ?? [])].map(
        (tab, index) => ({
          label: readAgentName(tab).text,
          value: `tab-${index}`,
        }),
      ),
    getElement: () => group.current,
    isSecret: true,
    kind: "singlePicker",
    label: "Secret tabs",
    ownership: "component",
    read: () => "tab-0",
  })

  return createElement(
    "div",
    { ref: group, role: "tablist" },
    tabs.map((tab, index) =>
      createElement(
        "button",
        { key: index, role: "tab", type: "button" },
        tab,
      ),
    ),
  )
}

test("text under a secret mark nested in a secret picker's choice is kept, so a name elsewhere that spells it is withheld", async () => {
  const page = await mount(
    createElement(
      "div",
      null,
      createElement(SecretTabs, {
        tabs: [
          "Plain tab",
          [
            "Nest ",
            createElement(
              "span",
              { "data-agent-secret": "", key: "secret" },
              "Wren 764",
            ),
          ],
        ],
      }),
      createElement(PlainButton, null, "Wren 764"),
      createElement(PlainButton, null, "Nest"),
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
    ["", true],
    ["Nest", false],
  ])

  expect(
    await readOutputs(page.registry, [
      "Secret tabs",
      "Nest",
    ]),
  ).not.toMatch(/764/)

  await page.unmount()
})

/** A span hidden by `aria-hidden` that names itself `label`. */
const toLabelledHidden = (label: string, text: string) => {
  // Spread: the markup itself is what is tested.
  const naming = { "aria-label": label }

  return createElement(
    "span",
    { ...naming, "aria-hidden": "true", key: "hidden" },
    text,
  )
}

test("a hidden element's naming attribute and its rendered text are kept as two phrases, in a name and in hidden fragments", async () => {
  const page = await mount(
    createElement(
      "div",
      null,
      createElement(PlainButton, null, [
        "Open ",
        toLabelledHidden("Attribute 624", "Rendered 624"),
      ]),
      createElement(SecretTabs, {
        tabs: [
          [
            "Shut ",
            toLabelledHidden(
              "Attribute 625",
              "Rendered 625",
            ),
          ],
        ],
      }),
      createElement(PlainButton, null, "Attribute 624"),
      createElement(PlainButton, null, "Rendered 624"),
      createElement(PlainButton, null, "Attribute 625"),
      createElement(PlainButton, null, "Rendered 625"),
      createElement(Field, {
        description: "Rendered 624",
        error: "Rendered 625",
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
    ["Open", false],
    ["", true],
    ["", true],
    ["", true],
    ["", true],
  ])

  const echo = findEntry(page.registry, "Echo field")

  expect(echo).toBeDefined()

  expect(echo).not.toHaveProperty("description")

  expect(echo).not.toHaveProperty("error")

  expect(
    await readOutputs(page.registry, [
      "Echo field",
      "Open",
    ]),
  ).not.toMatch(/624|625/)

  await page.unmount()
})
