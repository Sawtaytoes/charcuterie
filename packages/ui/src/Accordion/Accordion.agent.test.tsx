import { act } from "react"
import { expect, test } from "vitest"

import {
  countFieldReads,
  expectExposed,
  expectExposedUnmarked,
  expectFieldsReadOnce,
  findEntry,
  readEntries,
  readEveryOutput,
  renderForAgent,
} from "../agentBridge.testHelpers.tsx"
import { RadioGroup } from "../RadioGroup/RadioGroup.tsx"
import { Switch } from "../Switch/Switch.tsx"
import {
  expectAgentNamesUnique,
  expectAgentReadable,
} from "../testing/agent/index.ts"
import { Accordion } from "./Accordion.tsx"
import { AccordionSection } from "./AccordionSection.tsx"

const ITEMS = [
  {
    content: (
      <RadioGroup
        items={[
          { label: "Daily", value: "daily" },
          { label: "Weekly", value: "weekly" },
        ]}
        label="Digest"
      />
    ),
    key: "email",
    label: "Email",
  },
  {
    content: <p>Push settings</p>,
    key: "push",
    label: (
      <>
        Push <span hidden>to Jo's phone</span>
      </>
    ),
  },
  {
    content: null,
    isDisabled: true,
    key: "sms",
    label: "SMS",
  },
]

const Sections = ({
  isMultiple = false,
}: {
  isMultiple?: boolean
}) => (
  <Accordion
    expandedKeys={["push"]}
    isMultiple={isMultiple}
    items={ITEMS}
    label="Notifications"
  />
)

const NAMES = [
  "Notifications",
  "Email",
  "Push",
  "SMS",
  "Digest",
]

