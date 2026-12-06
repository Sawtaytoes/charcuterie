import { act } from "react"
import { expect, test } from "vitest"

import {
  countFieldReads,
  expectExposed,
  expectExposedUnmarked,
  expectFieldsReadOnce,
  expectHiddenChoiceWithheld,
  findEntry,
  HIDDEN_KEY_NAMES,
  readEntries,
  readEveryOutput,
  renderForAgent,
} from "../agentBridge.testHelpers.tsx"
import {
  expectAgentNamesUnique,
  expectAgentReadable,
} from "../testing/agent/index.ts"
import { SegmentedControl } from "./SegmentedControl.tsx"

const ITEMS = [
  { label: "List", value: "list" },
  {
    label: (
      <>
        Board <span aria-hidden="true">▦</span>
      </>
    ),
    value: "board",
  },
  {
    isDisabled: true,
    label: "Calendar",
    value: "calendar",
  },
]

const View = () => (
  <SegmentedControl
    items={ITEMS}
    label="View"
    selectedValue="board"
  />
)

const NAMES = ["View", "List", "Board", "Calendar"]

test.each([
  { isSelected: false, selectedValue: "list" },
  { isSelected: true, selectedValue: "private-record" },
])(
  "an option whose label is all hidden text is a hidden choice, and its value never shows (selected: $isSelected)",
  async ({ isSelected, selectedValue }) => {
    const page = await renderForAgent(
      <SegmentedControl
        items={[
          { label: "List", value: "list" },
          {
            label: (
              <span data-agent-hidden>private-record</span>
            ),
            value: "private-record",
          },
        ]}
        label="View"
        selectedValue={selectedValue}
      />,
    )

    await expectHiddenChoiceWithheld(page.bridge(), {
      isSelected,
      label: "View",
      names: ["View", "List"],
      shown: { label: "List", value: "list" },
    })

    await page.unmount()
  },
)

test("the group is one singlePicker, named by its label, with each option's shown text as a choice", async () => {
  const page = await renderForAgent(<View />)

  const bridge = page.bridge()

  expectAgentReadable(bridge, {
    actions: ["setValue"],
    kind: "singlePicker",
    label: "View",
  })

  expect(findEntry(bridge, "View")).toMatchObject({
    choices: [
      { label: "List", value: "list" },
      { label: "Board", value: "board" },
      {
        isDisabled: true,
        label: "Calendar",
        value: "calendar",
      },
    ],
    component: "SegmentedControl",
    value: "board",
  })

  expect(
    page.canvas.getByRole("radiogroup", {
      name: (name: string) => name.includes("View"),
    }),
  ).toBeDefined()

  await act(async () => {
    page.canvas.getByRole("radio", { name: "List" }).click()
  })

  expect(findEntry(bridge, "View")).toMatchObject({
    value: "list",
  })

  await expectAgentNamesUnique(bridge)

  await page.unmount()
})

const EXPOSED = /View|List|Board|Calendar/

test("hidden: the group is left out", async () => {
  await expectExposedUnmarked(
    <View />,
    "View",
    NAMES,
    EXPOSED,
  )

  const page = await renderForAgent(<View />, "hidden")

  const bridge = page.bridge()

  expect(readEntries(bridge)).toEqual([])

  expect(await readEveryOutput(bridge, NAMES)).not.toMatch(
    /View|List|Board|Calendar/,
  )

  await page.unmount()
})

test("secret: the value and the choices are redacted", async () => {
  await expectExposedUnmarked(
    <View />,
    "View",
    NAMES,
    /"choices".*List/,
  )

  const page = await renderForAgent(<View />, "secret")

  const bridge = page.bridge()

  expect(readEntries(bridge)).toMatchObject([
    { isSecret: true, label: "View", value: "[redacted]" },
  ])

  expect(await readEveryOutput(bridge, NAMES)).not.toMatch(
    /List|Board|Calendar|"choices"/,
  )

  await page.unmount()
})

test("read-denied: the group is left out", async () => {
  const page = await renderForAgent(<View />)

  await expectExposed(page.bridge(), "View", NAMES, EXPOSED)

  const bridge = page.bridge({
    canRead: ({ component }) =>
      component !== "SegmentedControl",
  })

  expect(readEntries(bridge)).toEqual([])

  expect(await readEveryOutput(bridge, NAMES)).not.toMatch(
    /View|List|Board|Calendar/,
  )

  await page.unmount()
})

test("one read reads each item's fields once", async () => {
  const counted = countFieldReads(ITEMS)

  const page = await renderForAgent(
    <SegmentedControl
      items={counted.items}
      label="View"
      selectedValue="board"
    />,
  )

  expectFieldsReadOnce(page, counted, ITEMS, [
    "isDisabled",
    "value",
  ])

  await page.unmount()
})

test("a selected hidden option removed without a remount does not publish its value", async () => {
  const items = [
    // Disabled, so the group cannot move its selection here.
    { isDisabled: true, label: "Open", value: "open" },
    {
      label: <span data-agent-hidden>private-record</span>,
      value: "private-record",
    },
  ]

  const page = await renderForAgent(
    <SegmentedControl
      items={items}
      label="Folders"
      selectedValue="private-record"
    />,
  )

  await page.rerender(
    <SegmentedControl
      items={items.slice(0, 1)}
      label="Folders"
      selectedValue="private-record"
    />,
  )

  const bridge = page.bridge()

  // Nothing, or a member still rendered.
  expect([null, "open"]).toContain(
    findEntry(bridge, "Folders").value ?? null,
  )

  expect(
    await readEveryOutput(bridge, [
      "Folders",
      "Open",
      ...HIDDEN_KEY_NAMES,
    ]),
  ).not.toMatch(/private|record/i)

  await page.unmount()
})
