import { composeStories } from "@storybook/react"
import { useState } from "react"
import type { Root } from "react-dom/client"
import { createRoot } from "react-dom/client"
import {
  expect,
  userEvent,
  waitFor,
  within,
} from "storybook/test"
import { afterEach, test, vi } from "vitest"

import { Dialog } from "../Dialog/Dialog.tsx"
import { expectNoAxeViolations } from "../expectNoAxeViolations.testHelpers.ts"
import {
  finishMotion,
  HELD_MOTION,
} from "../motion.testHelpers.ts"
import { mountStory } from "../mountStory.testHelpers.ts"
import { expectAgentDrivable } from "../testing/index.ts"
import * as stories from "./CatalogPicker.stories.tsx"
import {
  CatalogPicker,
  type CatalogPickerGroup,
  type CatalogPickerItem,
  type CatalogPickerProps,
} from "./CatalogPicker.tsx"
import { ClearIcon } from "./catalogPicker.storyHelpers.tsx"

const {
  AllStates,
  Interactive,
  Playground,
  Responsive,
  WithoutFavorites,
} = composeStories(stories)

type MountableStory = Parameters<typeof mountStory>[0]

/** Open a story's picker by its trigger name and wait for the search field to take focus. */
const openPicker = async (
  story: MountableStory,
  triggerName: string,
) => {
  const mounted = await mountStory(story)

  const trigger = expectAgentDrivable(mounted.canvas, {
    name: triggerName,
    role: "button",
  })

  await userEvent.click(trigger)

  const input = expectAgentDrivable(mounted.body, {
    role: "combobox",
  })

  await waitFor(() => {
    expect(input).toHaveFocus()
  })

  const dialog = expectAgentDrivable(mounted.body, {
    role: "dialog",
  })

  return { ...mounted, dialog, input, trigger }
}

const optionNames = (listbox: HTMLElement) =>
  Array.from(
    listbox.querySelectorAll<HTMLElement>("[role=option]"),
  ).map((option) => (option.textContent ?? "").trim())

const railButton = (
  body: Parameters<typeof expectAgentDrivable>[0],
  name: string,
) =>
  expectAgentDrivable(body, {
    name,
    role: "button",
  })

test("the trigger is named by its label and the chosen item, and opens a dialog", async () => {
  const { canvas, canvasElement } =
    await mountStory(Playground)

  const trigger = expectAgentDrivable(canvas, {
    name: "Agent: Lumen 4, Contoso",
    role: "button",
  })

  await expect(trigger).toHaveAttribute(
    "aria-haspopup",
    "dialog",
  )
  await expect(trigger).toHaveAttribute(
    "aria-expanded",
    "false",
  )

  await expectNoAxeViolations(canvasElement)
})

test("opening on a favorite lands on Favorites with the chosen row active", async () => {
  const { body, dialog, input } = await openPicker(
    Playground,
    "Agent: Lumen 4, Contoso",
  )

  await expect(dialog).toHaveAccessibleName(
    "Agent: Lumen 4, Contoso",
  )

  await expect(
    railButton(body, "Favorites"),
  ).toHaveAttribute("aria-pressed", "true")

  const listbox = expectAgentDrivable(body, {
    name: "Agent",
    role: "listbox",
  })

  await expect(input).toHaveAttribute(
    "aria-controls",
    listbox.id,
  )

  // Favorites order, framed by the pinned rows, and the Contoso
  // (Work) favorite is its own row.
  await expect(optionNames(listbox)).toEqual([
    "DefaultWhatever the app picks",
    "Lumen 4ct-lumen-4",
    "Swift 3nw-swift-3",
    "Lumen 4Work account",
    // "TL" is Tailspin Labs' initials badge: decorative, so in the
    // text but not in the accessible name.
    "TLGlide 2ts-glide-2",
    "Choose per taskAsk every time",
  ])

  const chosen = body.getAllByRole("option", {
    selected: true,
  })

  await expect(chosen).toHaveLength(1)
  await expect(input).toHaveAttribute(
    "aria-activedescendant",
    chosen[0]?.id,
  )

  await expectNoAxeViolations(dialog)
})

test("opening on a non-favorite lands on its group and centres the chosen row", async () => {
  const { body, input } = await openPicker(
    Interactive,
    "Agent: Harbor 4, Northwind",
  )

  await expect(
    railButton(body, "Northwind"),
  ).toHaveAttribute("aria-pressed", "true")
  await expect(
    railButton(body, "Favorites"),
  ).toHaveAttribute("aria-pressed", "false")

  const chosen = body.getByRole("option", {
    selected: true,
  })

  await expect(chosen).toHaveTextContent("Harbor 4")
  await expect(input).toHaveAttribute(
    "aria-activedescendant",
    chosen.id,
  )

  // Highlighting it is not showing it: the row must be inside the
  // list's visible box once the panel's height cap has landed.
  await waitFor(() => {
    const listBox = (
      chosen.closest("[role=listbox]") as HTMLElement
    ).getBoundingClientRect()
    const rowBox = chosen.getBoundingClientRect()

    expect(rowBox.top).toBeGreaterThanOrEqual(
      listBox.top - 1,
    )
    expect(rowBox.bottom).toBeLessThanOrEqual(
      listBox.bottom + 1,
    )
  })
})

