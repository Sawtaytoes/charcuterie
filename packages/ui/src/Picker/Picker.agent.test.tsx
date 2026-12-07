/**
 * What an agent sees of `Picker` and `CatalogPicker` under a provider
 * until phase 5c registers them: nothing. Each trigger's name says the
 * chosen value, which only the picker itself may report, under its
 * choice policy, so the trigger is not a `button` entry. A person sees
 * and hears the same trigger. Their behavior for a person is covered
 * by their own tests; this file covers only the bridge.
 */

import { expect, test } from "vitest"

import {
  readEntries,
  readEveryOutput,
  renderForAgent,
} from "../agentBridge.testHelpers.tsx"
import { Button } from "../Button/Button.tsx"
import { CatalogPicker } from "../CatalogPicker/CatalogPicker.tsx"
import { Picker } from "./Picker.tsx"

// Invented. Each chosen label is one an output must never spell.
const PICKERS = (
  <>
    <Picker
      label="Region"
      onChange={() => undefined}
      options={[
        { label: "Harbor Atlas 7731", value: "atlas" },
        { label: "Beta", value: "beta" },
      ]}
      value="atlas"
    />
    <CatalogPicker
      groups={[{ id: "one", label: "Provider One" }]}
      items={[
        {
          groupId: "one",
          label: "Quartz Model 4410",
          value: "quartz",
        },
      ]}
      label="Model"
      onChange={() => undefined}
      placeholder="Pick one"
      value="quartz"
    />
    <Button>Save</Button>
  </>
)

const CHOSEN = /7731|4410|Harbor|Quartz/

test("with a provider, neither picker's trigger registers, and each keeps its accessible name", async () => {
  const page = await renderForAgent(PICKERS)

  // The plain button beside them registers, so the provider reads.
  expect(
    readEntries(page.bridge()).map(
      ({ component, kind, label }) => [
        component,
        kind,
        label,
      ],
    ),
  ).toEqual([["Button", "button", "Save"]])

  expect(
    page.canvas.getByRole("button", {
      name: "Region: Harbor Atlas 7731",
    }),
  ).toBeTruthy()

  expect(
    page.canvas.getByRole("button", {
      name: /^Model: Quartz Model 4410/,
    }),
  ).toBeTruthy()

  await page.unmount()
})

test("inside a secret region, no output spells either picker's chosen label", async () => {
  const page = await renderForAgent(PICKERS, "secret")

  const bridge = page.bridge()

  expect(readEntries(bridge)).toMatchObject([
    { component: "Button", isSecret: true },
  ])

  expect(
    await readEveryOutput(bridge, [
      "Region",
      "Model",
      "Harbor Atlas 7731",
      "Quartz Model 4410",
      "Save",
    ]),
  ).not.toMatch(CHOSEN)

  await page.unmount()
})
