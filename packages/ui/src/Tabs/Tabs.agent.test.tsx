import { act } from "react"
import { expect, test } from "vitest"

import {
  findEntry,
  readEntries,
  readEveryOutput,
  renderForAgent,
} from "../agentBridge.testHelpers.tsx"
import { RadioGroup } from "../RadioGroup/RadioGroup.tsx"
import {
  expectAgentNamesUnique,
  expectAgentReadable,
} from "../testing/index.ts"
import { Tabs } from "./Tabs.tsx"

/**
 * A bar whose second tab's label holds hidden text, and whose first
 * panel holds a control of its own.
 */
const BayTabs = () => (
  <Tabs
    label="Bay 3"
    tabs={[
      {
        content: (
          <RadioGroup
            items={[
              { label: "Fast", value: "fast" },
              { label: "Careful", value: "careful" },
            ]}
            label="Rip speed"
          />
        ),
        key: "settings",
        label: "Settings",
      },
      {
        content: <p>Log lines</p>,
        key: "log",
        label: (
          <>
            Log <span data-agent-hidden>Jo Smith</span>
          </>
        ),
      },
      {
        content: null,
        isDisabled: true,
        key: "history",
        label: "History",
      },
    ]}
  />
)

test("the bar is one singlePicker, named by its label, with each tab's shown text as a choice", async () => {
  const page = await renderForAgent(<BayTabs />)

  const bridge = page.bridge()

  expectAgentReadable(bridge, {
    actions: ["setValue"],
    kind: "singlePicker",
    label: "Bay 3",
  })

  expect(findEntry(bridge, "Bay 3")).toMatchObject({
    choices: [
      { label: "Settings", value: "settings" },
      { label: "Log", value: "log" },
      {
        isDisabled: true,
        label: "History",
        value: "history",
      },
    ],
    component: "Tabs",
    value: "settings",
  })

  // The bridge's labels are the names a person's tools see.
  await expect(
    page.canvas.findByRole("tablist", { name: "Bay 3" }),
  ).resolves.toBeDefined()

  for (const choice of findEntry(bridge, "Bay 3").choices ??
    []) {
    expect(
      page.canvas.getByRole("tab", {
        name: (name: string) => name.includes(choice.label),
      }),
    ).toBeDefined()
  }

  await expectAgentNamesUnique(bridge)

  await page.unmount()
})

test("each panel is a place named by its tab, and says whether it is shown", async () => {
  const page = await renderForAgent(<BayTabs />)

  const bridge = page.bridge()

  expect(
    await bridge.query({ within: "Rip speed" }),
  ).toMatchObject([
    { label: "Rip speed", place: "Settings" },
  ])

  expect(findEntry(bridge, "Rip speed")).not.toHaveProperty(
    "isShown",
  )

  await act(async () => {
    page.canvas.getByRole("tab", { name: /Log/ }).click()
  })

  expect(findEntry(bridge, "Bay 3")).toMatchObject({
    value: "log",
  })

  expect(findEntry(bridge, "Rip speed")).toMatchObject({
    isShown: false,
    place: "Settings",
  })

  await page.unmount()
})

const NAMES = [
  "Bay 3",
  "Settings",
  "Log",
  "History",
  "Rip speed",
  "Fast",
]

test("hidden text in a tab's label never reaches an output", async () => {
  const page = await renderForAgent(<BayTabs />)

  expect(
    await readEveryOutput(page.bridge(), [
      ...NAMES,
      "Jo Smith",
    ]),
  ).not.toMatch(/Jo Smith/)

  await page.unmount()
})

test("hidden: the bar and everything in its panels are left out", async () => {
  const page = await renderForAgent(<BayTabs />, "hidden")

  const bridge = page.bridge()

  expect(readEntries(bridge)).toEqual([])

  expect(await readEveryOutput(bridge, NAMES)).not.toMatch(
    /Bay 3|Settings|"Log|History|Rip speed/,
  )

  await page.unmount()
})

test("secret: the value and the choices are redacted, and no panel tells which tab is shown", async () => {
  const page = await renderForAgent(<BayTabs />, "secret")

  const bridge = page.bridge()

  expect(findEntry(bridge, "Bay 3")).toMatchObject({
    isSecret: true,
    value: "[redacted]",
  })

  expect(findEntry(bridge, "Bay 3")).not.toHaveProperty(
    "choices",
  )

  expect(
    await bridge.query({ within: "Rip speed" }),
  ).toMatchObject([{ isPlaceWithheld: true }])

  // Switching tabs changes nothing an agent can see about the panels.
  const before = await readEveryOutput(bridge, [
    "Rip speed",
  ])

  await act(async () => {
    page.canvas.getByRole("tab", { name: /Log/ }).click()
  })

  const after = await readEveryOutput(bridge, ["Rip speed"])

  expect(after).toBe(before)

  expect(await readEveryOutput(bridge, NAMES)).not.toMatch(
    /Settings|"Log|History|"isShown"|"place"/,
  )

  await page.unmount()
})

test("read-denied: the bar and what its panels hold are left out", async () => {
  const page = await renderForAgent(<BayTabs />)

  const bridge = page.bridge({
    canRead: ({ component }) => component !== "Tabs",
  })

  expect(readEntries(bridge)).toEqual([])

  expect(await readEveryOutput(bridge, NAMES)).not.toMatch(
    /Bay 3|Settings|"Log|History|Rip speed/,
  )

  await page.unmount()
})