test("without favorites there is no Favorites tab, and a group with no rows is left off", async () => {
  const { body } = await openPicker(
    WithoutFavorites,
    "Agent without favorites: Margin 2, Litware",
  )

  await expect(
    body.queryByRole("button", { name: "Favorites" }),
  ).toBeNull()
  await expect(
    body.queryByRole("button", { name: "Adatum" }),
  ).toBeNull()

  await expect(railButton(body, "Litware")).toHaveAttribute(
    "aria-pressed",
    "true",
  )

  const toolbar = expectAgentDrivable(body, {
    name: "Agent without favorites groups",
    role: "toolbar",
  })

  await expect(toolbar).toHaveAttribute(
    "aria-orientation",
    "vertical",
  )
  await expect(
    Array.from(
      toolbar.querySelectorAll("button"),
      (button) => button.getAttribute("aria-label"),
    ),
  ).toEqual([
    "Northwind",
    "Contoso",
    "Contoso (Work)",
    "Fabrikam",
    "Tailspin Labs",
    "Litware",
  ])
})

test("a rail click shows that group, pinned rows included, and keeps focus in the search", async () => {
  const { body, input } = await openPicker(
    Playground,
    "Agent: Lumen 4, Contoso",
  )

  await userEvent.click(railButton(body, "Fabrikam"))

  await waitFor(() => {
    expect(railButton(body, "Fabrikam")).toHaveAttribute(
      "aria-pressed",
      "true",
    )
  })

  await expect(input).toHaveFocus()

  const names = optionNames(body.getByRole("listbox"))

  await expect(names[0]).toMatch(/^Default/u)
  await expect(names.at(-1)).toMatch(/^Choose per task/u)
  await expect(names).toHaveLength(9)
  await expect(
    body.getByRole("option", {
      name: /Loom 5 \(retired\)/u,
    }),
  ).toBeDisabled()
})

test("typing searches every group under headings, and no tab is current", async () => {
  const { body, input } = await openPicker(
    Playground,
    "Agent: Lumen 4, Contoso",
  )

  await userEvent.keyboard("LUMEN")

  await waitFor(() => {
    expect(body.getAllByRole("group")).toHaveLength(2)
  })

  const groups = body.getAllByRole("group")

  await expect(groups[0]).toHaveAccessibleName("Contoso")
  await expect(groups[1]).toHaveAccessibleName(
    "Contoso (Work)",
  )
  await expect(body.getAllByRole("option")).toHaveLength(6)

  for (const button of Array.from(
    body.getByRole("toolbar").querySelectorAll("button"),
  )) {
    await expect(button).toHaveAttribute(
      "aria-pressed",
      "false",
    )
  }

  // A live query owns the highlight: the top match, not the chosen row.
  await expect(input).toHaveAttribute(
    "aria-activedescendant",
    body.getAllByRole("option")[0]?.id,
  )

  await expectNoAxeViolations(body.getByRole("dialog"))
})

test("every word must match, against the label, the description, or the group", async () => {
  const { body } = await openPicker(
    Playground,
    "Agent: Lumen 4, Contoso",
  )

  // "work" is the Work account's description and group label; the
  // plain Contoso rows have neither.
  await userEvent.keyboard("work   lumen")

  await waitFor(() => {
    expect(body.getAllByRole("option")).toHaveLength(3)
  })

  await expect(
    body.getByRole("group"),
  ).toHaveAccessibleName("Contoso (Work)")

  await userEvent.clear(body.getByRole("combobox"))
  await userEvent.keyboard("litware")

  await waitFor(() => {
    expect(body.getAllByRole("option")).toHaveLength(5)
  })

  await userEvent.clear(body.getByRole("combobox"))
  await userEvent.keyboard("default")

  // A pinned row matches like any other, outside every group.
  await waitFor(() => {
    expect(optionNames(body.getByRole("listbox"))).toEqual([
      "DefaultWhatever the app picks",
    ])
  })
  await expect(body.queryAllByRole("group")).toHaveLength(0)
})

test("a search with no match shows the empty label", async () => {
  const { body, input } = await openPicker(
    Playground,
    "Agent: Lumen 4, Contoso",
  )

  await userEvent.keyboard("zzz")

  await waitFor(() => {
    expect(body.getByText("No matches")).toBeVisible()
  })

  await expect(body.queryByRole("listbox")).toBeNull()
  await expect(input).toHaveAttribute(
    "aria-expanded",
    "false",
  )
  await expect(input).not.toHaveAttribute(
    "aria-activedescendant",
  )
})

test("the arrows skip a disabled row, and stop at either end", async () => {
  const { body, input } = await openPicker(
    Playground,
    "Agent: Lumen 4, Contoso",
  )

  await userEvent.click(railButton(body, "Fabrikam"))

  const option = (name: RegExp) =>
    body.getByRole("option", { name })

  // Far more presses than rows: the last one holds.
  await userEvent.keyboard("{ArrowDown>30/}")

  await waitFor(() => {
    expect(input).toHaveAttribute(
      "aria-activedescendant",
      option(/^Choose per task/u).id,
    )
  })

  // Up from the last row passes over the disabled "Loom 5 (retired)".
  await userEvent.keyboard("{ArrowUp}")

  await waitFor(() => {
    expect(input).toHaveAttribute(
      "aria-activedescendant",
      option(/^Spindle Vision/u).id,
    )
  })

  await userEvent.keyboard("{ArrowDown}")

  await waitFor(() => {
    expect(input).toHaveAttribute(
      "aria-activedescendant",
      option(/^Choose per task/u).id,
    )
  })

  await userEvent.keyboard("{ArrowUp>30/}")

  await waitFor(() => {
    expect(input).toHaveAttribute(
      "aria-activedescendant",
      option(/^Default/u).id,
    )
  })
})

