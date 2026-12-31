/**
 * Every stock component that registers with the agent bridge names
 * itself, its choices, and its places from its own sources: no name is
 * withheld for pointing at text outside its control. The agent bridge
 * uses no other source (see "Own sources only" in the agent bridge
 * design), so a stock component that needed one would lose its name.
 */

import type { AgentReadContext } from "@charcuterie/logic/agent"
import { AgentRegion } from "@charcuterie/logic/agent/react"
import { act } from "react"
import { userEvent, within } from "storybook/test"
import { expect, test } from "vitest"

import { Accordion } from "./Accordion/Accordion.tsx"
import {
  findEntry,
  readEntries,
  readEveryOutput,
  renderForAgent,
} from "./agentBridge.testHelpers.tsx"
import { Button } from "./Button/Button.tsx"
import { ButtonLink } from "./ButtonLink/ButtonLink.tsx"
import { CatalogPicker } from "./CatalogPicker/CatalogPicker.tsx"
import { Checkbox } from "./Checkbox/Checkbox.tsx"
import { ColorPalette } from "./ColorPalette/ColorPalette.tsx"
import { readChromiumText } from "./chromiumName.testHelpers.ts"
import { DisplayMap } from "./DisplayMap/DisplayMap.tsx"
import { Field } from "./Field/Field.tsx"
import { IconButton } from "./IconButton/IconButton.tsx"
import { Picker } from "./Picker/Picker.tsx"
import { RadioGroup } from "./RadioGroup/RadioGroup.tsx"
import { UnstyledLink } from "./RouterLink/UnstyledLink.tsx"
import { SegmentedControl } from "./SegmentedControl/SegmentedControl.tsx"
import { Slider } from "./Slider/Slider.tsx"
import { Switch } from "./Switch/Switch.tsx"
import { Tabs } from "./Tabs/Tabs.tsx"
import { TextLink } from "./TextLink/TextLink.tsx"

