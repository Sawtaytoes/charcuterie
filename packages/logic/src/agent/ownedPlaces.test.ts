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
      isPlacePartlyWithheld: true,
      isShown: false,
      label: "Card number",
      place: "Advanced",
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

/**
 * A secret `Tabs` whose panel labels read from the DOM, as the
 * components do. A label that cannot be read throws: here, the labels
 * of the panels that are not shown, as a header that unmounts would.
 */
const createLabelPage = (shown: () => string) => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  const node = registry.createNode()

  for (const tab of TABS) {
    const place = registry.registerPlace(
      Object.defineProperty(
        { getIsShown: () => shown() === tab },
        "label",
        {
          enumerable: true,
          get: () => {
            if (shown() !== tab) {
              throw new Error("no header")
            }

            return tab
          },
        },
      ) as { getIsShown: () => boolean; label: string },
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
      isSecret: true,
      kind: "singlePicker",
      label: "Sections",
      ownership: "component",
      read: shown,
    },
    { node },
  )

  return registry
}

test("under the default policy, whether a masked place's label can be read decides nothing", async () => {
  let shown = "Payroll"

  const registry = createLabelPage(() => shown)

  const bridge = createAgentBridge(registry)

  const read = () =>
    JSON.stringify(
      bridge
        .snapshot()
        .map((entry) =>
          "label" in entry ? entry.label : "",
        ),
    )

  const before = read()

  expect(before).toContain("Card number")

  expect(before).toContain("Pay day")

  shown = "Billing"

  // A new pass, as a registry change would start.
  registry.markChanged()

  expect(read()).toBe(before)
})

test("an app's own policy is given the masked places' names, and a label that fails drops the entry", () => {
  const registry = createLabelPage(() => "Payroll")

  const places: string[] = []

  const bridge = createAgentBridge(registry, {
    canRead: ({ place }) => {
      places.push(place)

      return true
    },
  })

  const labels = bridge
    .snapshot()
    .map((entry) => ("label" in entry ? entry.label : ""))

  expect(places).toContain("Payroll")

  // Fails closed: the panel whose label threw is left out.
  expect(labels).toEqual(["Pay day", "Sections"])
})

test("an owner is read whole before any entry under it calls a callback", () => {
  const calls: string[] = []

  const fieldsRead = (label: string) => () => {
    calls.push(`${label} read`)

    return ""
  }

  const registry = createAgentRegistry({
    generation: "test",
  })

  const node = registry.createNode()

  const place = registry.registerPlace(
    { label: "Billing" },
    { parent: node },
  )

  registry.register(
    {
      component: "Field",
      getElement: () => {
        calls.push("field getElement")

        return createElement()
      },
      kind: "text",
      label: "Card number",
      ownership: "dom",
      read: fieldsRead("field"),
    },
    { parent: place.node },
  )

  registry.register(
    {
      component: "Tabs",
      getChoices: () => {
        calls.push("owner getChoices")

        return [{ label: "Billing", value: "Billing" }]
      },
      getDescription: () => {
        calls.push("owner getDescription")

        return ""
      },
      getElement: () => {
        calls.push("owner getElement")

        return createElement()
      },
      getError: () => {
        calls.push("owner getError")

        return ""
      },
      getIsDisabled: () => {
        calls.push("owner getIsDisabled")

        return false
      },
      kind: "singlePicker",
      label: "Sections",
      ownership: "component",
      read: () => {
        calls.push("owner read")

        return "Billing"
      },
    },
    { node },
  )

  calls.length = 0

  createAgentBridge(registry).snapshot()

  const firstField = calls.findIndex((call) =>
    call.startsWith("field"),
  )

  // Pass one's callbacks, and the ones only output needs.
  for (const call of [
    "owner getChoices",
    "owner read",
    "owner getDescription",
    "owner getError",
    "owner getIsDisabled",
  ]) {
    expect(calls).toContain(call)

    expect(firstField).toBeGreaterThan(
      calls.lastIndexOf(call),
    )
  }

  // Output keeps mount order: the field first.
  expect(
    createAgentBridge(registry)
      .snapshot()
      .map((entry) =>
        "label" in entry ? entry.label : "",
      ),
  ).toEqual(["Card number", "Sections"])
})