test("Enter chooses the active row, closes, and returns focus to the trigger", async () => {
  const { body, canvas, input } = await openPicker(
    Interactive,
    "Agent: Harbor 4, Northwind",
  )

  await userEvent.keyboard("weave 1")

  await waitFor(() => {
    expect(input).toHaveAttribute(
      "aria-activedescendant",
      body.getByRole("option", { name: /^Weave Code 1/u })
        .id,
    )
  })

  await userEvent.keyboard("{Enter}")

  await waitFor(() => {
    expect(body.queryByRole("dialog")).toBeNull()
  })

  const trigger = expectAgentDrivable(canvas, {
    name: "Agent: Weave Code 1, Fabrikam",
    role: "button",
  })

  await waitFor(() => {
    expect(trigger).toHaveFocus()
  })
})

test("a click on a row chooses it and closes", async () => {
  const { body, canvas } = await openPicker(
    Interactive,
    "Agent: Harbor 4, Northwind",
  )

  await userEvent.click(
    body.getByRole("option", {
      name: /^Atlas 2 Reasoning/u,
    }),
  )

  await waitFor(() => {
    expect(body.queryByRole("dialog")).toBeNull()
  })

  expectAgentDrivable(canvas, {
    name: "Agent: Atlas 2 Reasoning, Northwind",
    role: "button",
  })
})

test("Escape clears the query first, then closes and returns focus to the trigger", async () => {
  const { body, input, trigger } = await openPicker(
    Interactive,
    "Agent: Harbor 4, Northwind",
  )

  await userEvent.keyboard("glide")

  await expect(input).toHaveValue("glide")

  await userEvent.keyboard("{Escape}")

  await expect(input).toHaveValue("")
  await expect(body.getByRole("dialog")).toBeInTheDocument()

  // The view is the tab again, not the search.
  await waitFor(() => {
    expect(railButton(body, "Northwind")).toHaveAttribute(
      "aria-pressed",
      "true",
    )
  })

  await userEvent.keyboard("{Escape}")

  await waitFor(() => {
    expect(body.queryByRole("dialog")).toBeNull()
  })

  await waitFor(() => {
    expect(trigger).toHaveFocus()
  })
})

test("Tab moves between the search and the rail, where the arrows choose a group", async () => {
  const { body, input } = await openPicker(
    Interactive,
    "Agent: Harbor 4, Northwind",
  )

  await userEvent.keyboard("{Tab}")

  // The rail is one tab stop, and it is the current tab.
  await waitFor(() => {
    expect(railButton(body, "Northwind")).toHaveFocus()
  })

  await userEvent.keyboard("{ArrowDown}")

  await waitFor(() => {
    expect(railButton(body, "Contoso")).toHaveFocus()
  })

  // Moving focus does not press it; Enter does.
  await expect(railButton(body, "Contoso")).toHaveAttribute(
    "aria-pressed",
    "false",
  )

  await userEvent.keyboard("{End}")

  await waitFor(() => {
    expect(railButton(body, "Litware")).toHaveFocus()
  })

  await userEvent.keyboard("{ArrowDown}")

  // Wraps.
  await waitFor(() => {
    expect(railButton(body, "Favorites")).toHaveFocus()
  })

  await userEvent.keyboard("{ArrowDown}{ArrowDown}{Enter}")

  await waitFor(() => {
    expect(railButton(body, "Contoso")).toHaveAttribute(
      "aria-pressed",
      "true",
    )
  })

  await expect(
    optionNames(body.getByRole("listbox")),
  ).toContain("Prism 2 Fastct-prism-2-fast")

  await userEvent.keyboard("{Tab}")

  await waitFor(() => {
    expect(input).toHaveFocus()
  })

  await userEvent.keyboard("{Shift>}{Tab}{/Shift}")

  await waitFor(() => {
    expect(railButton(body, "Contoso")).toHaveFocus()
  })

  // Escape from the rail closes too.
  await userEvent.keyboard("{Escape}")

  await waitFor(() => {
    expect(body.queryByRole("dialog")).toBeNull()
  })
})

test("the panel fits the window, rail and all", async () => {
  const { body, dialog } = await openPicker(
    Interactive,
    "Agent: Harbor 4, Northwind",
  )

  await waitFor(() => {
    const box = dialog.getBoundingClientRect()

    expect(box.left).toBeGreaterThanOrEqual(0)
    expect(box.right).toBeLessThanOrEqual(
      document.documentElement.clientWidth,
    )
    expect(box.bottom).toBeLessThanOrEqual(
      window.innerHeight,
    )
  })

  const toolbarBox = body
    .getByRole("toolbar")
    .getBoundingClientRect()
  const listBox = body
    .getByRole("listbox")
    .getBoundingClientRect()

  await expect(toolbarBox.width).toBeGreaterThan(0)
  // The list keeps a usable width beside the rail.
  await expect(listBox.width).toBeGreaterThan(200)
  await expect(listBox.left).toBeGreaterThanOrEqual(
    toolbarBox.right - 1,
  )
})