test("every stock component names itself, its choices, and its places from its own sources", async () => {
  const page = await renderForAgent(
    <>
      <Tabs
        label="Bay"
        tabs={[
          {
            content: <Switch label="Inner switch" />,
            key: "settings",
            label: "Settings",
          },
          {
            content: <p>Log lines</p>,
            key: "log",
            label: "Log",
          },
        ]}
      />
      <Tabs
        activeHref="/tasks"
        label="Pages"
        tabs={[
          { href: "/tasks", label: "Tasks" },
          { href: "/notes", label: "Notes" },
        ]}
      />
      <Accordion
        expandedKeys={["email"]}
        items={[
          {
            content: <Checkbox label="Inner checkbox" />,
            key: "email",
            label: "Email",
          },
          {
            content: <p>Push</p>,
            key: "push",
            label: "Push",
          },
        ]}
        label="Notifications"
      />
      <RadioGroup
        items={[
          {
            hint: "One seat",
            label: "Solo",
            value: "solo",
          },
          {
            hint: "Billed monthly",
            label: "Team",
            value: "team",
          },
        ]}
        label="Plan"
        selectedValue="team"
      />
      <SegmentedControl
        items={[
          { label: "List", value: "list" },
          { label: "Board", value: "board" },
        ]}
        label="View"
        selectedValue="board"
      />
      <Field
        description="Shown on invoices"
        error="Required"
        label="Project name"
      >
        <input defaultValue="" />
      </Field>
      <Field
        description="Whole days"
        error="Too long"
        label="Retention"
      >
        <input defaultValue="30" type="number" />
      </Field>
      <Slider
        label="Volume"
        onChange={() => undefined}
        value={4}
      />
      <Switch label="Mute" />
      <Checkbox description="Sent daily" label="Digest" />
      <Button>Save</Button>
      <IconButton label="Refresh">R</IconButton>
      <TextLink href="/settings">Settings page</TextLink>
      <ButtonLink href="/start">Start</ButtonLink>
      <UnstyledLink href="/home">Home</UnstyledLink>
      <Picker
        label="Region"
        onChange={() => undefined}
        options={[
          { label: "North", value: "north" },
          { label: "South", value: "south" },
        ]}
        value="south"
      />
      <CatalogPicker
        groups={[{ id: "one", label: "Provider One" }]}
        items={[
          {
            description: "Fast",
            groupId: "one",
            label: "Swift",
            value: "swift",
          },
        ]}
        label="Model"
        onChange={() => undefined}
        value="swift"
      />
      <ColorPalette
        label="Ink"
        onChange={() => undefined}
        presets={[
          { name: "Cobalt", value: "#2563EB" },
          { name: "Crimson", value: "#DC2626" },
        ]}
        value="#2563EB"
      />
      <DisplayMap
        displays={[
          {
            bounds: {
              height: 1080,
              width: 1920,
              x: 0,
              y: 0,
            },
            id: "one",
            isPrimary: true,
            name: "Office 24",
          },
          {
            bounds: {
              height: 1080,
              width: 1920,
              x: 1920,
              y: 0,
            },
            id: "two",
            name: "Office 24",
          },
        ]}
        label="Monitor"
        onChoose={() => undefined}
        selectedId="two"
      />
    </>,
  )

  const bridge = page.bridge()

  const entries = readEntries(bridge)

  // No name, and no place, is withheld.
  expect(
    entries.filter(
      (entry) => entry.isNameWithheld === true,
    ),
  ).toEqual([])

  expect(
    entries.map(({ component, label }) => [
      component,
      label,
    ]),
  ).toEqual([
    ["Switch", "Inner switch"],
    ["Tabs", "Bay"],
    ["Tabs", "Tasks"],
    ["Tabs", "Notes"],
    ["Checkbox", "Inner checkbox"],
    ["Accordion", "Notifications"],
    ["RadioGroup", "Plan"],
    ["SegmentedControl", "View"],
    ["Field", "Project name"],
    ["Field", "Retention"],
    ["Slider", "Volume"],
    ["Switch", "Mute"],
    ["Checkbox", "Digest"],
    ["Button", "Save"],
    ["IconButton", "Refresh"],
    ["TextLink", "Settings page"],
    ["ButtonLink", "Start"],
    ["UnstyledLink", "Home"],
    ["Picker", "Region"],
    ["CatalogPicker", "Model"],
    ["ColorPalette", "Ink"],
    ["DisplayMap", "Monitor"],
  ])

  const choicesOf = (label: string) =>
    entries
      .find((entry) => entry.label === label)
      ?.choices?.map((choice) => choice.label)

  expect(choicesOf("Bay")).toEqual(["Settings", "Log"])

  expect(choicesOf("Notifications")).toEqual([
    "Email",
    "Push",
  ])

  // A radio's hint is part of its own option, so its own name.
  expect(choicesOf("Plan")).toEqual([
    "Solo One seat",
    "Team Billed monthly",
  ])

  expect(choicesOf("View")).toEqual(["List", "Board"])

  expect(choicesOf("Monitor")).toEqual([
    "Left Office 24",
    "Right Office 24",
  ])

  // A closed picker's one choice is the chosen one, named by its own
  // trigger's text; the trigger's own name says it, so never names it.
  expect(choicesOf("Region")).toEqual(["South"])

  expect(choicesOf("Model")).toEqual(["Swift"])

  expect(
    entries.find((entry) => entry.label === "Project name"),
  ).toMatchObject({
    description: "Shown on invoices",
    error: "Required",
  })

  expect(
    entries.find((entry) => entry.label === "Retention"),
  ).toMatchObject({
    description: "Whole days",
    error: "Too long",
    kind: "number",
    value: 30,
  })

  expect(
    entries.find((entry) => entry.label === "Digest"),
  ).toMatchObject({ description: "Sent daily" })

  // A place's label comes from its own tab or header.
  for (const [name, place] of [
    ["Inner switch", "Settings"],
    ["Inner checkbox", "Email"],
  ]) {
    const [found] = (await bridge.query({
      within: name,
    })) as readonly { place?: string }[]

    expect(found).toMatchObject({ label: name, place })

    expect(found).not.toHaveProperty("isPlaceWithheld")

    expect(found).not.toHaveProperty(
      "isPlacePartlyWithheld",
    )
  }

  await page.unmount()
})

