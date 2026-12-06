/**
 * Every stock component that registers with the agent bridge names
 * itself, its choices, and its places from its own sources: no name is
 * withheld for pointing at text outside its control. The agent bridge
 * uses no other source (see "Own sources only" in the agent bridge
 * design), so a stock component that needed one would lose its name.
 */

import { expect, test } from "vitest"

import { Accordion } from "./Accordion/Accordion.tsx"
import {
  readEntries,
  renderForAgent,
} from "./agentBridge.testHelpers.tsx"
import { Button } from "./Button/Button.tsx"
import { ButtonLink } from "./ButtonLink/ButtonLink.tsx"
import { Checkbox } from "./Checkbox/Checkbox.tsx"
import { Field } from "./Field/Field.tsx"
import { IconButton } from "./IconButton/IconButton.tsx"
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
    ["Slider", "Volume"],
    ["Switch", "Mute"],
    ["Checkbox", "Digest"],
    ["Button", "Save"],
    ["IconButton", "Refresh"],
    ["TextLink", "Settings page"],
    ["ButtonLink", "Start"],
    ["UnstyledLink", "Home"],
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

  expect(
    entries.find((entry) => entry.label === "Project name"),
  ).toMatchObject({
    description: "Shown on invoices",
    error: "Required",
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