test("a disabled picker does not open", async () => {
  const { body, canvas } = await mountStory(AllStates)

  const trigger = expectAgentDrivable(canvas, {
    name: "Disabled agent: Lumen 4, Contoso",
    role: "button",
  })

  await expect(trigger).toBeDisabled()

  await userEvent.click(trigger, { pointerEventsCheck: 0 })

  await expect(body.queryAllByRole("dialog")).toHaveLength(
    0,
  )
})

test("the inline board names each panel and has no axe issues", async () => {
  const { canvas, canvasElement } =
    await mountStory(AllStates)

  expectAgentDrivable(canvas, {
    name: "Search panel",
    role: "combobox",
  })
  expectAgentDrivable(canvas, {
    name: "Empty panel groups",
    role: "toolbar",
  })

  await expectNoAxeViolations(canvasElement)
})

test("a stretched trigger keeps the chevron inside and ends a long name in an ellipsis", async () => {
  const { canvas } = await mountStory(Responsive)

  const trigger = expectAgentDrivable(canvas, {
    name: "Long agent at 15rem: Tailwind Research Preview With A Very Long Name, Tailspin Labs",
    role: "button",
  })

  const triggerBox = trigger.getBoundingClientRect()
  const chevronBox = (
    trigger.querySelector("svg:last-of-type") as SVGElement
  ).getBoundingClientRect()

  await expect(trigger.scrollWidth).toBe(
    trigger.clientWidth,
  )
  await expect(chevronBox.right).toBeLessThanOrEqual(
    triggerBox.right,
  )
})

// ---------------------------------------------------------------------
// A picker whose props change while it is open — a catalog refresh, a
// disable — which a composed story cannot do. Mounted on its own root,
// as `overlayReturnFocus.test.tsx` does, and taken down after each test.
// ---------------------------------------------------------------------

const roots: { host: HTMLElement; root: Root }[] = []

afterEach(() => {
  for (const { host, root } of roots.splice(0)) {
    root.unmount()

    host.remove()
  }
})

// Invented. The first id has a space in it on purpose.
const SMALL_GROUPS: readonly CatalogPickerGroup[] = [
  { id: "provider one", label: "Provider One" },
  { id: "second", label: "Second Source" },
]

const ALPHA: CatalogPickerItem = {
  groupId: "provider one",
  label: "Alpha",
  value: "alpha",
}

const BETA: CatalogPickerItem = {
  groupId: "provider one",
  label: "Beta",
  value: "beta",
}

const GAMMA: CatalogPickerItem = {
  groupId: "second",
  label: "Gamma",
  value: "gamma",
}

const SMALL_ITEMS: readonly CatalogPickerItem[] = [
  ALPHA,
  BETA,
  GAMMA,
]

type SmallPickerProps = Partial<CatalogPickerProps>

/** Mount a small picker, and hand back a re-render with new props. */
const mountPicker = (props: SmallPickerProps = {}) => {
  const host = document.createElement("div")

  document.body.append(host)

  const root = createRoot(host)

  roots.push({ host, root })

  const chosen: string[] = []

  const render = (nextProps: SmallPickerProps = {}) => {
    root.render(
      <CatalogPicker
        groups={SMALL_GROUPS}
        items={SMALL_ITEMS}
        label="Model"
        onChange={(value) => {
          chosen.push(value)
        }}
        placeholder="Pick one"
        {...props}
        {...nextProps}
      />,
    )
  }

  render()

  return { body: within(document.body), chosen, render }
}

const openSmallPicker = async (
  props: SmallPickerProps = {},
  triggerName = "Model: Pick one",
) => {
  const mounted = mountPicker(props)

  const trigger = await waitFor(() =>
    mounted.body.getByRole("button", { name: triggerName }),
  )

  await userEvent.click(trigger)

  const input = mounted.body.getByRole("combobox")

  await waitFor(() => {
    expect(input).toHaveFocus()
  })

  return { ...mounted, input, trigger }
}

/** A row's text without its decorative mark (an initials badge is `aria-hidden`). */
const visibleName = (element: Element) => {
  const copy = element.cloneNode(true) as Element

  for (const hidden of copy.querySelectorAll(
    '[aria-hidden="true"]',
  )) {
    hidden.remove()
  }

  return copy.textContent?.trim()
}

const activeOptionName = (input: HTMLElement) => {
  const id = input.getAttribute("aria-activedescendant")

  const option =
    id === null ? null : document.getElementById(id)

  return option === null ? undefined : visibleName(option)
}

test("a catalog refresh keeps the highlight on the same row, and Enter chooses it", async () => {
  const { chosen, input, render } = await openSmallPicker()

  await expect(activeOptionName(input)).toBe("Alpha")

  await userEvent.keyboard("{ArrowDown}")

  await waitFor(() => {
    expect(activeOptionName(input)).toBe("Beta")
  })

  // The rows swap places under the highlight.
  render({ items: [BETA, ALPHA, GAMMA] })

  await waitFor(() => {
    expect(activeOptionName(input)).toBe("Beta")
  })

  await userEvent.keyboard("{Enter}")

  await expect(chosen).toEqual(["beta"])
})

