/**
 * What an agent sees of `CatalogPicker` under a provider: one
 * `singlePicker` entry, owned by its caller and anchored on the
 * trigger, named by its `label`. Its value is the caller's `value`.
 * Its choices are the rows the open panel renders, each named by its
 * own element; a chosen item the panel does not render, and the chosen
 * item while the panel is closed, is named by the text the trigger
 * shows. The trigger's own name says the chosen value, so it never
 * names the entry. Its behavior for a person is covered by
 * `CatalogPicker.test.tsx`; this file covers only the bridge.
 */

import { act, useState } from "react"
import { userEvent, waitFor, within } from "storybook/test"
import { expect, test } from "vitest"

import {
  findEntry,
  readEntries,
  readEveryOutput,
  renderForAgent,
} from "../agentBridge.testHelpers.tsx"
import { Button } from "../Button/Button.tsx"
import { readChromiumText } from "../chromiumName.testHelpers.ts"
import {
  expectAgentNamesUnique,
  expectAgentReadable,
} from "../testing/agent/index.ts"
import type {
  CatalogPickerGroup,
  CatalogPickerItem,
} from "./CatalogPicker.tsx"
import { CatalogPicker } from "./CatalogPicker.tsx"

// Invented. The chosen item's text is what a secret output must never
// spell.
const GROUPS: readonly CatalogPickerGroup[] = [
  { id: "one", label: "Provider One" },
  { id: "two", label: "Second Source" },
]

const ITEMS: readonly CatalogPickerItem[] = [
  {
    description: "Quill 4410",
    groupId: "one",
    label: "Harbor Atlas",
    value: "atlas",
  },
  { groupId: "one", label: "Beta", value: "beta" },
  { groupId: "two", label: "Gamma", value: "gamma" },
]

/** While closed: the trigger's text, the item's label. */
const CHOSEN = { label: "Harbor Atlas", value: "atlas" }

/** Open on the first tab: each row's own name. */
const FIRST_TAB = [
  {
    label: "Harbor Atlas Quill 4410, Provider One",
    value: "atlas",
  },
  { label: "Beta, Provider One", value: "beta" },
]

/** A parent that accepts each choice, or ignores it. */
const Model = ({
  isAccepting = true,
  isDisabled = false,
}: {
  isAccepting?: boolean
  isDisabled?: boolean
}) => {
  const [value, setValue] = useState("atlas")

  return (
    <CatalogPicker
      groups={GROUPS}
      isDisabled={isDisabled}
      items={ITEMS}
      label="Model"
      onChange={(next) => {
        if (isAccepting) {
          setValue(next)
        }
      }}
      value={value}
    />
  )
}

const PAGE = (
  <>
    <Model />
    <Button>Save</Button>
  </>
)

const body = within(document.body)

const findTrigger = (canvas: ReturnType<typeof within>) =>
  canvas.getByRole("button", { name: /^Model:/ })

/** Opens the panel by a person's click, and returns it. */
const openPanel = async (trigger: HTMLElement) => {
  await act(async () => {
    await userEvent.click(trigger)
  })

  const dialog = await body.findByRole("dialog")

  await waitFor(() => {
    expect(body.getByRole("combobox")).toHaveFocus()
  })

  return dialog
}

const closePanel = async () => {
  await act(async () => {
    await userEvent.keyboard("{Escape}")
  })

  await waitFor(() => {
    expect(body.queryByRole("dialog")).toBeNull()
  })
}

const LABELS = [
  "Model",
  "Harbor Atlas",
  "Beta",
  "Gamma",
  "Save",
]

