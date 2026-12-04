/**
 * Places an entry owns, such as a `Tabs` bar's panels. Whether an
 * owned place is shown, and its name, tell the owner's value: the
 * shown panel is the chosen tab, and each panel is named by a choice.
 * So an owner's privacy covers what it owns.
 */

import { expect, test, vi } from "vitest"

import { createAgentBridge } from "./createAgentBridge.ts"
import { createAgentRegistry } from "./createAgentRegistry.ts"
import type {
  AgentBridgeOptions,
  AgentChoice,
  AgentElement,
  AgentEntryDescriptor,
  AgentRegistry,
} from "./types.ts"

const createElement = (
  attributes: Record<string, string> = {},
): AgentElement => {
  const element: AgentElement = {
    closest: (selectors) => {
      const name =
        /^\[([^\]=]+)\]$/.exec(selectors)?.[1] ?? ""

      return name in attributes ? element : null
    },
    getAttribute: (name) => attributes[name] ?? null,
  }

  return element
}

const TABS = ["Billing", "Payroll"] as const

/** Each panel's field, named apart from the tabs: a secret tab's value is scrubbed from text. */
const FIELDS = {
  Billing: "Card number",
  Payroll: "Pay day",
} as const

type Page = {
  getIsShownCalls: () => number
  registry: AgentRegistry
}

/**
 * A `Tabs` bar showing "Payroll", whose two panels it owns, each with
 * one field. `owner` overrides the bar's descriptor.
 */
const createPage = (
  owner: Partial<AgentEntryDescriptor> = {},
): Page => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  const node = registry.createNode()

  let isShownCalls = 0

  // Children first, as React registers them.
  for (const tab of TABS) {
    const place = registry.registerPlace(
      {
        getIsShown: () => {
          isShownCalls += 1

          return tab === "Payroll"
        },
        label: tab,
      },
      { parent: node },
    )

    registry.register(
      {
        component: "Field",
        kind: "text",
        label: FIELDS[tab],
        ownership: "dom",
        read: () => "",
      },
      { parent: place.node },
    )
  }

  registry.register(
    {
      component: "Tabs",
      getChoices: () =>
        TABS.map((tab) => ({ label: tab, value: tab })),
      getElement: () => createElement(),
      kind: "singlePicker",
      label: "Sections",
      ownership: "component",
      read: () => "Payroll",
      ...owner,
    },
    { node },
  )

  return {
    getIsShownCalls: () => isShownCalls,
    registry,
  }
}

const readAll = async (
  registry: AgentRegistry,
  options?: AgentBridgeOptions,
) => {
  const bridge = createAgentBridge(registry, options)

  const snapshot = bridge.snapshot()

  const fields = await Promise.all(
    TABS.map((tab) =>
      bridge.query({ within: FIELDS[tab] }),
    ),
  )

  return { fields, snapshot }
}

test("a readable owner's places name their entries and say which panel is shown", async () => {
  const { registry } = createPage()

  const { fields, snapshot } = await readAll(registry)

  // Shown first, in mount order, then the closed panel's, with its place.
  expect(snapshot).toMatchObject([
    { label: "Pay day" },
    { label: "Sections", value: "Payroll" },
    {
      isShown: false,
      label: "Card number",
      place: "Billing",
    },
  ])

  expect(fields).toMatchObject([
    [{ isShown: false, place: "Billing" }],
    [{ place: "Payroll" }],
  ])
})

/** Nothing in the output tells which panel is shown, or names one. */
const expectOwnedPlacesWithheld = (
  output: unknown,
  labels: readonly string[],
) => {
  const text = JSON.stringify(output)

  expect(text).not.toMatch(/"isShown"/)

  expect(text).not.toMatch(/"place"/)

  for (const label of labels) {
    expect(text).toContain(label)
  }
}

test("a secret owner's places are withheld, and so is whether they are shown", async () => {
  const { getIsShownCalls, registry } = createPage({
    getElement: () =>
      createElement({ "data-agent-secret": "" }),
  })

  const { fields, snapshot } = await readAll(registry)

  // Both panels' fields read as shown, in mount order.
  expect(snapshot).toMatchObject([
    { label: "Card number" },
    { label: "Pay day" },
    { label: "Sections", value: "[redacted]" },
  ])

  expectOwnedPlacesWithheld(snapshot, [
    "Card number",
    "Pay day",
  ])

  expect(fields).toMatchObject([
    [{ isPlaceWithheld: true, label: "Card number" }],
    [{ isPlaceWithheld: true, label: "Pay day" }],
  ])

  expectOwnedPlacesWithheld(fields, [
    "Card number",
    "Pay day",
  ])

  // A masked place's `getIsShown` is never read.
  expect(getIsShownCalls()).toBe(0)

  // Its name is not matched either.
  expect(
    await createAgentBridge(registry).query({
      place: "Payroll",
    }),
  ).toEqual([])
})

