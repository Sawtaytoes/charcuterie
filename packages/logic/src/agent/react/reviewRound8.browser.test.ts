/**
 * Review round 8 of DOM-owned controls. Private text is kept as each
 * element's own joined text and as its runs, never as a bare text node
 * that is a slice of a longer run, so a JSX interpolation such as
 * `{8}` blanks nothing. A rendered `<br>` sets words apart in parts and
 * names. A tracked part a callback moves into a masked place inside a
 * shadow root makes the read check again. Each repro below failed
 * before the change.
 */

import { createElement, useRef } from "react"
import { createPortal } from "react-dom"
import { expect, test } from "vitest"

import { createAgentBridge } from "../createAgentBridge.ts"
import type { AgentSnapshotEntry } from "../types.ts"
import {
  AgentOwnedPlaceScope,
  useAgentControl,
  useAgentEntryNode,
} from "./index.ts"
import {
  Field,
  findEntry,
  listEntries,
  mount,
  readOutputs,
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

/** A page whose secret field's error is `error`, beside plain text. */
const mountValidationPage = (
  error: Parameters<typeof createElement>[2],
) =>
  mount(
    createElement(
      "div",
      null,
      createElement(Field, {
        error,
        id: "password",
        label: "Password",
        type: "password",
      }),
      createElement(SeamButton, null, "Page 8"),
      createElement(SeamButton, null, "Characters"),
      createElement(Field, {
        description: "Pick 8 tags",
        error: "Characters left",
        id: "tags",
        label: "Tags",
        value: "8",
      }),
    ),
  )

test("a secret error built from a JSX interpolation blanks no unrelated name, help text, or value", async () => {
  for (const error of [
    // Three text nodes: "Must be ", "8", and " characters".
    ["Must be ", "8", " characters"],
    "Must be 8 characters",
  ]) {
    const page = await mountValidationPage(error)

    const entries = listEntries(page.registry)

    expect(
      entries
        .filter((entry) => entry.component === "Button")
        .map(({ label }) => label),
    ).toEqual(["Page 8", "Characters"])

    expect(findEntry(page.registry, "Tags")).toMatchObject({
      description: "Pick 8 tags",
      error: "Characters left",
      value: "8",
    })

    // The whole sentence is still private.
    expect(
      await readOutputs(page.registry, ["Tags", "Page"]),
    ).not.toMatch(/Must be 8 characters/)

    await page.unmount()
  }
})

test("a bold fragment of a secret error is still kept on its own", async () => {
  const echo = await mount(
    createElement(
      "div",
      null,
      createElement(Field, {
        error: [
          "Code ",
          createElement(
            "strong",
            { key: "bold" },
            "Amber 9292",
          ),
          " expired",
        ],
        id: "pin",
        label: "Access code",
        type: "password",
      }),
      createElement(SeamButton, null, "Amber 9292"),
      // A word of the sentence outside the bold fragment blanks nothing.
      createElement(SeamButton, null, "Expired"),
    ),
  )

  expect(
    listEntries(echo.registry)
      .filter((entry) => entry.component === "Button")
      .map(({ isNameWithheld, label }) => [
        label,
        isNameWithheld === true,
      ]),
  ).toEqual([
    ["", true],
    ["Expired", false],
  ])

  await echo.unmount()
})

test("a rendered <br> sets words apart in a part and in a name", async () => {
  const page = await mount(
    createElement(
      "div",
      null,
      createElement(Field, {
        description: [
          "One",
          createElement("br", { key: "break" }),
          "Two",
        ],
        id: "broken",
        label: "Broken help",
      }),
      createElement(SeamButton, null, [
        "Three",
        createElement("br", { key: "break" }),
        "Four",
      ]),
    ),
  )

  expect(
    findEntry(page.registry, "Broken help"),
  ).toMatchObject({
    description: "One Two",
  })

  expect(
    listEntries(page.registry)
      .filter((entry) => entry.component === "Button")
      .map(({ label }) => label),
  ).toEqual(["Three Four"])

  await page.unmount()
})

test("a tracked part a later callback moves into a masked place inside a shadow root makes the read check again", async () => {
  const host = document.createElement("div")

  document.body.append(host)

  const shadow = host.attachShadow({ mode: "open" })

  const inner = document.createElement("div")

  shadow.append(inner)

  const panels: { current: HTMLDivElement | null } = {
    current: null,
  }

  /** A secret owner: its panel is a masked place. */
  const SecretOwner = () => {
    const panel = useRef<HTMLDivElement>(null)

    panels.current = panel.current

    const owner = useAgentEntryNode({
      component: "Tabs",
      getChoices: () => [{ label: "One", value: "one" }],
      isSecret: true,
      kind: "singlePicker",
      label: "Sections",
      ownership: "component",
      read: () => "one",
    })

    return createElement(
      AgentOwnedPlaceScope,
      {
        getElement: () => panel.current,
        getLabel: () => "One",
        owner,
      },
      createElement("div", {
        ref: (element: HTMLDivElement | null) => {
          panel.current = element
          panels.current = element
        },
      }),
    )
  }

  const page = await mount(
    createPortal(
      createElement(
        "div",
        null,
        createElement(SecretOwner),
        createElement(Field, {
          description: "Moved help 3737",
          id: "moved",
          label: "Moved field",
        }),
        createElement(SeamButton, null, "Later"),
      ),
      inner,
    ),
  )

  const description = shadow.getElementById(
    "moved-description",
  )

  const home = description?.parentElement ?? null

  if (!description || !home || !panels.current) {
    throw new Error("the page did not render")
  }

  const panel = panels.current

  // After the field's description was read: the button is read later.
  const canRead = ({ label }: { label: string }) => {
    if (label === "Later") {
      panel.append(description)
    }

    return true
  }

  const entries = createAgentBridge(page.registry, {
    canRead,
  })
    .snapshot()
    .filter(
      (entry): entry is AgentSnapshotEntry =>
        entry.ref !== "more" && "component" in entry,
    )

  // Put back, so React can unmount what it rendered.
  home.append(description)

  const moved = entries.find(
    (entry) => entry.label === "Moved field",
  )

  expect(moved).toBeDefined()

  expect(moved).not.toHaveProperty("description")

  expect(JSON.stringify(entries)).not.toMatch(/3737/)

  await page.unmount()

  host.remove()
})
