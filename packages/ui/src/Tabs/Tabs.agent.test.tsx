import { REDACTED } from "@charcuterie/logic/agent"
import { AgentCompositeScope } from "@charcuterie/logic/agent/react"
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
import { RadioGroup } from "../RadioGroup/RadioGroup.tsx"
import {
  expectAgentNamesUnique,
  expectAgentReadable,
} from "../testing/agent/index.ts"
import { Tabs } from "./Tabs.tsx"

/**
 * A bar whose second tab's label holds hidden text, and whose first
 * panel holds a control of its own.
 */
const BAY_TABS = [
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
]

const BayTabs = () => <Tabs label="Bay 3" tabs={BAY_TABS} />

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

test.each([
  { activeKey: "open", isSelected: false },
  { activeKey: "private-record", isSelected: true },
])(
  "a tab whose label is all hidden text is a hidden choice, and its key never shows (selected: $isSelected)",
  async ({ activeKey, isSelected }) => {
    const page = await renderForAgent(
      <Tabs
        activeKey={activeKey}
        label="Folders"
        tabs={[
          {
            content: <p>Open items</p>,
            key: "open",
            label: "Open",
          },
          {
            content: <p>Record body</p>,
            key: "private-record",
            label: (
              <span data-agent-hidden>private-record</span>
            ),
          },
        ]}
      />,
    )

    await expectHiddenChoiceWithheld(page.bridge(), {
      isSelected,
      label: "Folders",
      names: ["Folders", "Open"],
      shown: { label: "Open", value: "open" },
    })

    await page.unmount()
  },
)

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

const EXPOSED = /Bay 3|Settings|"Log|History|Rip speed/

test("hidden: the bar and everything in its panels are left out", async () => {
  await expectExposedUnmarked(
    <BayTabs />,
    "Bay 3",
    NAMES,
    EXPOSED,
  )

  const page = await renderForAgent(<BayTabs />, "hidden")

  const bridge = page.bridge()

  expect(readEntries(bridge)).toEqual([])

  expect(await readEveryOutput(bridge, NAMES)).not.toMatch(
    /Bay 3|Settings|"Log|History|Rip speed/,
  )

  await page.unmount()
})

test("secret: the value and the choices are redacted, and no panel tells which tab is shown", async () => {
  // Unmarked, the panels have places, and one is not shown.
  await expectExposedUnmarked(
    <BayTabs />,
    "Bay 3",
    NAMES,
    /"place":"Settings"/,
  )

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

  await expectExposed(
    page.bridge(),
    "Bay 3",
    NAMES,
    EXPOSED,
  )

  const bridge = page.bridge({
    canRead: ({ component }) => component !== "Tabs",
  })

  expect(readEntries(bridge)).toEqual([])

  expect(await readEveryOutput(bridge, NAMES)).not.toMatch(
    /Bay 3|Settings|"Log|History|Rip speed/,
  )

  await page.unmount()
})

/**
 * The bar inside a composite whose anchor sits apart from it, so the
 * panels take no mark from the anchor through the DOM: only the
 * composite's entry can withhold them.
 */
const composeBay = (isAnchorHidden: boolean) => {
  const anchor = document.body.appendChild(
    document.createElement("span"),
  )

  anchor.textContent = "Workspace"

  if (isAnchorHidden) {
    anchor.setAttribute("data-agent-hidden", "")
  }

  return (
    <AgentCompositeScope
      descriptor={{
        component: "Workspace",
        getElement: () => anchor,
        kind: "singlePicker",
        label: "Workspace",
        ownership: "component",
      }}
    >
      <BayTabs />
    </AgentCompositeScope>
  )
}

test.each([
  { privacy: "read-denied" },
  { privacy: "hidden" },
])(
  "a composite that is $privacy withholds the panels of a Tabs inside it",
  async ({ privacy }) => {
    await expectExposedUnmarked(
      composeBay(false),
      "Workspace",
      ["Rip speed"],
      /Rip speed|Careful/,
    )

    const page = await renderForAgent(
      composeBay(privacy === "hidden"),
    )

    const bridge = page.bridge(
      privacy === "read-denied"
        ? {
            canRead: ({ component }) =>
              component !== "Workspace",
          }
        : {},
    )

    expect(readEntries(bridge)).toEqual([])

    expect(
      await readEveryOutput(bridge, [...NAMES, "Fast"]),
    ).not.toMatch(/Rip speed|Fast|Careful|fast|careful/)

    await page.unmount()
  },
)

/**
 * The bar inside a composite nested in another. Each anchor sits apart
 * from the bar, and only the inner one is marked, so only the inner
 * composite's privacy can withhold the panels.
 */