test("canRead sees a stock name or place whose every word is private, while the output shows none of it", async () => {
  const page = await renderForAgent(
    <>
      <Button>
        <span data-agent-secret="">Restricted Button</span>
      </Button>
      <Tabs
        label="Zones"
        tabs={[
          {
            content: (
              <Field label="Zone field">
                <input defaultValue="" />
              </Field>
            ),
            key: "zone",
            label: (
              <span data-agent-secret="">
                Restricted Zone
              </span>
            ),
          },
          {
            content: <p>Open lines</p>,
            key: "open",
            label: "Open",
          },
        ]}
      />
      <Button>Allowed</Button>
    </>,
  )

  const seen: [string, string][] = []

  const canRead = ({
    component,
    label,
    place,
  }: AgentReadContext) => {
    seen.push([
      component,
      place ? `${label} @ ${place}` : label,
    ])

    return (
      label !== "Restricted Button" &&
      place !== "Restricted Zone"
    )
  }

  const entries = readEntries(page.bridge({ canRead }))

  // The policy got the page's names, not the empty output forms.
  expect(seen).toEqual(
    expect.arrayContaining([
      ["Button", "Restricted Button"],
      ["Field", "Zone field @ Restricted Zone"],
    ]),
  )

  expect(
    entries.map(({ component, label }) => [
      component,
      label,
    ]),
  ).toEqual([
    ["Tabs", "Zones"],
    ["Button", "Allowed"],
  ])

  // Without a policy, both stay, and no output holds the private words.
  const open = page.bridge()

  expect(
    readEntries(open).map(({ component }) => component),
  ).toEqual(["Button", "Field", "Tabs", "Button"])

  expect(
    await readEveryOutput(open, ["Zones", "Zone field"]),
  ).not.toMatch(/Restricted/)

  await page.unmount()
})

test("a stock choice label that spells a secret field's error is withheld", async () => {
  const page = await renderForAgent(
    <>
      <Field error="Code 5150 expired" label="Access code">
        <input defaultValue="" type="password" />
      </Field>
      <SegmentedControl
        items={[
          { label: "List", value: "list" },
          { label: "Code 5150 expired", value: "echo" },
        ]}
        label="View"
        selectedValue="list"
      />
      <Field
        description="Code 5150 expired"
        error="Code 5150 expired"
        label="Echo"
      >
        <input defaultValue="" />
      </Field>
    </>,
  )

  const bridge = page.bridge()

  const entries = readEntries(bridge)

  expect(
    entries
      .find((entry) => entry.label === "View")
      ?.choices?.map((choice) => choice.label),
  ).toEqual(["List"])

  const echo = entries.find(
    (entry) => entry.label === "Echo",
  )

  expect(echo).toBeDefined()

  expect(echo).not.toHaveProperty("description")

  expect(echo).not.toHaveProperty("error")

  expect(
    await readEveryOutput(bridge, ["View", "Echo"]),
  ).not.toMatch(/5150/)

  await page.unmount()
})

test("a picker choice that spells a secret field's error is withheld, open or closed, and the value it names is withheld with it", async () => {
  const page = await renderForAgent(
    <>
      <Field error="Code 5150 expired" label="Access code">
        <input defaultValue="" type="password" />
      </Field>
      <Picker
        label="Region"
        onChange={() => undefined}
        options={[
          { label: "List", value: "list" },
          { label: "Code 5150 expired", value: "echo" },
        ]}
        value="list"
      />
      <Picker
        label="Echoed"
        onChange={() => undefined}
        options={[
          { label: "List", value: "list" },
          { label: "Code 5150 expired", value: "echo" },
        ]}
        value="echo"
      />
    </>,
  )

  const bridge = page.bridge()

  const expectWithheld = async () => {
    expect(findEntry(bridge, "Region").choices).toEqual([
      { label: "List", value: "list" },
    ])

    expect(findEntry(bridge, "Region").value).toBe("list")

    expect(findEntry(bridge, "Echoed")).not.toHaveProperty(
      "value",
    )

    expect(
      await readEveryOutput(bridge, ["Region", "Echoed"]),
    ).not.toMatch(/5150/)
  }

  await expectWithheld()

  await act(async () => {
    await userEvent.click(
      page.canvas.getByRole("button", { name: /^Region:/ }),
    )
  })

  await within(document.body).findByRole("listbox")

  await expectWithheld()

  await page.unmount()
})

