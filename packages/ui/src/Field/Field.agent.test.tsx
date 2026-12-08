/**
 * What an agent sees of `Field` under a provider: a native text or
 * number control is one entry, named by its accessible name as the
 * page shows it,
 * with the field's error and description; around any other child, the
 * field registers nothing. `Field`'s behavior for a person is Gherkin
 * (`field.feature`); this file covers only the bridge's registration.
 */

import { AgentRegion } from "@charcuterie/logic/agent/react"
import { act, useState } from "react"
import { expect, test } from "vitest"

import {
  findEntry,
  readEntries,
  readEveryOutput,
  renderForAgent,
} from "../agentBridge.testHelpers.tsx"
import { Button } from "../Button/Button.tsx"
import { Card } from "../Card/Card.tsx"
import { CatalogPicker } from "../CatalogPicker/CatalogPicker.tsx"
import { Picker } from "../Picker/Picker.tsx"
import { Slider } from "../Slider/Slider.tsx"
import { Switch } from "../Switch/Switch.tsx"
import { Tabs } from "../Tabs/Tabs.tsx"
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

test("hidden: a field is left out; read-denied: too; a visible, readable field beside each registers", async () => {
  const kept = (
    <Field label="Kept name">
      <input defaultValue="Kept" />
    </Field>
  )

  const hidden = await renderForAgent(
    <>
      <AgentRegion isHidden>
        <ProjectName />
      </AgentRegion>
      {kept}
    </>,
  )

  expect(
    readEntries(hidden.bridge()).map(({ label }) => label),
  ).toEqual(["Kept name"])

  await hidden.unmount()

  const page = await renderForAgent(
    <>
      <ProjectName />
      {kept}
    </>,
  )

  expect(
    readEntries(
      page.bridge({
        canRead: ({ label }) => label !== "Project name",
      }),
    ).map(({ label }) => label),
  ).toEqual(["Kept name"])

  await page.unmount()
})

test("the kind is the type the input renders: the child's own, or the field's whenever the field is given one, even undefined", async () => {
  const page = await renderForAgent(
    <>
      <Field label="Own number">
        <input defaultValue="7" type="number" />
      </Field>
      <Field label="Undefined over number" type={undefined}>
        <input defaultValue="7" type="number" />
      </Field>
      <Field
        label="Undefined over checkbox"
        type={undefined}
      >
        <input type="checkbox" />
      </Field>
      <Field label="Number over text" type="number">
        <input defaultValue="7" />
      </Field>
      {/* A type HTML does not know, empty included, renders text, and a
          type in any case is that type. */}
      <Field label="Empty over number" type="">
        <input defaultValue="7" type="number" />
      </Field>
      <Field label="Invalid over checkbox" type="invalid">
        <input defaultValue="7" type="checkbox" />
      </Field>
      <Field label="Own empty">
        <input defaultValue="7" type="" />
      </Field>
      <Field label="Own invalid">
        <input defaultValue="7" type="invalid" />
      </Field>
      <Field label="Own upper case">
        <input defaultValue="7" type="NUMBER" />
      </Field>
      {/* HTML folds ASCII letters only: a Kelvin sign is no `k`. */}
      <Field label="Kelvin checkbox">
        <input defaultValue="7" type={"chec\u212Abox"} />
      </Field>
      <Field label="Kelvin week">
        <input defaultValue="7" type={"wee\u212A"} />
      </Field>
    </>,
  )

  const inputs = page.container.querySelectorAll("input")

  // What React rendered: the field's `type` key wins, even undefined.
  expect([...inputs].map((input) => input.type)).toEqual([
    "number",
    "text",
    "text",
    "number",
    "text",
    "text",
    "text",
    "text",
    "number",
    "text",
    "text",
  ])

  expect(
    readEntries(page.bridge()).map(
      ({ kind, label, value }) => [label, kind, value],
    ),
  ).toEqual([
    ["Own number", "number", 7],
    ["Undefined over number", "text", "7"],
    ["Undefined over checkbox", "text", ""],
    ["Number over text", "number", 7],
    ["Empty over number", "text", "7"],
    ["Invalid over checkbox", "text", "7"],
    ["Own empty", "text", "7"],
    ["Own invalid", "text", "7"],
    ["Own upper case", "number", 7],
    ["Kelvin checkbox", "text", "7"],
    ["Kelvin week", "text", "7"],
  ])

  await page.unmount()
})

