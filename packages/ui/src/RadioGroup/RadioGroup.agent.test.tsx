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
import { RadioGroup } from "./RadioGroup.tsx"

const ITEMS = [
  { hint: "One seat", label: "Solo", value: "solo" },
  {
    hint: (
      <>
        Billed to <span data-agent-hidden>card 4242</span>
      </>
    ),
    label: "Team",
    value: "team",
  },
]

const Plan = ({
  isReadOnly = false,
}: {
  isReadOnly?: boolean
}) => (
  <RadioGroup
    isReadOnly={isReadOnly}
    itemShape="tile"
    items={ITEMS}
    label="Plan"
    selectedValue="team"
  />
)

const NAMES = ["Plan", "Solo", "Team"]

test.each([
  { isSelected: false, selectedValue: "solo" },
  { isSelected: true, selectedValue: "private-record" },
])(
  "an option whose label is all hidden text is a hidden choice, and its value never shows (selected: $isSelected)",
  async ({ isSelected, selectedValue }) => {
    const page = await renderForAgent(
      <RadioGroup
        items={[
          { label: "Solo", value: "solo" },
          {
            label: (
              <span data-agent-hidden>private-record</span>
            ),
            value: "private-record",
          },
        ]}
        label="Plan"
        selectedValue={selectedValue}
      />,
    )

    await expectHiddenChoiceWithheld(page.bridge(), {
      isSelected,
      label: "Plan",
      names: ["Plan", "Solo"],
      shown: { label: "Solo", value: "solo" },
    })

    await page.unmount()
  },
)

test("the group is one singlePicker, and each choice is its option's whole shown name, hint included", async () => {
  const page = await renderForAgent(<Plan />)

  const bridge = page.bridge()

  expectAgentReadable(bridge, {
    actions: ["setValue"],
    kind: "singlePicker",
    label: "Plan",
  })

  expect(findEntry(bridge, "Plan")).toMatchObject({
    choices: [
      { label: "Solo One seat", value: "solo" },
      { label: "Team Billed to", value: "team" },
    ],
    component: "RadioGroup",
    value: "team",
  })

  for (const choice of findEntry(bridge, "Plan").choices ??
    []) {
    expect(
      page.canvas.getByRole("radio", {
        name: (name: string) => name.includes(choice.label),
      }),
    ).toBeDefined()
  }

  await act(async () => {
    page.canvas.getByRole("radio", { name: /Solo/ }).click()
  })

  expect(findEntry(bridge, "Plan")).toMatchObject({
    value: "solo",
  })

  expect(
    await readEveryOutput(bridge, [...NAMES, "card 4242"]),
  ).not.toMatch(/4242/)

  await expectAgentNamesUnique(bridge)

  await page.unmount()
})

test("a read-only group offers no verbs", async () => {
  const page = await renderForAgent(<Plan isReadOnly />)

  expectAgentReadable(page.bridge(), {
    actions: [],
    kind: "singlePicker",
    label: "Plan",
  })

  await page.unmount()
})

const EXPOSED = /Plan|Solo|Team/

test("hidden: the group is left out", async () => {
  await expectExposedUnmarked(
    <Plan />,
    "Plan",
    NAMES,
    EXPOSED,
  )

  const page = await renderForAgent(<Plan />, "hidden")

  const bridge = page.bridge()

  expect(readEntries(bridge)).toEqual([])

  expect(await readEveryOutput(bridge, NAMES)).not.toMatch(
    /Plan|Solo|Team/,
  )

  await page.unmount()
})

test("secret: the value and the choices are redacted", async () => {
  await expectExposedUnmarked(
    <Plan />,
    "Plan",
    NAMES,
    /"choices".*Solo/,
  )

  const page = await renderForAgent(<Plan />, "secret")

  const bridge = page.bridge()

  expect(readEntries(bridge)).toMatchObject([
    { isSecret: true, label: "Plan", value: "[redacted]" },
  ])

  expect(await readEveryOutput(bridge, NAMES)).not.toMatch(
    /Solo|Team|"choices"/,
  )

  await page.unmount()
})

test("read-denied: the group is left out", async () => {
  const page = await renderForAgent(<Plan />)

  await expectExposed(page.bridge(), "Plan", NAMES, EXPOSED)

  const bridge = page.bridge({
    canRead: ({ label }) => label !== "Plan",
  })

  expect(readEntries(bridge)).toEqual([])

  expect(await readEveryOutput(bridge, NAMES)).not.toMatch(
    /Plan|Solo|Team/,
  )

  await page.unmount()
})

test("one read reads each item's fields once", async () => {
  const counted = countFieldReads(ITEMS)

  const page = await renderForAgent(
    <RadioGroup
      items={counted.items}
      label="Plan"
      selectedValue="team"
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
    <RadioGroup
      items={items}
      label="Folders"
      selectedValue="private-record"
    />,
  )

  await page.rerender(
    <RadioGroup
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