test("a label in a later masked panel that names an earlier stock tab withholds that tab, and the page reads the same every time", async () => {
  const later = (tabId: string) => (
    <Tabs
      label="Vault tabs"
      tabs={[
        {
          content: (
            // The later tab bar's value is a hidden choice, so this
            // panel is masked only once that bar is read.
            <label htmlFor={tabId}>Extra 4545</label>
          ),
          key: "vault",
          label: <span data-agent-hidden="">Vault</span>,
        },
        {
          content: <p>Other</p>,
          key: "other",
          label: "Other",
        },
      ]}
    />
  )

  const earlier = (
    <Tabs
      label="Bay"
      tabs={[
        {
          content: <p>Settings lines</p>,
          key: "settings",
          label: "Settings",
        },
        {
          content: <p>Log lines</p>,
          key: "log",
          label: "Log",
        },
      ]}
    />
  )

  const page = await renderForAgent(
    <>
      {earlier}
      {later("none")}
    </>,
  )

  const tabId =
    page.container.querySelector('[role="tab"]')?.id ?? ""

  expect(tabId).not.toBe("")

  await page.rerender(
    <>
      {earlier}
      {later(tabId)}
    </>,
  )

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

  // Each read made one pass: one policy call per entry.
  expect(policyCalls).toBe(3 * 2)

  expect(JSON.stringify(reads[1])).toBe(
    JSON.stringify(reads[0]),
  )

  expect(JSON.stringify(reads[2])).toBe(
    JSON.stringify(reads[0]),
  )

  const entries = readEntries(bridge)

  expect(
    entries.map(({ component, label }) => [
      component,
      label,
    ]),
  ).toEqual([
    ["Tabs", "Bay"],
    ["Tabs", "Vault tabs"],
  ])

  // The tab its label in the masked panel names is withheld, and so
  // is the value it is.
  expect(
    entries
      .find((entry) => entry.label === "Bay")
      ?.choices?.map((choice) => choice.label),
  ).toEqual(["Log"])

  const found = await bridge.query({ within: "Bay" })

  expect(Array.isArray(found)).toBe(true)

  expect(
    await readEveryOutput(bridge, ["Bay", "Vault tabs"]),
  ).not.toMatch(/4545|Settings/)

  await page.unmount()
})

test("a stock field's own description and error stay, and text an outside aria-describedby id points at never appears", async () => {
  const page = await renderForAgent(
    <>
      <p id="external-note">External 3030</p>
      {/* The rest props are the control's, and `aria-describedby` is
          merged with the field's own ids. */}
      <Field
        aria-describedby="external-note"
        description="Own help"
        error="Own error"
        label="Mixed"
      >
        <input defaultValue="" />
      </Field>
    </>,
  )

  const bridge = page.bridge()

  const mixed = readEntries(bridge).find(
    (entry) => entry.label === "Mixed",
  )

  expect(mixed).toMatchObject({
    description: "Own help",
    error: "Own error",
  })

  // The control does list all three ids.
  expect(
    page.container
      .querySelector("input")
      ?.getAttribute("aria-describedby")
      ?.split(" "),
  ).toContain("external-note")

  expect(
    await readEveryOutput(bridge, ["Mixed", "External"]),
  ).not.toMatch(/External|3030/)

  await page.unmount()
})

test("a stock button name that spells a secret field's error is withheld, and a plain borrowed heading blanks no name", async () => {
  const page = await renderForAgent(
    <>
      <Field error="Amber 9292" label="Access code">
        <input defaultValue="" type="password" />
      </Field>
      <Button>Amber 9292</Button>
      {/* The selected tab is withheld for the same phrase, and the
          button in its open panel must not say it either. */}
      <Tabs
        label="Shelves"
        tabs={[
          {
            content: <Button>Amber 9292</Button>,
            key: "amber",
            label: "Amber 9292",
          },
          {
            content: <p>Other</p>,
            key: "other",
            label: "Other",
          },
        ]}
      />
      <h3 id="email-heading">Email</h3>
      <Field aria-labelledby="email-heading" label="">
        <input defaultValue="" />
      </Field>
      <Button>Email</Button>
    </>,
  )

  const bridge = page.bridge()

  expect(
    readEntries(bridge)
      .filter((entry) => entry.component === "Button")
      .map(({ isNameWithheld, label }) => [
        label,
        isNameWithheld === true,
      ]),
  ).toEqual([
    ["", true],
    ["", true],
    ["Email", false],
  ])

  expect(
    await readEveryOutput(bridge, ["Shelves", "Amber"]),
  ).not.toMatch(/9292/)

  await page.unmount()
})