test("a highlighted row that leaves, or is disabled, reseeds the highlight", async () => {
  const { input, render } = await openSmallPicker({
    items: [
      ALPHA,
      BETA,
      { ...ALPHA, label: "Alpha Two", value: "alpha-2" },
      GAMMA,
    ],
  })

  await userEvent.keyboard("{ArrowDown}")

  await waitFor(() => {
    expect(activeOptionName(input)).toBe("Beta")
  })

  // Disabled under the highlight: back to the first enabled row.
  render({
    items: [
      { ...ALPHA, isDisabled: true },
      { ...BETA, isDisabled: true },
      { ...ALPHA, label: "Alpha Two", value: "alpha-2" },
      GAMMA,
    ],
  })

  await waitFor(() => {
    expect(activeOptionName(input)).toBe("Alpha Two")
  })

  // Gone from the view: the same.
  render({ items: [ALPHA, BETA, GAMMA] })

  await waitFor(() => {
    expect(activeOptionName(input)).toBe("Alpha")
  })
})

test("a catalog refresh keeps each row's button, so a half-done click stays on its row", async () => {
  const { body, render } = await openSmallPicker()

  const alphaButton = body.getByRole("option", {
    name: "Alpha, Provider One",
  })

  // A pointer pressed on Alpha, then the rows swap under it: the
  // pressed button must still be Alpha's, not Beta's.
  render({ items: [BETA, ALPHA, GAMMA] })

  await waitFor(() => {
    expect(
      body.getAllByRole("option").map(visibleName),
    ).toEqual(["Beta", "Alpha"])
  })

  await expect(visibleName(alphaButton)).toBe("Alpha")
  await expect(alphaButton.isConnected).toBe(true)
})

test("a refresh during a search reseeds to the chosen row when it is shown", async () => {
  const { chosen, input, render } = await openSmallPicker(
    { value: "gamma" },
    "Model: Gamma, Second Source",
  )

  // Every label has an "a": a live query takes the top match.
  await userEvent.keyboard("a")

  await waitFor(() => {
    expect(activeOptionName(input)).toBe("Alpha")
  })

  await userEvent.keyboard("{ArrowDown}")

  await waitFor(() => {
    expect(activeOptionName(input)).toBe("Beta")
  })

  // Reordered and disabled under the highlight in one update.
  render({
    items: [{ ...BETA, isDisabled: true }, ALPHA, GAMMA],
  })

  await waitFor(() => {
    expect(activeOptionName(input)).toBe("Gamma")
  })

  await userEvent.keyboard("{Enter}")

  await expect(chosen).toEqual(["gamma"])
})

test("with no rail, Tab cycles between the search field and its clear button", async () => {
  const { body, input } = await openSmallPicker({
    clearIcon: <ClearIcon />,
    groups: [],
    items: [
      { groupId: null, label: "Alpha", value: "alpha" },
      { groupId: null, label: "Beta", value: "beta" },
    ],
  })

  // The field alone: Tab keeps focus in the picker.
  await userEvent.keyboard("{Tab}")

  await expect(input).toHaveFocus()

  await userEvent.keyboard("a")

  const clear = body.getByRole("button", {
    name: "Clear search",
  })

  await userEvent.keyboard("{Tab}")

  await waitFor(() => {
    expect(clear).toHaveFocus()
  })

  await userEvent.keyboard("{Tab}")

  await waitFor(() => {
    expect(input).toHaveFocus()
  })

  await userEvent.keyboard("{Shift>}{Tab}{/Shift}")

  await waitFor(() => {
    expect(clear).toHaveFocus()
  })

  await expect(
    body.getByRole("combobox"),
  ).toBeInTheDocument()
})

test("Escape inside a Dialog clears, then closes the picker, and never closes the dialog", async () => {
  const host = document.createElement("div")

  document.body.append(host)

  const root = createRoot(host)

  roots.push({ host, root })

  const onClose = vi.fn()

  root.render(
    <Dialog heading="Settings" isVisible onClose={onClose}>
      <CatalogPicker
        clearIcon={<ClearIcon />}
        groups={SMALL_GROUPS}
        items={SMALL_ITEMS}
        label="Model"
        onChange={() => undefined}
        placeholder="Pick one"
      />
    </Dialog>,
  )

  const body = within(document.body)

  const trigger = await waitFor(() =>
    body.getByRole("button", { name: "Model: Pick one" }),
  )

  await userEvent.click(trigger)

  const input = body.getByRole("combobox")

  await waitFor(() => {
    expect(input).toHaveFocus()
  })

  await userEvent.keyboard("al")

  await userEvent.keyboard("{Escape}")

  await expect(input).toHaveValue("")
  await expect(
    body.getByRole("dialog", { name: "Model: Pick one" }),
  ).toBeInTheDocument()

  await userEvent.keyboard("{Escape}")

  await waitFor(() => {
    expect(
      body.queryByRole("dialog", {
        name: "Model: Pick one",
      }),
    ).toBeNull()
  })

  await waitFor(() => {
    expect(trigger).toHaveFocus()
  })

  await expect(
    body.getByRole("dialog", { name: "Settings" }),
  ).toBeInTheDocument()
  await expect(onClose).not.toHaveBeenCalled()

  // The same from the clear button: it clears, and the dialog stays.
  await userEvent.click(trigger)

  await waitFor(() => {
    expect(body.getByRole("combobox")).toHaveFocus()
  })

  await userEvent.keyboard("al{Tab}")

  await waitFor(() => {
    expect(
      body.getByRole("button", { name: "Clear search" }),
    ).toHaveFocus()
  })

  await userEvent.keyboard("{Escape}")

  await waitFor(() => {
    expect(body.getByRole("combobox")).toHaveFocus()
  })

  await expect(body.getByRole("combobox")).toHaveValue("")
  await expect(onClose).not.toHaveBeenCalled()
})