test("a closed picker is one singlePicker entry, named by its label, with the caller's value and the chosen choice the trigger shows", async () => {
  const page = await renderForAgent(PAGE)

  const bridge = page.bridge()

  expectAgentReadable(bridge, {
    actions: ["setValue"],
    kind: "singlePicker",
    label: "Model",
  })

  expect(findEntry(bridge, "Model")).toEqual({
    actions: ["setValue"],
    choices: [CHOSEN],
    component: "CatalogPicker",
    kind: "singlePicker",
    label: "Model",
    ref: expect.any(String),
    value: "atlas",
  })

  expect(
    readEntries(bridge).map(({ component, label }) => [
      component,
      label,
    ]),
  ).toEqual([
    ["CatalogPicker", "Model"],
    ["Button", "Save"],
  ])

  await expectAgentNamesUnique(bridge)

  // Chromium names the trigger "<label>: <chosen>, <group>": the
  // entry's name is the stable start of it.
  expect(
    (await readChromiumText(findTrigger(page.canvas))).name,
  ).toBe("Model: Harbor Atlas, Provider One")

  await page.unmount()
})

test("an open picker's choices are the rows its panel renders, each named as Chromium names it; the chosen item off the shown tab is named by the trigger's text; closed again, only the chosen one", async () => {
  const page = await renderForAgent(PAGE)

  const bridge = page.bridge()

  const dialog = await openPanel(findTrigger(page.canvas))

  // The panel's own controls, its search field and its rail, are parts
  // of the picker, not entries of their own.
  expect(
    readEntries(bridge).map(({ label }) => label),
  ).toEqual(["Model", "Save"])

  expect(findEntry(bridge, "Model")).toMatchObject({
    choices: FIRST_TAB,
    value: "atlas",
  })

  const listbox = within(dialog).getByRole("listbox")

  expect(
    await Promise.all(
      within(listbox)
        .getAllByRole("option")
        .map(
          async (option) =>
            (await readChromiumText(option)).name,
        ),
    ),
  ).toEqual(FIRST_TAB.map(({ label }) => label))

  await expectAgentNamesUnique(bridge)

  await act(async () => {
    await userEvent.click(
      within(dialog).getByRole("button", {
        name: "Second Source",
      }),
    )
  })

  await waitFor(() => {
    expect(
      within(listbox).getAllByRole("option").length,
    ).toBe(1)
  })

  // The chosen item is not rendered on this tab: the trigger's text
  // names it, after the rows the panel shows.
  expect(findEntry(bridge, "Model")).toMatchObject({
    choices: [
      { label: "Gamma, Second Source", value: "gamma" },
      CHOSEN,
    ],
    value: "atlas",
  })

  await closePanel()

  expect(findEntry(bridge, "Model")).toMatchObject({
    choices: [CHOSEN],
    value: "atlas",
  })

  await page.unmount()
})

test.each([
  {
    expected: "atlas",
    isAccepting: false,
    parent: "ignores",
  },
  {
    expected: "beta",
    isAccepting: true,
    parent: "accepts",
  },
])(
  "the value is the one the caller accepted: a parent that $parent a choice reads $expected",
  async ({ expected, isAccepting }) => {
    const page = await renderForAgent(
      <Model isAccepting={isAccepting} />,
    )

    const bridge = page.bridge()

    await openPanel(findTrigger(page.canvas))

    await act(async () => {
      await userEvent.click(
        body.getByRole("option", {
          name: "Beta, Provider One",
        }),
      )
    })

    await waitFor(() => {
      expect(body.queryByRole("dialog")).toBeNull()
    })

    const entry = findEntry(bridge, "Model")

    expect(entry.value).toBe(expected)

    expect(entry.choices).toEqual([
      {
        label:
          expected === "atlas" ? "Harbor Atlas" : "Beta",
        value: expected,
      },
    ])

    await page.unmount()
  },
)