const composeNestedBay = (
  innerMark: "" | "data-agent-hidden" | "data-agent-secret",
) => {
  const [outer, inner] = ["Workspace", "Bay group"].map(
    (text) => {
      const anchor = document.body.appendChild(
        document.createElement("span"),
      )

      anchor.textContent = text

      return anchor
    },
  )

  if (innerMark) {
    inner?.setAttribute(innerMark, "")
  }

  return (
    <AgentCompositeScope
      descriptor={{
        component: "Workspace",
        getElement: () => outer ?? null,
        kind: "singlePicker",
        label: "Workspace",
        ownership: "component",
      }}
    >
      <AgentCompositeScope
        descriptor={{
          component: "BayGroup",
          getElement: () => inner ?? null,
          kind: "singlePicker",
          label: "Bay group",
          ownership: "component",
        }}
      >
        <BayTabs />
      </AgentCompositeScope>
    </AgentCompositeScope>
  )
}

test("a hidden inner composite withholds its panels, though the outer one is shown", async () => {
  await expectExposedUnmarked(
    composeNestedBay(""),
    "Workspace",
    ["Rip speed"],
    /Rip speed|Careful/,
  )

  const page = await renderForAgent(
    composeNestedBay("data-agent-hidden"),
  )

  const bridge = page.bridge()

  // Still one entry: the outer composite's.
  expect(
    readEntries(bridge).map(({ label }) => label),
  ).toEqual(["Workspace"])

  expect(
    await readEveryOutput(bridge, [...NAMES, "Fast"]),
  ).not.toMatch(/Rip speed|Fast|Careful|fast|careful/)

  await page.unmount()
})

test("a secret inner composite makes what its panels hold secret, though the outer anchor is not", async () => {
  const page = await renderForAgent(
    composeNestedBay("data-agent-secret"),
  )

  const bridge = page.bridge()

  expect(findEntry(bridge, "Workspace")).toMatchObject({
    isSecret: true,
  })

  expect(findEntry(bridge, "Rip speed")).toMatchObject({
    isSecret: true,
  })

  expect(
    await readEveryOutput(bridge, [...NAMES, "Fast"]),
  ).not.toMatch(
    /Settings|"Log|History|"isShown"|"place"|Fast|Careful/,
  )

  await page.unmount()
})

test("one read reads each tab's fields once, shared by the bar and its panels", async () => {
  const counted = countFieldReads(BAY_TABS)

  const page = await renderForAgent(
    <Tabs label="Bay 3" tabs={counted.items} />,
  )

  expectFieldsReadOnce(page, counted, BAY_TABS, [
    "isDisabled",
    "key",
  ])

  await page.unmount()
})

test.each([
  { activeKey: "open", isSelected: false },
  { activeKey: "log-jo-smith", isSelected: true },
])(
  "a key that spells a tab's hidden text is withheld, and the tab keeps its shown name (selected: $isSelected)",
  async ({ activeKey, isSelected }) => {
    const page = await renderForAgent(
      <Tabs
        activeKey={activeKey}
        label="Folders"
        tabs={[
          {
            content: <p>Open items</p>,
            key: "open",
            label: "Open",
          },
          {
            content: <p>Log lines</p>,
            key: "log-jo-smith",
            label: (
              <>
                Log <span data-agent-hidden>Jo Smith</span>
              </>
            ),
          },
        ]}
      />,
    )

    const bridge = page.bridge()

    const entry = findEntry(bridge, "Folders")

    expect(entry.choices).toEqual([
      { label: "Open", value: "open" },
      {
        isValueWithheld: true,
        label: "Log",
        value: REDACTED,
      },
    ])

    expect("value" in entry).toBe(!isSelected)

    expect(entry.isValueWithheld === true).toBe(isSelected)

    expect(
      await readEveryOutput(bridge, [
        "Folders",
        "Open",
        "Log",
        "log-jo-smith",
        "Smith",
      ]),
    ).not.toMatch(/smith/i)

    await page.unmount()
  },
)

test("a selected hidden tab removed without a remount does not publish its key", async () => {
  const tabs = [
    {
      content: <p>Open items</p>,
      key: "open",
      label: "Open",
    },
    {
      content: <p>Record body</p>,
      key: "private-record",
      label: <span data-agent-hidden>private-record</span>,
    },
  ]

  const page = await renderForAgent(
    <Tabs
      activation="manual"
      activeKey="private-record"
      label="Folders"
      tabs={tabs}
    />,
  )

  await page.rerender(
    <Tabs
      activation="manual"
      activeKey="private-record"
      label="Folders"
      tabs={tabs.slice(0, 1)}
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