test("a rail button that leaves while it has focus hands focus to the rail that is left", async () => {
  const { body, render } = await openSmallPicker(
    { value: "gamma" },
    "Model: Gamma, Second Source",
  )

  await userEvent.keyboard("{Tab}")

  const second = body.getByRole("button", {
    name: "Second Source",
  })

  await waitFor(() => {
    expect(second).toHaveFocus()
  })

  // Its last row goes, and the button with it.
  render({ items: [ALPHA, BETA] })

  await waitFor(() => {
    expect(second.isConnected).toBe(false)
  })

  await expect(
    body.getByRole("button", { name: "Provider One" }),
  ).toHaveFocus()
  await expect(body.getByRole("dialog")).toBeInTheDocument()
})

test("a repeated value is one row, the first wins everywhere, and the picker warns", async () => {
  const warn = vi
    .spyOn(console, "warn")
    .mockImplementation(() => undefined)

  try {
    const { body, input } = await openSmallPicker(
      {
        favorites: ["alpha"],
        items: [
          ...SMALL_ITEMS,
          {
            groupId: "second",
            label: "Alpha Copy",
            value: "alpha",
          },
        ],
        value: "alpha",
      },
      "Model: Alpha, Provider One",
    )

    await expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('item values ["alpha"]'),
    )

    // The Favorites tab, the list and the highlight agree on the first.
    await expect(
      body.getAllByRole("option", { selected: true }),
    ).toHaveLength(1)
    await expect(activeOptionName(input)).toBe("Alpha")

    await userEvent.keyboard("alpha")

    await waitFor(() => {
      expect(
        body.getAllByRole("option").map(visibleName),
      ).toEqual(["Alpha"])
    })
  } finally {
    warn.mockRestore()
  }
})

test("a search result group is named by its heading, even when its id has a space", async () => {
  const { body } = await openSmallPicker()

  await userEvent.keyboard("a")

  const group = await waitFor(() =>
    body.getByRole("group", { name: "Provider One" }),
  )

  await expect(
    within(group).getAllByRole("option"),
  ).toHaveLength(2)
  await expect(
    body.getByRole("group", { name: "Second Source" }),
  ).toBeInTheDocument()
})

test("Tab reaches the clear button between the search field and the rail, both ways", async () => {
  const { body, input } = await openSmallPicker({
    clearIcon: <ClearIcon />,
  })

  // No query, no clear button: the field and the rail.
  await userEvent.keyboard("{Tab}")

  const rail = body.getByRole("button", {
    name: "Provider One",
  })

  await waitFor(() => {
    expect(rail).toHaveFocus()
  })

  await userEvent.keyboard("{Shift>}{Tab}{/Shift}")

  await waitFor(() => {
    expect(input).toHaveFocus()
  })

  await userEvent.keyboard("be")

  const clear = body.getByRole("button", {
    name: "Clear search",
  })

  await userEvent.keyboard("{Tab}")

  await waitFor(() => {
    expect(clear).toHaveFocus()
  })

  await userEvent.keyboard("{Tab}")

  await waitFor(() => {
    expect(rail).toHaveFocus()
  })

  await userEvent.keyboard("{Tab}")

  await waitFor(() => {
    expect(input).toHaveFocus()
  })

  await userEvent.keyboard("{Shift>}{Tab}{/Shift}")

  await waitFor(() => {
    expect(rail).toHaveFocus()
  })

  await userEvent.keyboard("{Shift>}{Tab}{/Shift}")

  await waitFor(() => {
    expect(clear).toHaveFocus()
  })

  await userEvent.keyboard("{Shift>}{Tab}{/Shift}")

  await waitFor(() => {
    expect(input).toHaveFocus()
  })
})

test("keys that end an IME composition are not picker shortcuts, and Home and End move the caret", async () => {
  const { body, chosen, input } = await openSmallPicker()

  await userEvent.keyboard("alp")

  const dispatchComposing = (key: string) => {
    input.dispatchEvent(
      new KeyboardEvent("keydown", {
        bubbles: true,
        cancelable: true,
        isComposing: true,
        key,
      }),
    )
  }

  dispatchComposing("Enter")
  dispatchComposing("Escape")
  dispatchComposing("ArrowDown")

  await expect(chosen).toEqual([])
  await expect(input).toHaveValue("alp")
  await expect(body.getByRole("dialog")).toBeInTheDocument()
  await expect(activeOptionName(input)).toBe("Alpha")

  await userEvent.keyboard("{Home}")

  await expect(
    (input as HTMLInputElement).selectionStart,
  ).toBe(0)
  await expect(activeOptionName(input)).toBe("Alpha")

  await userEvent.keyboard("{End}")

  await expect(
    (input as HTMLInputElement).selectionStart,
  ).toBe(3)
})