test("a single accordion is one visibilityGroup whose value is the open section's shown name", async () => {
  const page = await renderForAgent(<Sections />)

  const bridge = page.bridge()

  expectAgentReadable(bridge, {
    actions: ["open", "close", "toggle"],
    kind: "visibilityGroup",
    label: "Notifications",
  })

  expect(findEntry(bridge, "Notifications")).toMatchObject({
    choices: [
      { label: "Email", value: "Email" },
      { label: "Push", value: "Push" },
      { isDisabled: true, label: "SMS", value: "SMS" },
    ],
    component: "Accordion",
    value: "Push",
  })

  expect(
    page.canvas.getByRole("group", {
      name: "Notifications",
    }),
  ).toBeDefined()

  // A field in a closed section is in its place, not shown.
  expect(findEntry(bridge, "Digest")).toMatchObject({
    isShown: false,
    place: "Email",
  })

  await act(async () => {
    page.canvas
      .getByRole("button", { name: "Email" })
      .click()
  })

  expect(findEntry(bridge, "Notifications")).toMatchObject({
    value: "Email",
  })

  expect(findEntry(bridge, "Digest")).not.toHaveProperty(
    "isShown",
  )

  expect(
    await readEveryOutput(bridge, [...NAMES, "Jo"]),
  ).not.toMatch(/Jo's phone/)

  await expectAgentNamesUnique(bridge)

  await page.unmount()
})

test("a multiple accordion is a multiplePicker whose value is the open sections' names, in order", async () => {
  const page = await renderForAgent(<Sections isMultiple />)

  const bridge = page.bridge()

  expectAgentReadable(bridge, {
    actions: ["open", "close", "toggle", "setValue"],
    kind: "multiplePicker",
    label: "Notifications",
  })

  await act(async () => {
    page.canvas
      .getByRole("button", { name: "Email" })
      .click()
  })

  expect(findEntry(bridge, "Notifications")).toMatchObject({
    value: ["Email", "Push"],
  })

  await page.unmount()
})

test("an accordion with no label is unnamed, and the names check says so", async () => {
  const page = await renderForAgent(
    <Accordion items={ITEMS} />,
  )

  const bridge = page.bridge()

  expect(
    readEntries(bridge).find(
      (entry) => entry.component === "Accordion",
    ),
  ).toMatchObject({ label: "" })

  expect(
    page.canvas.queryByRole("group", { name: "" }),
  ).toBe(null)

  await expect(
    expectAgentNamesUnique(bridge),
  ).rejects.toThrow(/has no name/)

  await page.unmount()
})

test("a section whose header shows no text is a choice an agent cannot see", async () => {
  const page = await renderForAgent(
    <Accordion
      expandedKeys={["private"]}
      items={[
        { content: null, key: "public", label: "Public" },
        {
          content: <Switch label="Share" />,
          key: "private",
          label: (
            <span data-agent-hidden>Jo's records</span>
          ),
        },
      ]}
      label="Folders"
    />,
  )

  const bridge = page.bridge()

  expect(findEntry(bridge, "Folders")).toMatchObject({
    choices: [{ label: "Public", value: "Public" }],
    isValueWithheld: true,
  })

  expect(
    await readEveryOutput(bridge, ["Folders", "Share"]),
  ).not.toMatch(/Jo's records/)

  await page.unmount()
})

const EXPOSED = /Notifications|Email|Push|SMS|Digest/

test("open sections keep mount order when the items are reordered without a remount", async () => {
  const items = [
    { content: null, key: "alpha", label: "Alpha" },
    { content: null, key: "beta", label: "Beta" },
  ]

  const page = await renderForAgent(
    <Accordion
      expandedKeys={["alpha", "beta"]}
      isMultiple
      items={items}
      label="Stages"
    />,
  )

  const bridge = page.bridge()

  expect(findEntry(bridge, "Stages")).toMatchObject({
    value: ["Alpha", "Beta"],
  })

  // Same keys, so React moves the sections rather than remounting them.
  await page.rerender(
    <Accordion
      expandedKeys={["alpha", "beta"]}
      isMultiple
      items={[...items].reverse()}
      label="Stages"
    />,
  )

  expect(
    page.canvas
      .getAllByRole("button")
      .map((button: HTMLElement) => button.textContent),
  ).toEqual(["Beta", "Alpha"])

  expect(findEntry(bridge, "Stages")).toMatchObject({
    value: ["Alpha", "Beta"],
  })

  await page.unmount()
})

test("a section whose header has no text at all stays, unnamed, and the names check says so", async () => {
  const page = await renderForAgent(
    <Accordion
      items={[
        { content: null, key: "public", label: "Public" },
        {
          content: null,
          key: "blank",
          label: <svg aria-hidden="true" />,
        },
      ]}
      label="Folders"
    />,
  )

  const bridge = page.bridge()

  expect(findEntry(bridge, "Folders")).toMatchObject({
    choices: [
      { label: "Public", value: "Public" },
      { label: "", value: "" },
    ],
  })

  await expect(
    expectAgentNamesUnique(bridge),
  ).rejects.toThrow(/"Folders" has a choice with no name/)

  await page.unmount()
})

test("hidden: the accordion and its sections' contents are left out", async () => {
  await expectExposedUnmarked(
    <Sections />,
    "Notifications",
    NAMES,
    EXPOSED,
  )

  const page = await renderForAgent(<Sections />, "hidden")

  const bridge = page.bridge()

  expect(readEntries(bridge)).toEqual([])

  expect(await readEveryOutput(bridge, NAMES)).not.toMatch(
    /Notifications|Email|Push|SMS|Digest/,
  )

  await page.unmount()
})

test("secret: the value and the sections are redacted, and no section tells whether it is open", async () => {
  // Unmarked, the sections have places, and one is not shown.
  await expectExposedUnmarked(
    <Sections />,
    "Notifications",
    NAMES,
    /"place":"Email"/,
  )

  const page = await renderForAgent(<Sections />, "secret")

  const bridge = page.bridge()

  expect(findEntry(bridge, "Notifications")).toMatchObject({
    isSecret: true,
    value: "[redacted]",
  })

  const before = await readEveryOutput(bridge, ["Digest"])

  await act(async () => {
    page.canvas
      .getByRole("button", { name: "Email" })
      .click()
  })

  expect(await readEveryOutput(bridge, ["Digest"])).toBe(
    before,
  )

  expect(await readEveryOutput(bridge, NAMES)).not.toMatch(
    /Email|Push|SMS|"isShown"|"place"/,
  )

  await page.unmount()
})

test("read-denied: the accordion and what its sections hold are left out", async () => {
  const page = await renderForAgent(<Sections />)

  await expectExposed(
    page.bridge(),
    "Notifications",
    NAMES,
    EXPOSED,
  )

  const bridge = page.bridge({
    canRead: ({ component }) => component !== "Accordion",
  })

  expect(readEntries(bridge)).toEqual([])

  expect(await readEveryOutput(bridge, NAMES)).not.toMatch(
    /Notifications|Email|Push|SMS|Digest/,
  )

  await page.unmount()
})

test.each([false, true])(
  "one read reads each item's fields once, shared by every callback (multiple: %s)",
  async (isMultiple) => {
    const counted = countFieldReads(ITEMS)

    const page = await renderForAgent(
      <Accordion
        expandedKeys={["push"]}
        isMultiple={isMultiple}
        items={counted.items}
        label="Notifications"
      />,
    )

    expectFieldsReadOnce(page, counted, ITEMS, [
      "isDisabled",
      "key",
    ])

    await page.unmount()
  },
)

// `AccordionSection` ships on the `./src/*` subpath. Rendered with the
// props 4.31.1 took, and no agent ones, it is no place, as it was: the
// control inside registers on its own.
test("a section rendered without the agent props is no place, as before", async () => {
  const page = await renderForAgent(
    <AccordionSection
      headingLevel={3}
      id="email"
      isExpanded
      item={
        ITEMS[0] ?? { content: null, key: "", label: "" }
      }
      onToggle={() => undefined}
      panelId="email-panel"
      register={() => () => undefined}
    />,
  )

  const bridge = page.bridge()

  expect(readEntries(bridge)).toMatchObject([
    { label: "Digest" },
  ])

  expect(findEntry(bridge, "Digest")).not.toHaveProperty(
    "place",
  )

  await page.unmount()
})