test("a label the page hides does not name the field, and a blank label with an aria-labelledby outside the field withholds its name", async () => {
  const page = await renderForAgent(
    <>
      <span id="search-terms-name">Search terms</span>
      <Field label="">
        <input
          aria-labelledby="search-terms-name"
          defaultValue="atlas"
        />
      </Field>
      <Field label="Hidden caption">
        <input defaultValue="Atlas" />
      </Field>
      <Field label="Shown caption">
        <input defaultValue="Shown" />
      </Field>
    </>,
  )

  const hiddenLabel = page.canvas
    .getByText("Hidden caption")
    .closest("label")

  if (!hiddenLabel) {
    throw new Error("The field rendered no label")
  }

  hiddenLabel.style.display = "none"

  const bridge = page.bridge()

  // As a person and a screen reader find each control.
  expect(
    page.canvas.getByRole("textbox", {
      name: "Search terms",
    }),
  ).toBeTruthy()

  // The text outside the field is not its own, so the agent has no
  // name for it, and is told so.
  expect(
    readEntries(bridge).map(
      ({ isNameWithheld, label, value }) => [
        label,
        value,
        isNameWithheld === true,
      ],
    ),
  ).toEqual([
    ["", "atlas", true],
    ["", "Atlas", false],
    ["Shown caption", "Shown", false],
  ])

  expect(
    await readEveryOutput(bridge, [
      "Hidden caption",
      "Search terms",
      "Shown caption",
    ]),
  ).not.toMatch(/Hidden caption|Search terms/)

  await page.unmount()
})

/** Gives `element` an id, if it has none, and returns it. */
const toId = (element: HTMLElement, id: string) => {
  if (!element.id) {
    element.id = id
  }

  return element.id
}

test("a name that points at a picker's trigger is withheld whole: a field labelled by two triggers in a secret region, or by one in plain sight, has no name", async () => {
  const page = await renderForAgent(
    <>
      <AgentRegion isSecret>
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
      </AgentRegion>
      <Field label="Details">
        <input defaultValue="note" />
      </Field>
      <Picker
        label="Size"
        onChange={() => undefined}
        options={[{ label: "Large 0042", value: "large" }]}
        value="large"
      />
      <Field label="Fallback size">
        <input defaultValue="wide" />
      </Field>
    </>,
  )

  const [details, size] =
    page.canvas.getAllByRole("textbox")

  if (!details || !size) {
    throw new Error("The fields rendered no inputs")
  }

  details.setAttribute(
    "aria-labelledby",
    [
      toId(
        page.canvas.getByRole("button", {
          name: "Region: Harbor Atlas 7731",
        }),
        "region-trigger",
      ),
      toId(
        page.canvas.getByRole("button", {
          name: /^Model: Quartz Model 4410/,
        }),
        "model-trigger",
      ),
    ].join(" "),
  )

  size.setAttribute(
    "aria-labelledby",
    toId(
      page.canvas.getByRole("button", { name: /^Size:/ }),
      "size-trigger",
    ),
  )

  // A person's screen reader names the field by both choices.
  expect(
    page.canvas.getByRole("textbox", {
      name: /Harbor Atlas 7731/,
    }),
  ).toBe(details)

  const bridge = page.bridge()

  const entries = readEntries(bridge)

  // Since phase 5c, each picker is an entry of its own, named by its
  // own label; its chosen value is its value, not part of a name.
  expect(
    entries.map(({ component, isSecret, label }) => [
      component,
      label,
      isSecret === true,
    ]),
  ).toEqual([
    ["Picker", "Region", true],
    ["CatalogPicker", "Model", true],
    ["Field", "", false],
    ["Picker", "Size", false],
    ["Field", "", false],
  ])

  const fields = entries.filter(
    ({ component }) => component === "Field",
  )

  // Withheld whole: never the field's own label in its place.
  expect(fields[0]?.label).toBe("")

  expect(fields[0]?.isNameWithheld).toBe(true)

  // A trigger in plain sight is not the field's own either.
  expect(fields[1]?.label).toBe("")

  expect(fields[1]?.isNameWithheld).toBe(true)

  // The plain picker's own choice is its own to show; no field says it.
  expect(JSON.stringify(fields)).not.toMatch(/Large 0042/)

  const outputs = await readEveryOutput(bridge, [
    "Details",
    "Region",
    "Model",
    "Size",
  ])

  expect(outputs).not.toMatch(/7731|4410|Harbor|Quartz/)

  await page.unmount()
})