test("a picker reopened while it is still fading out starts a fresh search", async () => {
  // The suite freezes motion; this is about the exit, so it is held
  // instead, as `usePresence.test.tsx` does.
  const frozenStyle = document.getElementById(
    "charcuterie-freeze-motion",
  )
  const tokens = [
    "--duration-fast",
    "--duration-normal",
    "--duration-slow",
  ]

  frozenStyle?.remove()

  for (const token of tokens) {
    document.body.style.setProperty(token, HELD_MOTION)
  }

  try {
    const { body, input, trigger } = await openSmallPicker(
      {
        value: "gamma",
      },
      "Model: Gamma, Second Source",
    )

    await userEvent.keyboard("al")

    await expect(input).toHaveValue("al")

    await userEvent.click(trigger)

    // Still on the page, leaving.
    await expect(
      document.querySelector('[role="dialog"][inert]'),
    ).not.toBeNull()

    await userEvent.click(trigger)

    const reopened = await waitFor(() => {
      const field = body.getByRole("combobox")

      expect(field).toHaveFocus()

      return field
    })

    await expect(reopened).toHaveValue("")
    // The opening rule again: the chosen row's group.
    await expect(
      body.getByRole("button", { name: "Second Source" }),
    ).toHaveAttribute("aria-pressed", "true")

    finishMotion(document.body)
  } finally {
    for (const token of tokens) {
      document.body.style.removeProperty(token)
    }

    if (frozenStyle !== null) {
      document.head.append(frozenStyle)
    }
  }
})

test("disabling an open picker closes it, and enabling it again does not reopen it", async () => {
  const { body, render, trigger } = await openSmallPicker()

  render({ isDisabled: true })

  await waitFor(() => {
    expect(body.queryByRole("dialog")).toBeNull()
  })

  render({ isDisabled: false })

  await waitFor(() => {
    expect(trigger).toBeEnabled()
  })
  await expect(trigger).toHaveAttribute(
    "aria-expanded",
    "false",
  )
  await expect(body.queryByRole("dialog")).toBeNull()
})

test("an ungrouped chosen row is in the opening view, and a pinned favorite is a Favorites tab", async () => {
  const { body, input } = await openSmallPicker(
    {
      favorites: ["default"],
      items: [
        {
          groupId: null,
          label: "Default",
          pinned: "start",
          value: "default",
        },
        ...SMALL_ITEMS,
        {
          groupId: null,
          label: "Loose End",
          value: "loose",
        },
      ],
      value: "loose",
    },
    "Model: Loose End",
  )

  await expect(
    body.getByRole("button", { name: "Favorites" }),
  ).toHaveAttribute("aria-pressed", "true")

  const selected = body.getByRole("option", {
    selected: true,
  })

  await expect(selected).toHaveTextContent("Loose End")
  await expect(input).toHaveAttribute(
    "aria-activedescendant",
    selected.id,
  )

  // The pinned favorite is listed once.
  await expect(
    body.getAllByRole("option", { name: /^Default/u }),
  ).toHaveLength(1)
})

// ---------------------------------------------------------------------
// A row's group badge is decorative, so the group is in the row's name
// and the trigger's in words. Invented: two accounts of one provider,
// each with its own "Alpha".
// ---------------------------------------------------------------------

const ALPHA_SECOND: CatalogPickerItem = {
  groupId: "second",
  label: "Alpha",
  value: "alpha-second",
}

const LOOSE: CatalogPickerItem = {
  groupId: null,
  label: "Loose End",
  value: "loose",
}

/** A `groupId` that names no group: listed on every tab, as `LOOSE` is. */
const STRAY: CatalogPickerItem = {
  groupId: "gone",
  label: "Stray",
  value: "stray",
}

const SAME_LABEL_PROPS: SmallPickerProps = {
  favorites: ["alpha", "alpha-second"],
  items: [ALPHA, BETA, GAMMA, ALPHA_SECOND, LOOSE, STRAY],
  value: "alpha-second",
}

/** Every option's computed accessible name, in order, as an agent's `getByRole` sees it. */
const expectOptionNames = (
  body: ReturnType<typeof within>,
  names: readonly string[],
) => {
  const options = body.getAllByRole("option")

  expect(options).toHaveLength(names.length)

  names.forEach((name, index) => {
    expect(options[index]).toHaveAccessibleName(name)
  })
}

test("two groups' favorites with the same label have distinct names", async () => {
  const { body, input } = await openSmallPicker(
    SAME_LABEL_PROPS,
    "Model: Alpha, Second Source",
  )

  await expect(
    body.getByRole("button", { name: "Favorites" }),
  ).toHaveAttribute("aria-pressed", "true")

  // Rows with no group come first on every tab. The two Alphas'
  // visible text is the same; their names are not.
  await expect(
    body.getAllByRole("option").map(visibleName),
  ).toEqual(["Loose End", "Stray", "Alpha", "Alpha"])

  for (const name of [
    "Alpha, Provider One",
    "Alpha, Second Source",
  ]) {
    await expect(
      body.getAllByRole("option", { name }),
    ).toHaveLength(1)
  }

  // An exact name is the whole name: "Alpha" alone matches neither.
  await expect(
    body.queryAllByRole("option", { name: "Alpha" }),
  ).toHaveLength(0)

  const chosen = body.getByRole("option", {
    selected: true,
  })

  await expect(chosen).toHaveAccessibleName(
    "Alpha, Second Source",
  )
  await expect(input).toHaveAttribute(
    "aria-activedescendant",
    chosen.id,
  )

  // A search lists both under their headings, still told apart.
  await userEvent.keyboard("alpha")

  await waitFor(() => {
    expectOptionNames(body, [
      "Alpha, Provider One",
      "Alpha, Second Source",
    ])
  })
})