test("a joined stock place path that spells a secret field's error is withheld, and a plain borrowed heading blanks no path", async () => {
  const nested = (
    outer: [string, string],
    inner: [string, string],
    field: string,
  ) => (
    <Tabs
      label={outer[0]}
      tabs={[
        {
          content: (
            <Tabs
              label={inner[0]}
              tabs={[
                {
                  content: (
                    <Field label={field}>
                      <input defaultValue="" />
                    </Field>
                  ),
                  key: "inner",
                  label: inner[1],
                },
              ]}
            />
          ),
          key: "outer",
          label: outer[1],
        },
      ]}
    />
  )

  const page = await renderForAgent(
    <>
      <Field error="Area Vault" label="Gate code">
        <input defaultValue="" type="password" />
      </Field>
      {nested(
        ["Outer", "Area"],
        ["Inner", "Vault"],
        "Deep field",
      )}
      <h3 id="email-heading">Email</h3>
      <Field aria-labelledby="email-heading" label="">
        <input defaultValue="" />
      </Field>
      {nested(
        ["Mail", "Email"],
        ["Folders", "Inbox"],
        "Mail field",
      )}
    </>,
  )

  const bridge = page.bridge()

  const [deep] = (await bridge.query({
    within: "Deep field",
  })) as readonly Record<string, unknown>[]

  expect(deep).toMatchObject({
    isPlaceWithheld: true,
    label: "Deep field",
  })

  expect(deep).not.toHaveProperty("place")

  const [mail] = (await bridge.query({
    within: "Mail field",
  })) as readonly Record<string, unknown>[]

  expect(mail).toMatchObject({
    label: "Mail field",
    place: "Email > Inbox",
  })

  expect(
    await readEveryOutput(bridge, ["Deep field", "Outer"]),
  ).not.toMatch(/Area > Vault/)

  await page.unmount()
})

test("a secret field's validation message, interpolated or one string, blanks no unrelated stock name or help text, and a bold fragment of it stays private", async () => {
  for (const error of [
    // Three text nodes: "Must be ", "8", and " characters".
    <>Must be {8} characters</>,
    "Must be 8 characters",
  ]) {
    const page = await renderForAgent(
      <>
        <Field error={error} label="Password">
          <input defaultValue="" type="password" />
        </Field>
        <Button>Page 8</Button>
        <Button>Characters</Button>
        <Field description="Pick 8 tags" label="Tags">
          <input defaultValue="" />
        </Field>
        <Checkbox
          description="Characters are counted"
          label="Count"
        />
      </>,
    )

    const entries = readEntries(page.bridge())

    expect(
      entries
        .filter((entry) => entry.component === "Button")
        .map(({ label }) => label),
    ).toEqual(["Page 8", "Characters"])

    expect(
      entries.find((entry) => entry.label === "Tags"),
    ).toMatchObject({ description: "Pick 8 tags" })

    expect(
      entries.find((entry) => entry.label === "Count"),
    ).toMatchObject({
      description: "Characters are counted",
    })

    await page.unmount()
  }

  const page = await renderForAgent(
    <>
      <Field
        error={
          <>
            Code <strong>Amber 9292</strong> expired
          </>
        }
        label="Access code"
      >
        <input defaultValue="" type="password" />
      </Field>
      <Button>Amber 9292</Button>
    </>,
  )

  const bridge = page.bridge()

  expect(
    readEntries(bridge)
      .filter((entry) => entry.component === "Button")
      .map(({ isNameWithheld, label }) => [
        label,
        isNameWithheld === true,
      ]),
  ).toEqual([["", true]])

  expect(
    await readEveryOutput(bridge, ["Amber"]),
  ).not.toMatch(/9292/)

  await page.unmount()
})

