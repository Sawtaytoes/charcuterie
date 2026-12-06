/**
 * What an agent sees of `Field` under a provider: a native text or
 * number control is one entry, named by the field's string label,
 * with the field's error and description; any other child registers
 * itself or nothing. `Field`'s behavior for a person is Gherkin
 * (`field.feature`); this file covers only the bridge's registration.
 */

import { act, useState } from "react"
import { expect, test } from "vitest"

import {
  findEntry,
  readEntries,
  readEveryOutput,
  renderForAgent,
} from "../agentBridge.testHelpers.tsx"
import { Button } from "../Button/Button.tsx"
import {
  expectAgentNamesUnique,
  expectAgentReadable,
} from "../testing/agent/index.ts"
import { Field } from "./Field.tsx"

const ProjectName = () => {
  const [name, setName] = useState("Atlas")

  return (
    <Field
      description="Shown on invoices"
      error={name === "" ? "Required" : undefined}
      label="Project name"
    >
      <input
        onChange={(event) => setName(event.target.value)}
        value={name}
      />
    </Field>
  )
}

test("a text field is one text entry, named by its label, with its value, description, and error", async () => {
  const page = await renderForAgent(<ProjectName />)

  const bridge = page.bridge()

  expectAgentReadable(bridge, {
    actions: ["setValue", "clear"],
    kind: "text",
    label: "Project name",
  })

  expect(findEntry(bridge, "Project name")).toEqual({
    actions: ["setValue", "clear"],
    component: "Field",
    description: "Shown on invoices",
    kind: "text",
    label: "Project name",
    ref: expect.any(String),
    value: "Atlas",
  })

  const input = page.canvas.getByRole("textbox", {
    name: "Project name",
  })

  await act(async () => {
    const setValue = Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )?.set

    setValue?.call(input, "")

    input.dispatchEvent(
      new Event("input", { bubbles: true }),
    )
  })

  expect(findEntry(bridge, "Project name")).toMatchObject({
    error: "Required",
    value: "",
  })

  await expectAgentNamesUnique(bridge)

  await page.unmount()
})

test("a number field is one number entry with its range; a textarea is a text entry", async () => {
  const page = await renderForAgent(
    <>
      <Field label="Retention days">
        <input
          defaultValue={30}
          max={90}
          min={1}
          type="number"
        />
      </Field>
      <Field label="Notes">
        <textarea defaultValue="Bring snacks" />
      </Field>
    </>,
  )

  const bridge = page.bridge()

  expect(findEntry(bridge, "Retention days")).toMatchObject(
    {
      kind: "number",
      max: 90,
      min: 1,
      value: 30,
    },
  )

  expect(findEntry(bridge, "Notes")).toMatchObject({
    kind: "text",
    value: "Bring snacks",
  })

  await page.unmount()
})

test("a label that is not a string is the control's name, with hidden text removed", async () => {
  const page = await renderForAgent(
    <Field
      label={
        <>
          Billing email{" "}
          <span data-agent-hidden>acct 7731</span>
        </>
      }
    >
      <input defaultValue="ops@example.com" type="email" />
    </Field>,
  )

  const bridge = page.bridge()

  expect(findEntry(bridge, "Billing email")).toMatchObject({
    kind: "text",
    value: "ops@example.com",
  })

  expect(
    await readEveryOutput(bridge, [
      "Billing email",
      "7731",
    ]),
  ).not.toMatch(/7731/)

  await page.unmount()
})

test("a password field is secret: its value is redacted, and its error is a fact without its text", async () => {
  const page = await renderForAgent(
    <Field
      description="At least 12 characters"
      error="hunter2 is too short"
      label="Password"
    >
      <input defaultValue="hunter2" type="password" />
    </Field>,
  )

  const bridge = page.bridge()

  const entry = findEntry(bridge, "Password")

  expect(entry).toMatchObject({
    hasError: true,
    isSecret: true,
    value: "[redacted]",
  })

  expect(entry).not.toHaveProperty("error")

  expect(entry).not.toHaveProperty("description")

  expect(
    await readEveryOutput(bridge, ["Password", "hunter2"]),
  ).not.toMatch(/hunter2|too short|12 characters/)

  await page.unmount()
})

test("around a child that is not a native text control, a field registers nothing of its own", async () => {
  const page = await renderForAgent(
    <>
      <Field label="Agree">
        <input type="checkbox" />
      </Field>
      <Field label="Picked">
        <Button>Choose</Button>
      </Field>
    </>,
  )

  // The button registers itself; the checkbox input is not a Field
  // text control, so nothing names "Agree".
  expect(
    readEntries(page.bridge()).map(
      ({ component, label }) => [component, label],
    ),
  ).toEqual([["Button", "Picked"]])

  await page.unmount()
})

test("hidden: a field is left out; read-denied: too", async () => {
  const hidden = await renderForAgent(
    <ProjectName />,
    "hidden",
  )

  expect(readEntries(hidden.bridge())).toEqual([])

  await hidden.unmount()

  const page = await renderForAgent(<ProjectName />)

  expect(
    readEntries(
      page.bridge({
        canRead: ({ label }) => label !== "Project name",
      }),
    ),
  ).toEqual([])

  await page.unmount()
})