test("a name that borrows a secret field's error or description is withheld whole: the field's own, and another field's", async () => {
  const page = await renderForAgent(
    <>
      <Field label="Other notes">
        <input defaultValue="note" />
      </Field>
      <Field
        description="Ends in 5150"
        error="Code 5150 expired"
        label="Access code"
      >
        <input defaultValue="9" type="password" />
      </Field>
    </>,
  )

  const [other, pin] =
    page.container.querySelectorAll("input")

  const [descriptionId, errorId] = (
    pin?.getAttribute("aria-describedby") ?? ""
  ).split(" ")

  if (!other || !pin || !descriptionId || !errorId) {
    throw new Error("The fields rendered no parts")
  }

  pin.setAttribute(
    "aria-labelledby",
    `${errorId} ${descriptionId}`,
  )

  other.setAttribute("aria-labelledby", errorId)

  // A person's screen reader names the other field by the error.
  expect(
    page.canvas.getByRole("textbox", {
      name: "Code 5150 expired",
    }),
  ).toBe(other)

  const bridge = page.bridge()

  expect(
    readEntries(bridge).map(
      ({ isNameWithheld, isSecret, label }) => [
        label,
        isSecret === true,
        isNameWithheld === true,
      ],
    ),
  ).toEqual([
    ["", false, true],
    ["", true, true],
  ])

  expect(
    await readEveryOutput(bridge, [
      "Other notes",
      "Access code",
      "Code",
    ]),
  ).not.toMatch(/5150/)

  await page.unmount()
})

test("a one-character secret, typed and then cleared, never blanks a field its visible label names", async () => {
  const page = await renderForAgent(
    <>
      <Field label="Name">
        <input defaultValue="Atlas" />
      </Field>
      <Field label="PIN">
        <input defaultValue="" type="password" />
      </Field>
    </>,
  )

  const pin =
    page.container.querySelector<HTMLInputElement>(
      'input[type="password"]',
    )

  if (!pin) {
    throw new Error("The field rendered no input")
  }

  const bridge = page.bridge()

  const readLabels = () =>
    readEntries(bridge).map(({ label }) => label)

  expect(readLabels()).toEqual(["Name", "PIN"])

  pin.value = "a"

  expect(readLabels()).toEqual(["Name", "PIN"])

  pin.value = ""

  expect(readLabels()).toEqual(["Name", "PIN"])

  await page.unmount()
})

test("inside a secret region, a field labelled by a picker trigger beside it is withheld whole, never named by the chosen value or its own label", async () => {
  const page = await renderForAgent(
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
      <Field label="Details">
        <input defaultValue="note" />
      </Field>
    </>,
    "secret",
  )

  const details = page.canvas.getByRole("textbox")

  details.setAttribute(
    "aria-labelledby",
    toId(
      page.canvas.getByRole("button", {
        name: "Region: Harbor Atlas 7731",
      }),
      "region-trigger",
    ),
  )

  // A person's screen reader names the field by the choice.
  expect(
    page.canvas.getByRole("textbox", {
      name: "Region: Harbor Atlas 7731",
    }),
  ).toBe(details)

  const bridge = page.bridge()

  // The picker is an entry of its own, named by its own label.
  expect(
    readEntries(bridge).map(({ isSecret, label }) => [
      label,
      isSecret === true,
    ]),
  ).toEqual([
    ["Region", true],
    ["", true],
  ])

  expect(
    await readEveryOutput(bridge, [
      "Details",
      "Region",
      "Harbor",
    ]),
  ).not.toMatch(/7731|Harbor/)

  await page.unmount()
})