test.each([{ state: "closed" }, { state: "open" }])(
  "a static $state page reads the same three times, one pass each",
  async ({ state }) => {
    const page = await renderForAgent(PAGE)

    if (state === "open") {
      await openPanel(findTrigger(page.canvas))
    }

    let policyCalls = 0

    const bridge = page.bridge({
      canRead: () => {
        policyCalls += 1

        return true
      },
    })

    const reads = [
      bridge.snapshot(),
      bridge.snapshot(),
      bridge.snapshot(),
    ]

    // One policy call for each entry, the picker and the button, on
    // each read: no read was thrown away and read again.
    expect(policyCalls).toBe(3 * 2)

    expect(JSON.stringify(reads[1])).toBe(
      JSON.stringify(reads[0]),
    )

    expect(JSON.stringify(reads[2])).toBe(
      JSON.stringify(reads[0]),
    )

    await page.unmount()
  },
)

test("inside a secret region, open or closed, the picker's value is redacted, its choices are left out, and no output spells its text", async () => {
  const page = await renderForAgent(PAGE, "secret")

  const bridge = page.bridge()

  const expectSecret = async () => {
    expect(findEntry(bridge, "Model")).toEqual({
      actions: ["setValue"],
      component: "CatalogPicker",
      isSecret: true,
      kind: "singlePicker",
      label: "Model",
      ref: expect.any(String),
      value: "[redacted]",
    })

    const outputs = await readEveryOutput(bridge, LABELS)

    expect(outputs).not.toMatch(/Harbor|Atlas|atlas|4410/)

    expect(outputs).not.toMatch(/Beta|Gamma/)
  }

  await expectSecret()

  await openPanel(findTrigger(page.canvas))

  await expectSecret()

  await page.unmount()
})

test("the portaled panel anchors its own part: under a hidden mark the trigger is not under, it gives no rows; under a secret mark, it makes the whole entry secret", async () => {
  const page = await renderForAgent(PAGE)

  const bridge = page.bridge()

  const dialog = await openPanel(findTrigger(page.canvas))

  // The panel's portal root, which the trigger does not render under.
  const portal = dialog.parentElement as HTMLElement

  expect(portal.contains(findTrigger(page.canvas))).toBe(
    false,
  )

  portal.setAttribute("data-agent-hidden", "")

  expect(findEntry(bridge, "Model")).toMatchObject({
    choices: [CHOSEN],
    value: "atlas",
  })

  expect(await readEveryOutput(bridge, LABELS)).not.toMatch(
    /Beta|Gamma|4410/,
  )

  portal.removeAttribute("data-agent-hidden")

  expect(findEntry(bridge, "Model")).toMatchObject({
    choices: FIRST_TAB,
  })

  // Last: the engine keeps a secret's text for the entry after its
  // mark is gone, so nothing after this could read it plainly again.
  portal.setAttribute("data-agent-secret", "")

  expect(findEntry(bridge, "Model")).toMatchObject({
    isSecret: true,
    value: "[redacted]",
  })

  expect("choices" in findEntry(bridge, "Model")).toBe(
    false,
  )

  expect(await readEveryOutput(bridge, LABELS)).not.toMatch(
    /Beta|Gamma|4410|Harbor/,
  )

  await page.unmount()
})

test("a disabled picker is disabled, and offers no action", async () => {
  const page = await renderForAgent(<Model isDisabled />)

  expect(findEntry(page.bridge(), "Model")).toMatchObject({
    actions: [],
    choices: [CHOSEN],
    isDisabled: true,
    value: "atlas",
  })

  await page.unmount()
})

test("hidden: the picker is left out, open or closed", async () => {
  const page = await renderForAgent(
    <>
      <div data-agent-hidden="">
        <Model />
      </div>
      <Button>Save</Button>
    </>,
  )

  const bridge = page.bridge()

  expect(
    readEntries(bridge).map(({ label }) => label),
  ).toEqual(["Save"])

  await openPanel(findTrigger(page.canvas))

  expect(
    readEntries(bridge).map(({ label }) => label),
  ).toEqual(["Save"])

  expect(await readEveryOutput(bridge, LABELS)).not.toMatch(
    /Model|Harbor|Beta|Gamma/,
  )

  await page.unmount()
})