test("the trigger names the chosen row's group, and so does the dialog it opens", async () => {
  const { body, chosen, render, trigger } =
    await openSmallPicker(
      SAME_LABEL_PROPS,
      "Model: Alpha, Second Source",
    )

  await expect(
    body.getByRole("dialog"),
  ).toHaveAccessibleName("Model: Alpha, Second Source")

  await userEvent.click(
    body.getByRole("option", {
      name: "Alpha, Provider One",
    }),
  )

  await waitFor(() => {
    expect(body.queryByRole("dialog")).toBeNull()
  })

  await expect(chosen).toEqual(["alpha"])

  // This harness does not feed the choice back; the app would.
  render({ value: "alpha" })

  await waitFor(() => {
    expect(trigger).toHaveAccessibleName(
      "Model: Alpha, Provider One",
    )
  })
})

test("a row with no group, or whose group is missing, has no group in its name", async () => {
  const { body, render, trigger } = await openSmallPicker(
    { ...SAME_LABEL_PROPS, value: "loose" },
    "Model: Loose End",
  )

  // Both are listed on every tab, so on Favorites too.
  for (const name of ["Loose End", "Stray"]) {
    await expect(
      body.getAllByRole("option", { name }),
    ).toHaveLength(1)
  }

  await expect(
    body.getByRole("option", { selected: true }),
  ).toHaveAccessibleName("Loose End")

  await userEvent.keyboard("{Escape}")

  await waitFor(() => {
    expect(body.queryByRole("dialog")).toBeNull()
  })

  render({ value: "stray" })

  await waitFor(() => {
    expect(trigger).toHaveAccessibleName("Model: Stray")
  })
})

test("a trailing space in a description or a label leaves no space before the group's comma", async () => {
  const { body, render, trigger } = await openSmallPicker(
    {
      items: [
        { ...ALPHA, description: "Preview " },
        { ...BETA, label: "Beta " },
      ],
      value: "alpha",
    },
    "Model: Alpha, Provider One",
  )

  await expect(
    body.getByRole("option", { selected: true }),
  ).toHaveAccessibleName("Alpha Preview, Provider One")

  await userEvent.keyboard("{Escape}")

  await waitFor(() => {
    expect(body.queryByRole("dialog")).toBeNull()
  })

  render({ value: "beta" })

  await waitFor(() => {
    expect(trigger).toHaveAccessibleName(
      "Model: Beta, Provider One",
    )
  })
})

test("a blank description adds nothing to a name", async () => {
  const { body } = await openSmallPicker(
    {
      items: [{ ...ALPHA, description: " " }],
      value: "alpha",
    },
    "Model: Alpha, Provider One",
  )

  await expect(
    body.getByRole("option", { selected: true }),
  ).toHaveAccessibleName("Alpha, Provider One")
})

test("a group with a blank label adds nothing to a name", async () => {
  const { body } = await openSmallPicker(
    {
      groups: [{ id: "provider one", label: " " }],
      items: [ALPHA],
      value: "alpha",
    },
    "Model: Alpha",
  )

  await expect(
    body.getByRole("option", { selected: true }),
  ).toHaveAccessibleName("Alpha")
})

test("a row's name is its label, its description, then its group", async () => {
  const { body } = await openPicker(
    Playground,
    "Agent: Lumen 4, Contoso",
  )

  // The Favorites tab: a pinned row has no group; the two Lumen 4
  // rows differ by description and by group.
  expectOptionNames(body, [
    "Default Whatever the app picks",
    "Lumen 4 ct-lumen-4, Contoso",
    "Swift 3 nw-swift-3, Northwind",
    "Lumen 4 Work account, Contoso (Work)",
    // The "TL" initials badge is decorative; the group says it.
    "Glide 2 ts-glide-2, Tailspin Labs",
    "Choose per task Ask every time",
  ])
})

/**
 * A parent that accepts each choice, or ignores it: the picker renders
 * its caller's `value`, so the choice a person makes counts only when
 * the parent passes it back.
 */
const ModelHarness = ({
  isAccepting,
}: {
  isAccepting: boolean
}) => {
  const [model, setModel] = useState("alpha")

  return (
    <CatalogPicker
      groups={SMALL_GROUPS}
      items={SMALL_ITEMS}
      label="Model"
      onChange={(next) => {
        if (isAccepting) {
          setModel(next)
        }
      }}
      value={model}
    />
  )
}

test.each([
  {
    expected: "Alpha",
    isAccepting: false,
    parent: "ignores",
  },
  {
    expected: "Beta",
    isAccepting: true,
    parent: "accepts",
  },
])(
  "a choice the parent $parent shows $expected on the trigger, and as the chosen and active row when the panel reopens",
  async ({ expected, isAccepting }) => {
    const host = document.createElement("div")

    document.body.append(host)

    const root = createRoot(host)

    roots.push({ host, root })

    root.render(<ModelHarness isAccepting={isAccepting} />)

    const body = within(document.body)

    await userEvent.click(
      await waitFor(() =>
        body.getByRole("button", {
          name: "Model: Alpha, Provider One",
        }),
      ),
    )

    await userEvent.click(
      await waitFor(() =>
        body.getByRole("option", {
          name: "Beta, Provider One",
        }),
      ),
    )

    await waitFor(() => {
      expect(body.queryByRole("dialog")).toBeNull()
    })

    await userEvent.click(
      body.getByRole("button", {
        name: `Model: ${expected}, Provider One`,
      }),
    )

    const input = await waitFor(() =>
      body.getByRole("combobox"),
    )

    await waitFor(() => {
      expect(input).toHaveFocus()

      expect(
        body
          .getAllByRole("option", { selected: true })
          .map((option) => visibleName(option)),
      ).toEqual([expected])

      expect(activeOptionName(input)).toBe(expected)
    })
  },
)