test.each<[string, Partial<AgentEntryDescriptor>]>([
  [
    "a hidden choice",
    {
      getChoices: (): AgentChoice[] => [
        { label: "Billing", value: "Billing" },
        {
          isHidden: true,
          label: "Payroll",
          value: "Payroll",
        },
      ],
    },
  ],
  [
    "a choice list that cannot be read",
    {
      getChoices: () => {
        throw new Error("no list")
      },
    },
  ],
  [
    "a read that fails",
    {
      read: () => {
        throw new Error("no value")
      },
    },
  ],
])(
  "an owner whose value is %s withholds its places",
  async (_name, owner) => {
    const { registry } = createPage(owner)

    const { fields, snapshot } = await readAll(registry)

    const bar = snapshot.find(
      (entry) =>
        "label" in entry && entry.label === "Sections",
    )

    expect(bar).toBeDefined()

    expect(bar).not.toHaveProperty("value")

    expectOwnedPlacesWithheld(
      snapshot.filter((entry) => entry !== bar),
      ["Card number", "Pay day"],
    )

    expectOwnedPlacesWithheld(fields, [
      "Card number",
      "Pay day",
    ])
  },
)

test("a read-denied owner takes what it owns along, as a hidden one does", async () => {
  const canRead = vi.fn(
    ({ component }: { component: string }) =>
      component !== "Tabs",
  )

  const { registry } = createPage()

  const { fields, snapshot } = await readAll(registry, {
    canRead,
  })

  expect(snapshot).toEqual([])

  expect(fields).toEqual([
    { error: "Nothing on this page has that name." },
    { error: "Nothing on this page has that name." },
  ])

  // The owner is asked about; what it owns is never offered.
  expect(
    canRead.mock.calls.map(([entry]) => entry.component),
  ).toEqual(["Tabs", "Tabs", "Tabs"])
})

test("a hidden owner takes what it owns along", async () => {
  const { registry } = createPage({
    getElement: () =>
      createElement({ "data-agent-hidden": "" }),
  })

  const { fields, snapshot } = await readAll(registry)

  expect(snapshot).toEqual([])

  expect(fields).toEqual([
    { error: "Nothing on this page has that name." },
    { error: "Nothing on this page has that name." },
  ])
})

test("a place above the owner still counts: a secret owner in a closed section is not shown", async () => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  const section = registry.registerPlace({
    getIsShown: () => false,
    label: "Advanced",
  })

  const node = registry.createNode()

  const panel = registry.registerPlace(
    { getIsShown: () => true, label: "Billing" },
    { parent: node },
  )

  registry.register(
    {
      component: "Field",
      kind: "text",
      label: "Card number",
      ownership: "dom",
      read: () => "",
    },
    { parent: panel.node },
  )

  registry.register(
    {
      component: "Tabs",
      getElement: () =>
        createElement({ "data-agent-secret": "" }),
      kind: "singlePicker",
      label: "Sections",
      ownership: "component",
      read: () => "Billing",
    },
    { node, parent: section.node },
  )

  const bridge = createAgentBridge(registry)

  expect(bridge.snapshot()).toMatchObject([
    {
      isPlaceWithheld: true,
      isShown: false,
      label: "Card number",
    },
    {
      isShown: false,
      label: "Sections",
      place: "Advanced",
    },
  ])
})

test("an owner is read whole, its fields right after its element, before anything under it runs", () => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  const calls: string[] = []

  const node = registry.createNode()

  const panel = registry.registerPlace(
    { label: "Billing" },
    { parent: node },
  )

  registry.register(
    {
      component: "Field",
      getElement: () => {
        calls.push("field element")

        return createElement()
      },
      kind: "text",
      label: "Card number",
      ownership: "dom",
      read: () => {
        calls.push("field read")

        return ""
      },
    },
    { parent: panel.node },
  )

  registry.register(
    {
      component: "Tabs",
      getElement: () => {
        calls.push("bar element")

        return createElement()
      },
      kind: "singlePicker",
      get label() {
        calls.push("bar fields")

        return "Sections"
      },
      ownership: "component",
      read: () => "Billing",
    },
    { node },
  )

  createAgentBridge(registry).snapshot()

  const barElement = calls.indexOf("bar element")

  expect(barElement).toBeGreaterThan(-1)

  // The field under it registered first, so it is read first, and its
  // marks read the bar's: the bar's fields come with its element.
  expect(calls[barElement + 1]).toBe("bar fields")

  expect(calls.indexOf("field read")).toBeGreaterThan(
    barElement,
  )
})
