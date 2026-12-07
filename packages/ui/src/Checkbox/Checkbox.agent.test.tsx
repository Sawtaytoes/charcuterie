/**
 * What an agent sees of `Checkbox` and `Switch` under a provider: one
 * `checkbox` entry each, read from the element.
 */

import { act } from "react"
import { expect, test } from "vitest"

import {
  findEntry,
  readEntries,
  readEveryOutput,
  renderForAgent,
} from "../agentBridge.testHelpers.tsx"
import { Switch } from "../Switch/Switch.tsx"
import {
  expectAgentNamesUnique,
  expectAgentReadable,
} from "../testing/agent/index.ts"
import { Checkbox } from "./Checkbox.tsx"

test("a checkbox is one checkbox entry: its value is the box's, and its description is its hint", async () => {
  const page = await renderForAgent(
    <Checkbox
      description={
        <>
          Sent daily{" "}
          <span data-agent-hidden>to ops-7731</span>
        </>
      }
      isChecked
      label="Email me"
    />,
  )

  const bridge = page.bridge()

  expectAgentReadable(bridge, {
    actions: ["setChecked", "toggle"],
    kind: "checkbox",
    label: "Email me",
  })

  expect(findEntry(bridge, "Email me")).toMatchObject({
    component: "Checkbox",
    description: "Sent daily",
    value: true,
  })

  await act(async () => {
    page.canvas
      .getByRole("checkbox", { name: "Email me" })
      .click()
  })

  expect(findEntry(bridge, "Email me").value).toBe(false)

  expect(
    await readEveryOutput(bridge, ["Email me", "ops-7731"]),
  ).not.toMatch(/7731/)

  await expectAgentNamesUnique(bridge)

  await page.unmount()
})

test("a read-only or disabled checkbox offers no verbs", async () => {
  const page = await renderForAgent(
    <>
      <Checkbox isReadOnly label="Locked" />
      <Checkbox isDisabled label="Off" />
    </>,
  )

  const bridge = page.bridge()

  expect(findEntry(bridge, "Locked")).toMatchObject({
    actions: [],
    isReadOnly: true,
  })

  expect(findEntry(bridge, "Off")).toMatchObject({
    actions: [],
    isDisabled: true,
  })

  await page.unmount()
})

test("a switch is one checkbox entry: its value is its aria-checked", async () => {
  const page = await renderForAgent(
    <>
      <Switch label="Pause notifications" />
      <Switch isReadOnly label="Locked" />
    </>,
  )

  const bridge = page.bridge()

  expect(findEntry(bridge, "Pause notifications")).toEqual({
    actions: ["setChecked", "toggle"],
    component: "Switch",
    kind: "checkbox",
    label: "Pause notifications",
    ref: expect.any(String),
    value: false,
  })

  await act(async () => {
    page.canvas
      .getByRole("switch", { name: "Pause notifications" })
      .click()
  })

  expect(
    findEntry(bridge, "Pause notifications").value,
  ).toBe(true)

  expect(findEntry(bridge, "Locked")).toMatchObject({
    actions: [],
    isReadOnly: true,
  })

  await page.unmount()
})

test("secret: a checkbox's value is redacted, and its hint is not shown", async () => {
  const page = await renderForAgent(
    <Checkbox
      description="Vault"
      isChecked
      label="Unlock"
    />,
    "secret",
  )

  const bridge = page.bridge()

  expect(readEntries(bridge)).toMatchObject([
    {
      isSecret: true,
      label: "Unlock",
      value: "[redacted]",
    },
  ])

  expect(findEntry(bridge, "Unlock")).not.toHaveProperty(
    "description",
  )

  await page.unmount()
})
