/**
 * Review round 9 of DOM-owned controls. A `<br>` sets words apart only
 * when it is itself shown and not private, as a text node must be. A
 * tracked part's private text is collected as the part is read for
 * output, as rendered text alone, so a naming attribute inside it
 * neither blanks unrelated text nor hides what it renders. Each repro
 * below failed before the change.
 */

import { createElement } from "react"
import { expect, test } from "vitest"

import { createAgentBridge } from "../createAgentBridge.ts"
import type { AgentReadContext } from "../types.ts"
import { useAgentControl } from "./index.ts"
import {
  Field,
  findEntry,
  listEntries,
  mount,
} from "./ownSources.testHelpers.ts"

/** A button named by its own content, through the seam. */
const SeamButton = ({
  children,
}: {
  children: Parameters<typeof createElement>[2]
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

const MARKS = [
  {
    mark: { "aria-hidden": "true" },
    name: "aria-hidden",
    page: "OneTwo",
  },
  {
    mark: { "data-agent-hidden": "" },
    name: "data-agent-hidden",
    page: "OneTwo",
  },
  // The page's own name holds private text, so its line break too.
  {
    mark: { "data-agent-secret": "" },
    name: "data-agent-secret",
    page: "One Two",
  },
] as const

/** `One`, a `<br>` under `mark`, then `Two`. */
const toBrokenText = (mark: Record<string, string>) => [
  "One",
  createElement(
    "span",
    { ...mark, key: "mark" },
    createElement("br"),
  ),
  "Two",
]

test("a <br> under a hiding mark sets no words apart in a name's output or page form, or in a description", async () => {
  for (const { mark, name, page: pageText } of MARKS) {
    const page = await mount(
      createElement(
        "div",
        null,
        createElement(SeamButton, null, toBrokenText(mark)),
        createElement(Field, {
          description: toBrokenText(mark),
          id: "broken",
          label: "Broken help",
        }),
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

    const button = createAgentBridge(page.registry, {
      canRead,
    })
      .snapshot()
      .find(
        (entry) =>
          "component" in entry &&
          entry.component === "Button",
      )

    expect([name, seen]).toEqual([name, [pageText]])

    expect([name, button]).toMatchObject([
      name,
      { label: "OneTwo" },
    ])

    expect([
      name,
      findEntry(page.registry, "Broken help"),
    ]).toMatchObject([name, { description: "OneTwo" }])

    await page.unmount()
  }
})

test("a naming attribute inside a secret error neither blanks unrelated text nor hides the text it labels", async () => {
  const page = await mount(
    createElement(
      "div",
      null,
      createElement(Field, {
        error: [
          "Code ",
          createElement("span", {
            "aria-label": "Refresh",
            key: "icon",
          }),
          createElement(
            "strong",
            { "aria-label": "Formatting", key: "bold" },
            "Birch 6561",
          ),
          " expired",
        ],
        id: "pin",
        label: "Access code",
        type: "password",
      }),
      createElement(SeamButton, null, "Refresh"),
      createElement(Field, {
        description: "Use Refresh to reload",
        id: "help",
        label: "Reload help",
      }),
      createElement(SeamButton, null, "Formatting"),
      createElement(SeamButton, null, "Birch 6561"),
      createElement(
        SeamButton,
        null,
        "Code Birch 6561 expired",
      ),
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
    ["Refresh", false],
    ["Formatting", false],
    ["", true],
    ["", true],
  ])

  expect(
    findEntry(page.registry, "Reload help"),
  ).toMatchObject({
    description: "Use Refresh to reload",
  })

  await page.unmount()
})