test("a masking owner keeps the places above it, so a step can still name them", async () => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  const outer = registry.registerPlace({
    label: "Outer area",
  })

  const node = registry.createNode()

  const inner = registry.registerPlace(
    { label: "Private North" },
    { parent: node },
  )

  registry.register(
    {
      component: "Field",
      kind: "text",
      label: "Same child",
      ownership: "dom",
      read: () => "",
    },
    { parent: inner.node },
  )

  registry.register(
    {
      component: "Tabs",
      isSecret: true,
      kind: "singlePicker",
      label: "Areas",
      ownership: "component",
      read: () => "north",
    },
    { node, parent: outer.node },
  )

  const bridge = createAgentBridge(registry)

  expect(
    await bridge.query({
      within: "Outer area > Same child",
    }),
  ).toMatchObject([
    {
      isPlacePartlyWithheld: true,
      label: "Same child",
      place: "Outer area",
    },
  ])

  // `place` is present, so the whole path is not withheld: 2.14.0's
  // `isPlaceWithheld` still means `place` is left out.
  expect(
    await bridge.query({
      within: "Outer area > Same child",
    }),
  ).not.toMatchObject([{ isPlaceWithheld: true }])

  expect(JSON.stringify(bridge.snapshot())).not.toMatch(
    /Private North/,
  )
})

/** Every object in `output` that has a place flag, with its `place`. */
const listPlaceFlags = (output: unknown): object[] =>
  typeof output !== "object" || output === null
    ? []
    : [
        ...("isPlaceWithheld" in output ||
        "isPlacePartlyWithheld" in output
          ? [output]
          : []),
        ...Object.values(output).flatMap(listPlaceFlags),
      ]

test("isPlaceWithheld is never set beside a place, and isPlacePartlyWithheld always is", async () => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  // A secret that two safe place names spell when joined.
  registry.register({
    component: "Field",
    isSecret: true,
    kind: "text",
    label: "Recovery phrase",
    ownership: "dom",
    read: () => "Billing > Settings",
  })

  const billing = registry.registerPlace({
    label: "Billing",
  })

  const settings = registry.registerPlace(
    { label: "Settings" },
    { parent: billing.node },
  )

  registry.register(
    {
      component: "Button",
      kind: "button",
      label: "Save",
      ownership: "dom",
    },
    { parent: settings.node },
  )

  // A secret bar with a place above it, and one with none.
  for (const above of ["Outer area", null]) {
    const outer =
      above === null
        ? null
        : registry.registerPlace({ label: above })

    const node = registry.createNode()

    const panel = registry.registerPlace(
      { label: "Private North" },
      { parent: node },
    )

    registry.register(
      {
        component: "Field",
        kind: "text",
        label: `Child of ${above ?? "nothing"}`,
        ownership: "dom",
        read: () => "",
      },
      { parent: panel.node },
    )

    registry.register(
      {
        component: "Tabs",
        isSecret: true,
        kind: "singlePicker",
        label: `Areas in ${above ?? "nothing"}`,
        ownership: "component",
        read: () => "north",
      },
      { node, ...(outer ? { parent: outer.node } : {}) },
    )
  }

  const bridge = createAgentBridge(registry)

  const flagged = listPlaceFlags([
    bridge.snapshot(),
    await bridge.query({ within: "Save" }),
    await bridge.query({ within: "Child of nothing" }),
    await bridge.query({ within: "Child of Outer area" }),
  ])

  // Each kind of withheld path shows up, so the check below has
  // something to check.
  expect(flagged).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        isPlaceWithheld: true,
        label: "Save",
      }),
      expect.objectContaining({
        isPlaceWithheld: true,
        label: "Child of nothing",
      }),
      expect.objectContaining({
        isPlacePartlyWithheld: true,
        label: "Child of Outer area",
        place: "Outer area",
      }),
    ]),
  )

  for (const entry of flagged) {
    expect(
      "isPlaceWithheld" in entry && "place" in entry,
    ).toBe(false)

    expect(
      !("isPlacePartlyWithheld" in entry) ||
        ("place" in entry && !("isPlaceWithheld" in entry)),
    ).toBe(true)
  }
})
