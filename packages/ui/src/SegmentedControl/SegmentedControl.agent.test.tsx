import { act } from "react"
import { expect, test } from "vitest"

import {
  findEntry,
  readEntries,
  readEveryOutput,
  renderForAgent,
} from "../agentBridge.testHelpers.tsx"
import {
  expectAgentNamesUnique,
  expectAgentReadable,
} from "../testing/index.ts"
import { SegmentedControl } from "./SegmentedControl.tsx"

const View = () => (
  <SegmentedControl
    items={[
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
    ]}
    label="View"
    selectedValue="board"
  />
)

const NAMES = ["View", "List", "Board", "Calendar"]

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

test("hidden: the group is left out", async () => {
  const page = await renderForAgent(<View />, "hidden")

  const bridge = page.bridge()

  expect(readEntries(bridge)).toEqual([])

  expect(await readEveryOutput(bridge, NAMES)).not.toMatch(
    /View|List|Board|Calendar/,
  )

  await page.unmount()
})

test("secret: the value and the choices are redacted", async () => {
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