test("a stock Button sets words apart as Chromium's own name does, so an exact deny on the page's name holds", async () => {
  // A stock Button is a flex box: each child is a flex item, and sets
  // its text apart as a block does, even one that holds only a hidden
  // line break. A secret one keeps its break in the page's name.
  const marks: readonly Record<string, string | boolean>[] =
    [
      { "aria-hidden": true },
      { "data-agent-hidden": "" },
      { "data-agent-secret": "" },
    ]

  for (const mark of marks) {
    const broken = (first: string, second: string) => (
      <>
        {first}
        <span {...mark}>
          <br />
        </span>
        {second}
      </>
    )

    const page = await renderForAgent(
      <>
        <Button>{broken("One", "Two")}</Button>
        <Button>
          North
          <span />
          South
        </Button>
        <Button>
          <div>Upper</div>
          <div>Lower</div>
        </Button>
        <Field
          description={broken("Three", "Four")}
          label="Broken help"
        >
          <input defaultValue="" />
        </Field>
      </>,
    )

    const seen: string[] = []

    const canRead = ({
      component,
      label,
    }: AgentReadContext) => {
      if (component === "Button") {
        seen.push(label)
      }

      return label !== "One Two"
    }

    const entries = readEntries(page.bridge({ canRead }))

    const chromium = await Promise.all(
      [...page.container.querySelectorAll("button")].map(
        async (button) =>
          (await readChromiumText(button)).name,
      ),
    )

    // Chromium 153 gives these names; the page's name is Chromium's.
    expect([mark, chromium]).toEqual([
      mark,
      ["One Two", "North South", "Upper Lower"],
    ])

    expect([mark, seen]).toEqual([mark, chromium])

    // The exact deny on the page's name holds.
    expect([
      mark,
      entries
        .filter((entry) => entry.component === "Button")
        .map(({ label }) => label),
    ]).toEqual([mark, ["North South", "Upper Lower"]])

    // The description's break is inline and hidden or private: no space.
    expect([
      mark,
      entries.find((entry) => entry.label === "Broken help")
        ?.description,
    ]).toEqual([mark, "ThreeFour"])

    await page.unmount()
  }
})

test("text under a secret mark nested in a secret stock tab is kept, so a stock name elsewhere that spells it is withheld", async () => {
  const page = await renderForAgent(
    <>
      <AgentRegion isSecret>
        <Tabs
          label="Aviary"
          tabs={[
            {
              content: <p>Perches</p>,
              key: "plain",
              label: "Plain tab",
            },
            {
              content: <p>Nests</p>,
              key: "nest",
              label: (
                <>
                  Nest{" "}
                  <span data-agent-secret="">Wren 764</span>
                </>
              ),
            },
          ]}
        />
      </AgentRegion>
      <Button>Wren 764</Button>
      <Button>Nest</Button>
    </>,
  )

  const bridge = page.bridge()

  expect(findEntry(bridge, "Aviary")).toMatchObject({
    isSecret: true,
  })

  expect(
    readEntries(bridge)
      .filter((entry) => entry.component === "Button")
      .map(({ isNameWithheld, label }) => [
        label,
        isNameWithheld === true,
      ]),
  ).toEqual([
    ["", true],
    ["Nest", false],
  ])

  expect(
    await readEveryOutput(bridge, ["Aviary", "Nest"]),
  ).not.toMatch(/764/)

  await page.unmount()
})

test("a stock Button or TextLink names hidden or titled content as Chromium does, so an exact deny on Chromium's name holds", async () => {
  const page = await renderForAgent(
    <>
      <Button>
        Left<span hidden>Gone</span>Right
      </Button>
      <TextLink href="/split">
        Up<span style={{ display: "none" }}>Gone</span>Down
      </TextLink>
      <Button>
        One
        <span aria-hidden="true">
          <br />
        </span>
        Two
      </Button>
      <Button title="Titled 801">
        <span aria-hidden="true">Glyph</span>
      </Button>
      <TextLink href="/titled" title="Titled 802">
        <span aria-hidden="true">Glyph</span>
      </TextLink>
    </>,
  )

  const chromium = await Promise.all(
    [...page.container.querySelectorAll("button, a")].map(
      async (control) =>
        (await readChromiumText(control)).name,
    ),
  )

  // Chromium 153 gives these names.
  expect(chromium).toEqual([
    "LeftRight",
    "UpDown",
    "One Two",
    "Titled 801",
    "Titled 802",
  ])

  const seen: string[] = []

  const denied = [
    "LeftRight",
    "UpDown",
    "Titled 801",
    "Titled 802",
  ]

  const canRead = ({ kind, label }: AgentReadContext) => {
    if (kind === "button" || kind === "link") {
      seen.push(label)
    }

    return !denied.includes(label)
  }

  const entries = readEntries(page.bridge({ canRead }))

  expect(seen).toEqual(chromium)

  // Every exact deny on Chromium's name holds.
  expect(
    entries
      .filter(
        (entry) =>
          entry.component === "Button" ||
          entry.component === "TextLink",
      )
      .map(({ label }) => label),
  ).toEqual(["One Two"])

  await page.unmount()
})