test("a field labelled by a stock card around a picker in a secret region is withheld whole, and one labelled by the card and its trigger too, on every read", async () => {
  const page = await renderForAgent(
    <AgentRegion isSecret>
      <Card heading="Shipping" id="shipping-card">
        <Picker
          label="Region"
          onChange={() => undefined}
          options={[
            { label: "Harbor Atlas 7731", value: "atlas" },
            { label: "Beta", value: "beta" },
          ]}
          value="atlas"
        />
        <Field label="Details">
          <input defaultValue="note" />
        </Field>
        <Field label="Overlap">
          <input defaultValue="note" />
        </Field>
      </Card>
    </AgentRegion>,
  )

  const [details, overlap] =
    page.canvas.getAllByRole("textbox")

  if (!details || !overlap) {
    throw new Error("The fields rendered no inputs")
  }

  details.setAttribute("aria-labelledby", "shipping-card")

  overlap.setAttribute(
    "aria-labelledby",
    [
      "shipping-card",
      toId(
        page.canvas.getByRole("button", {
          name: "Region: Harbor Atlas 7731",
        }),
        "shipping-trigger",
      ),
    ].join(" "),
  )

  const bridge = page.bridge()

  const readNames = () =>
    readEntries(bridge).map(
      ({ isNameWithheld, isSecret, label }) => [
        label,
        isSecret === true,
        isNameWithheld === true,
      ],
    )

  // A page that does not change reads whole every time.
  for (let index = 0; index < 3; index += 1) {
    // The picker is an entry of its own, named by its own label.
    expect(readNames()).toEqual([
      ["Region", true, false],
      ["", true, true],
      ["", true, true],
    ])
  }

  expect(
    await readEveryOutput(bridge, [
      "Details",
      "Overlap",
      "Shipping",
      "Region",
      "Harbor",
    ]),
  ).not.toMatch(/7731|Harbor|Shipping/)

  await page.unmount()
})

test("a field labelled by a stock card in a panel of tabs whose value no output shows is withheld whole", async () => {
  const page = await renderForAgent(
    <Tabs
      activeKey="private-record"
      label="Folders"
      tabs={[
        {
          content: <p>Open items</p>,
          key: "open",
          label: "Open",
        },
        {
          content: (
            <Card heading="Record 6020" id="record-card">
              <Field label="Notes">
                <input defaultValue="note" />
              </Field>
            </Card>
          ),
          key: "private-record",
          label: (
            <span data-agent-hidden>private-record</span>
          ),
        },
      ]}
    />,
  )

  page.canvas
    .getByRole("textbox")
    .setAttribute("aria-labelledby", "record-card")

  const bridge = page.bridge()

  expect(
    readEntries(bridge)
      .filter(({ component }) => component === "Field")
      .map(({ isNameWithheld, label }) => [
        label,
        isNameWithheld === true,
      ]),
  ).toEqual([["", true]])

  expect(
    await readEveryOutput(bridge, [
      "Folders",
      "Notes",
      "Record",
    ]),
  ).not.toMatch(/6020|private-record/)

  await page.unmount()
})

test("canRead sees a tab's whole name as the place, and an exact deny on it leaves out what its panel holds, while output shows the name without its secret text", async () => {
  const page = await renderForAgent(
    <Tabs
      label="Areas"
      tabs={[
        {
          content: (
            <Field label="Gate code">
              <input defaultValue="open" />
            </Field>
          ),
          key: "restricted",
          label: (
            <>
              Restricted <span data-agent-secret>Zone</span>
            </>
          ),
        },
      ]}
    />,
  )

  const places: string[] = []

  const denied = page.bridge({
    canRead: ({ place }) => {
      places.push(place)

      return place !== "Restricted Zone"
    },
  })

  expect(
    readEntries(denied).map(({ label }) => label),
  ).toEqual(["Areas"])

  expect(places).toContain("Restricted Zone")

  expect(places).not.toContain("Restricted")

  expect(
    await page.bridge().query({ within: "Gate code" }),
  ).toMatchObject([
    { label: "Gate code", place: "Restricted" },
  ])

  expect(
    await readEveryOutput(page.bridge(), [
      "Areas",
      "Gate code",
      "Restricted",
    ]),
  ).not.toMatch(/Zone/)

  await page.unmount()
})

test("a slider and a switch keep the names their own labels give them, inside a secret region too, and a plain aria-labelledby withholds a field's name", async () => {
  const page = await renderForAgent(
    <>
      <AgentRegion isSecret>
        <Slider
          label="Volume"
          onChange={() => undefined}
          value={4}
        />
        <Switch label="Mute" />
      </AgentRegion>
      <Slider
        label="Balance"
        onChange={() => undefined}
        value={2}
      />
      <Switch label="Loop" />
      <span id="plain-name">Search terms</span>
      <Field label="">
        <input
          aria-labelledby="plain-name"
          defaultValue="atlas"
        />
      </Field>
    </>,
  )

  expect(
    readEntries(page.bridge()).map(
      ({ isNameWithheld, isSecret, label }) => [
        label,
        isSecret === true,
        isNameWithheld === true,
      ],
    ),
  ).toEqual([
    ["Volume", true, false],
    ["Mute", true, false],
    ["Balance", false, false],
    ["Loop", false, false],
    ["", false, true],
  ])

  await page.unmount()
})