test("a stock IconButton named by its label keeps its icon's hidden text, so a stock name elsewhere that spells it is withheld", async () => {
  // Spread: the markup itself is what is tested.
  const iconLabel = { "aria-label": "Icon attribute 731" }

  const page = await renderForAgent(
    <>
      <IconButton label="Named icon">
        <span {...iconLabel} />
        <span>Icon rendered 732</span>
      </IconButton>
      <Button>Icon attribute 731</Button>
      <Button>Icon rendered 732</Button>
    </>,
  )

  const bridge = page.bridge()

  expect(
    readEntries(bridge)
      .filter(
        (entry) =>
          entry.component === "Button" ||
          entry.component === "IconButton",
      )
      .map(({ isNameWithheld, label }) => [
        label,
        isNameWithheld === true,
      ]),
  ).toEqual([
    ["Named icon", false],
    ["", true],
    ["", true],
  ])

  expect(
    await readEveryOutput(bridge, ["Named icon"]),
  ).not.toMatch(/731|732/)

  await page.unmount()
})

test("a stock Button named by its label keeps hidden text below a shown labelled image, so a stock name elsewhere that spells it is withheld", async () => {
  // Spread: the markup itself is what is tested.
  const image = { "aria-label": "Picture 775", role: "img" }

  const page = await renderForAgent(
    <>
      <Button aria-label="Outer named">
        <span {...image}>
          <span aria-hidden="true">Nested private 776</span>
        </span>
      </Button>
      <Button>Nested private 776</Button>
    </>,
  )

  const [outer] = page.container.querySelectorAll("button")

  if (!outer) {
    throw new Error("the button did not render")
  }

  // Chromium 153 gives this name.
  expect((await readChromiumText(outer)).name).toBe(
    "Outer named",
  )

  const bridge = page.bridge()

  expect(
    readEntries(bridge)
      .filter((entry) => entry.component === "Button")
      .map(({ isNameWithheld, label }) => [
        label,
        isNameWithheld === true,
      ]),
  ).toEqual([
    ["Outer named", false],
    ["", true],
  ])

  expect(
    await readEveryOutput(bridge, ["Outer named"]),
  ).not.toMatch(/776/)

  await page.unmount()
})

test("a naming attribute inside a stock secret error neither blanks unrelated text nor hides the text it labels", async () => {
  // Naming attributes on elements that take no name, as a page can
  // render them: spread, since the markup itself is what is tested.
  const refreshLabel = { "aria-label": "Refresh" }

  const formattingLabel = { "aria-label": "Formatting" }

  const page = await renderForAgent(
    <>
      <Field
        error={
          <>
            Code <span {...refreshLabel} />
            <strong {...formattingLabel}>Birch 6561</strong>{" "}
            expired
          </>
        }
        label="Access code"
      >
        <input defaultValue="" type="password" />
      </Field>
      <Button>Refresh</Button>
      <Checkbox
        description="Use Refresh to reload"
        label="Reload"
      />
      <Button>Birch 6561</Button>
      <Button>Code Birch 6561 expired</Button>
    </>,
  )

  const bridge = page.bridge()

  const entries = readEntries(bridge)

  expect(
    entries
      .filter((entry) => entry.component === "Button")
      .map(({ isNameWithheld, label }) => [
        label,
        isNameWithheld === true,
      ]),
  ).toEqual([
    ["Refresh", false],
    ["", true],
    ["", true],
  ])

  expect(
    entries.find((entry) => entry.label === "Reload"),
  ).toMatchObject({ description: "Use Refresh to reload" })

  expect(
    await readEveryOutput(bridge, ["Birch", "Code"]),
  ).not.toMatch(/6561/)

  await page.unmount()
})
