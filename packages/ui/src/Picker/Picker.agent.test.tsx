/**
 * What an agent sees of `Picker` under a provider: one `singlePicker`
 * entry, owned by its caller and anchored on the trigger, named by its
 * `label`. Its value is the caller's `value`. Its choices are the
 * options the open list renders, each named by its own element; while
 * the list is closed, its one choice is the chosen option, named by the
 * text the trigger shows. The trigger's own name says the chosen value,
 * so it never names the entry. Its behavior for a person is covered by
 * `Picker.test.tsx`; this file covers only the bridge.
 */

import {
  AgentCompositeScope,
  readAgentName,
} from "@charcuterie/logic/agent/react"
import type { ReactNode } from "react"
import { act, createElement, useState } from "react"
import { userEvent, within } from "storybook/test"
import { expect, test } from "vitest"

import {
  expectHiddenChoiceWithheld,
  findEntry,
  HIDDEN_KEY_NAMES,
  readEntries,
  readEveryOutput,
  renderForAgent,
} from "../agentBridge.testHelpers.tsx"
import { Button } from "../Button/Button.tsx"
import { readChromiumText } from "../chromiumName.testHelpers.ts"
import { Field } from "../Field/Field.tsx"
import { PickerListbox } from "../Listbox/Listbox.tsx"
import {
  describePicker,
  readPickerAgentLink,
} from "../pickerAgent.ts"
import {
  expectAgentNamesUnique,
  expectAgentReadable,
} from "../testing/agent/index.ts"
import type { PickerOption } from "./Picker.tsx"
import { Picker } from "./Picker.tsx"

// Invented. The chosen label is one a secret output must never spell.
const REGIONS: readonly PickerOption[] = [
  { label: "Harbor Atlas 7731", value: "atlas" },
  { label: "Beta", value: "beta" },
  { label: "Gamma", value: "gamma" },
]

const CHOSEN = {
  label: "Harbor Atlas 7731",
  value: "atlas",
}

const EVERY_CHOICE = [
  CHOSEN,
  { label: "Beta", value: "beta" },
  { label: "Gamma", value: "gamma" },
]

/** A parent that accepts each choice, or ignores it. */
const Region = ({
  isAccepting = true,
  isDisabled = false,
  options = REGIONS,
  value: initialValue = "atlas",
}: {
  isAccepting?: boolean
  isDisabled?: boolean
  options?: readonly PickerOption[]
  value?: string
}) => {
  const [value, setValue] = useState(initialValue)

  return (
    <Picker
      isDisabled={isDisabled}
      label="Region"
      onChange={(next) => {
        if (isAccepting) {
          setValue(next)
        }
      }}
      options={options}
      value={value}
    />
  )
}

const PAGE = (
  <>
    <Region />
    <Button>Save</Button>
  </>
)

const body = within(document.body)

/** Opens the picker by a person's click, and returns its list. */
const openList = async (trigger: HTMLElement) => {
  await act(async () => {
    await userEvent.click(trigger)
  })

  return body.findByRole("listbox")
}

const closeList = async () => {
  await act(async () => {
    await userEvent.keyboard("{Escape}")
  })

  expect(body.queryByRole("listbox")).toBeNull()
}

const findTrigger = (canvas: ReturnType<typeof within>) =>
  canvas.getByRole("button", { name: /^Region:/ })

/** Each option's own name in Chromium's accessibility tree. */
const readChromiumOptions = async (listbox: HTMLElement) =>
  Promise.all(
    within(listbox)
      .getAllByRole("option")
      .map(async (option) => ({
        label: (await readChromiumText(option)).name,
        value: "",
      })),
  )

test("a closed picker is one singlePicker entry, named by its label, with the caller's value and the chosen choice the trigger shows", async () => {
  const page = await renderForAgent(PAGE)

  const bridge = page.bridge()

  expectAgentReadable(bridge, {
    actions: ["setValue"],
    kind: "singlePicker",
    label: "Region",
  })

  expect(findEntry(bridge, "Region")).toEqual({
    actions: ["setValue"],
    choices: [CHOSEN],
    component: "Picker",
    kind: "singlePicker",
    label: "Region",
    ref: expect.any(String),
    value: "atlas",
  })

  // One entry for the picker: its trigger is not a button of its own.
  expect(
    readEntries(bridge).map(({ component, label }) => [
      component,
      label,
    ]),
  ).toEqual([
    ["Picker", "Region"],
    ["Button", "Save"],
  ])

  await expectAgentNamesUnique(bridge)

  // Chromium names the trigger "<label>: <chosen>": the entry's name is
  // the stable start of it, and the chosen choice is the rest.
  const { name } = await readChromiumText(
    findTrigger(page.canvas),
  )

  expect(name).toBe(`Region: ${CHOSEN.label}`)

  await page.unmount()
})

test("an open picker's choices are its rendered options, each named as Chromium names it; closed again, only the chosen one", async () => {
  const page = await renderForAgent(PAGE)

  const bridge = page.bridge()

  const listbox = await openList(findTrigger(page.canvas))

  const open = findEntry(bridge, "Region")

  expect(open).toMatchObject({
    choices: EVERY_CHOICE,
    value: "atlas",
  })

  expect(
    (await readChromiumOptions(listbox)).map(
      ({ label }) => label,
    ),
  ).toEqual(EVERY_CHOICE.map(({ label }) => label))

  await expectAgentNamesUnique(bridge)

  await closeList()

  expect(findEntry(bridge, "Region")).toMatchObject({
    choices: [CHOSEN],
    value: "atlas",
  })

  await page.unmount()
})

test.each([
  {
    expected: "atlas",
    isAccepting: false,
    parent: "ignores",
  },
  {
    expected: "beta",
    isAccepting: true,
    parent: "accepts",
  },
])(
  "the value is the one the caller accepted: a parent that $parent a choice reads $expected",
  async ({ expected, isAccepting }) => {
    const page = await renderForAgent(
      <Region isAccepting={isAccepting} />,
    )

    const bridge = page.bridge()

    const listbox = await openList(findTrigger(page.canvas))

    await act(async () => {
      await userEvent.click(
        within(listbox).getByRole("option", {
          name: "Beta",
        }),
      )
    })

    const entry = findEntry(bridge, "Region")

    expect(entry.value).toBe(expected)

    expect(entry.choices).toEqual(
      EVERY_CHOICE.filter(
        ({ value }) => value === expected,
      ),
    )

    await page.unmount()
  },
)

test.each([{ state: "closed" }, { state: "open" }])(
  "a static $state page reads the same three times, one pass each",
  async ({ state }) => {
    const page = await renderForAgent(PAGE)

    if (state === "open") {
      await openList(findTrigger(page.canvas))
    }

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

    // One policy call for each entry, the picker and the button, on
    // each read: no read was thrown away and read again.
    expect(policyCalls).toBe(3 * 2)

    expect(JSON.stringify(reads[1])).toBe(
      JSON.stringify(reads[0]),
    )

    expect(JSON.stringify(reads[2])).toBe(
      JSON.stringify(reads[0]),
    )

    await page.unmount()
  },
)

const LABELS = [
  "Region",
  ...EVERY_CHOICE.map(({ label }) => label),
  "Save",
]

const CHOSEN_TEXT = /7731|Harbor|Atlas|atlas/

test("inside a secret region, open or closed, the picker's value is redacted, its choices are left out, and no output spells its text", async () => {
  const page = await renderForAgent(PAGE, "secret")

  const bridge = page.bridge()

  const expectSecret = async () => {
    expect(findEntry(bridge, "Region")).toEqual({
      actions: ["setValue"],
      component: "Picker",
      isSecret: true,
      kind: "singlePicker",
      label: "Region",
      ref: expect.any(String),
      value: "[redacted]",
    })

    const outputs = await readEveryOutput(bridge, LABELS)

    expect(outputs).not.toMatch(CHOSEN_TEXT)

    expect(outputs).not.toMatch(/Beta|Gamma/)
  }

  await expectSecret()

  await openList(findTrigger(page.canvas))

  await expectSecret()

  await page.unmount()
})

test("the portaled list anchors its own part: under a hidden mark the trigger is not under, it gives no choices; under a secret mark, it makes the whole entry secret", async () => {
  const page = await renderForAgent(PAGE)

  const bridge = page.bridge()

  const listbox = await openList(findTrigger(page.canvas))

  // The list's portal root, which the trigger does not render under.
  const portal = listbox.parentElement as HTMLElement

  expect(portal.contains(findTrigger(page.canvas))).toBe(
    false,
  )

  portal.setAttribute("data-agent-hidden", "")

  // No member of the hidden list is read; the chosen choice is the
  // trigger's, which is not hidden.
  expect(findEntry(bridge, "Region")).toMatchObject({
    choices: [CHOSEN],
    value: "atlas",
  })

  expect(await readEveryOutput(bridge, LABELS)).not.toMatch(
    /Beta|Gamma/,
  )

  portal.removeAttribute("data-agent-hidden")

  expect(findEntry(bridge, "Region")).toMatchObject({
    choices: EVERY_CHOICE,
  })

  // Last: the engine keeps a secret's text for the entry after its
  // mark is gone, so nothing after this could read it plainly again.
  portal.setAttribute("data-agent-secret", "")

  expect(findEntry(bridge, "Region")).toMatchObject({
    isSecret: true,
    value: "[redacted]",
  })

  expect("choices" in findEntry(bridge, "Region")).toBe(
    false,
  )

  expect(await readEveryOutput(bridge, LABELS)).not.toMatch(
    /Beta|Gamma|7731/,
  )

  await page.unmount()
})

const PRIVATE_OPTIONS: readonly PickerOption[] = [
  {
    label: (
      <span data-agent-hidden="">Private record</span>
    ) as ReactNode,
    value: "private-record",
  },
  { label: "Beta", value: "beta" },
]

test("a chosen option whose text is all hidden is a hidden choice: the value is withheld, open or closed, and nothing spells it", async () => {
  const page = await renderForAgent(
    <Region
      options={PRIVATE_OPTIONS}
      value="private-record"
    />,
  )

  const bridge = page.bridge()

  expect(findEntry(bridge, "Region")).toMatchObject({
    isValueWithheld: true,
  })

  expect("value" in findEntry(bridge, "Region")).toBe(false)

  expect(
    await readEveryOutput(bridge, [
      "Region",
      ...HIDDEN_KEY_NAMES,
    ]),
  ).not.toMatch(/private|record/i)

  await openList(findTrigger(page.canvas))

  await expectHiddenChoiceWithheld(bridge, {
    isSelected: true,
    label: "Region",
    names: ["Region", "Beta"],
    shown: { label: "Beta", value: "beta" },
  })

  await page.unmount()
})

/**
 * A label whose closed root, which no region names, renders one slot:
 * the child assigned to it shows, and the bare text beside it does not.
 */
class ClosedLabel extends HTMLElement {
  constructor() {
    super()

    this.attachShadow({ mode: "closed" }).innerHTML =
      '<slot name="shown"></slot>'
  }
}

if (!customElements.get("closed-label")) {
  customElements.define("closed-label", ClosedLabel)
}

const MIXED_OPTIONS: readonly PickerOption[] = [
  {
    label: createElement(
      "closed-label",
      null,
      createElement("span", { slot: "shown" }, "Slotted"),
      "Non-slotted text",
    ),
    value: "mixed",
  },
  { label: "Beta", value: "beta" },
]

test.each([{ panel: "visible" }, { panel: "hidden" }])(
  "a closed picker in a $panel panel never shows the chosen label's text no slot renders",
  async ({ panel }) => {
    const page = await renderForAgent(
      <div hidden={panel === "hidden"}>
        <Region options={MIXED_OPTIONS} value="mixed" />
      </div>,
    )

    const bridge = page.bridge()

    expect(findEntry(bridge, "Region")).toMatchObject({
      choices: [{ label: "Slotted", value: "mixed" }],
      value: "mixed",
    })

    expect(
      await readEveryOutput(bridge, ["Region", "Slotted"]),
    ).not.toContain("Non-slotted")

    await page.unmount()
  },
)

test("a picker and buttons below the fold, in a content-visibility: auto section that skips its content, give nothing there, as in Chromium: the picker withholds its chosen value, each button's name is empty with hidden text, and an SVG title and a closed details give nothing", async () => {
  const page = await renderForAgent(
    <>
      <div style={{ height: "5000px" }} />
      <section style={{ contentVisibility: "auto" }}>
        <Region />
        <Button>Save draft</Button>
        <Button>
          <svg height="4" width="4">
            <title>Icon title</title>
            <rect height="4" width="4" />
          </svg>{" "}
          Icon action
        </Button>
        <Button>
          <details>
            <summary>Summary</summary>
            Detail text
          </details>{" "}
          Details action
        </Button>
      </section>
    </>,
  )

  // The section decides what it skips once a frame lays it out.
  for (const _ of [1, 2]) {
    await new Promise(requestAnimationFrame)
  }

  const buttons = page.canvas.getAllByRole("button", {
    hidden: true,
  })

  // Skipped: shown to `checkVisibility`, and not once skipped content
  // counts.
  for (const button of buttons) {
    expect([
      button.checkVisibility(),
      button.checkVisibility({
        contentVisibilityAuto: true,
      }),
    ]).toEqual([true, false])
  }

  const bridge = page.bridge()

  // Skipped content is not drawn, so the chosen option's name is
  // hidden text: it is no choice, and the value is withheld. The
  // picker's own label is the app's, not the page's.
  expect(readEntries(bridge)).toEqual([
    {
      actions: ["setValue"],
      component: "Picker",
      isValueWithheld: true,
      kind: "singlePicker",
      label: "Region",
      ref: expect.any(String),
    },
    ...["Save draft", "Icon action", "Details action"].map(
      () => ({
        actions: ["press"],
        component: "Button",
        kind: "button",
        label: "",
        ref: expect.any(String),
      }),
    ),
  ])

  expect(
    await readEveryOutput(bridge, ["Region", "Save draft"]),
  ).not.toMatch(/Icon title|Detail text/)

  // Chromium leaves skipped content out of its tree too.
  for (const button of buttons) {
    expect(readAgentName(button)).toEqual({
      hasHiddenText: true,
      text: "",
    })

    expect((await readChromiumText(button)).name).toBe("")
  }

  await page.unmount()
})

test("a disabled picker is disabled, and offers no action", async () => {
  const page = await renderForAgent(<Region isDisabled />)

  expect(findEntry(page.bridge(), "Region")).toMatchObject({
    actions: [],
    choices: [CHOSEN],
    isDisabled: true,
    value: "atlas",
  })

  await page.unmount()
})

test("hidden: the picker is left out, open or closed; a visible picker beside it registers", async () => {
  const page = await renderForAgent(
    <>
      <div data-agent-hidden="">
        <Region />
      </div>
      <Picker
        label="Size"
        onChange={() => undefined}
        options={[{ label: "Small", value: "small" }]}
        value="small"
      />
    </>,
  )

  const bridge = page.bridge()

  expect(
    readEntries(bridge).map(({ label }) => label),
  ).toEqual(["Size"])

  await openList(findTrigger(page.canvas))

  expect(
    readEntries(bridge).map(({ label }) => label),
  ).toEqual(["Size"])

  expect(await readEveryOutput(bridge, LABELS)).not.toMatch(
    /Region|7731|Beta|Gamma/,
  )

  await page.unmount()
})

test("a list marked both hidden and secret is ignored whole: the visible trigger's entry keeps its value, then and after", async () => {
  const page = await renderForAgent(PAGE)

  const bridge = page.bridge()

  const listbox = await openList(findTrigger(page.canvas))

  const portal = listbox.parentElement as HTMLElement

  portal.setAttribute("data-agent-hidden", "")

  portal.setAttribute("data-agent-secret", "")

  expect(findEntry(bridge, "Region")).toEqual({
    actions: ["setValue"],
    choices: [CHOSEN],
    component: "Picker",
    kind: "singlePicker",
    label: "Region",
    ref: expect.any(String),
    value: "atlas",
  })

  portal.removeAttribute("data-agent-hidden")

  portal.removeAttribute("data-agent-secret")

  // No secret was seeded: the value reads plainly once the marks go.
  expect(findEntry(bridge, "Region")).toMatchObject({
    choices: EVERY_CHOICE,
    value: "atlas",
  })

  await page.unmount()
})

test("an option that leaves the list leaves nothing behind in the picker's link", async () => {
  const link = readPickerAgentLink({})

  const page = await renderForAgent(null)

  const renderList = (options: readonly PickerOption[]) =>
    page.rerender(
      <PickerListbox
        acceptedValue="atlas"
        agentLink={link}
        isVisible
        onDismiss={() => undefined}
        onSelect={() => undefined}
        options={options}
        trigger={<button type="button">Region</button>}
      />,
    )

  await renderList(REGIONS)

  expect([...link.choices.keys()]).toEqual([
    "atlas",
    "beta",
    "gamma",
  ])

  await renderList(
    REGIONS.filter(({ value }) => value !== "beta"),
  )

  expect([...link.choices.keys()].sort()).toEqual([
    "atlas",
    "gamma",
  ])

  // The link holds its three fixed parts and the list's own map of
  // options, and nothing kept for each option it has seen.
  expect(Object.keys(link).sort()).toEqual([
    "choices",
    "elements",
    "track",
  ])

  await page.rerender(null)

  expect(link.choices.size).toBe(0)

  expect(link.elements.size).toBe(0)

  await page.unmount()
})

test.each([
  { privacy: "plain" as const },
  { privacy: "secret" as const },
])(
  "inside a $privacy Field, the picker's entry has the field's description and error, under the field's own rules",
  async ({ privacy }) => {
    const page = await renderForAgent(
      <>
        <Field
          description="Where the data lives"
          error="Pick a closer region"
          label="Region"
        >
          <Picker
            label="Region"
            onChange={() => undefined}
            options={REGIONS}
            value="atlas"
          />
        </Field>
        <Picker
          label="Size"
          onChange={() => undefined}
          options={[{ label: "Small", value: "small" }]}
          value="small"
        />
      </>,
      privacy,
    )

    const bridge = page.bridge()

    expect(findEntry(bridge, "Region")).toMatchObject(
      privacy === "plain"
        ? {
            description: "Where the data lives",
            error: "Pick a closer region",
          }
        : { hasError: true, isSecret: true },
    )

    if (privacy === "secret") {
      expect(
        await readEveryOutput(bridge, ["Region", "Size"]),
      ).not.toMatch(/data lives|closer/)
    }

    // A picker outside a field has none.
    const size = findEntry(bridge, "Size")

    expect(size).not.toHaveProperty("description")

    expect(size).not.toHaveProperty("error")

    expect(size).not.toHaveProperty("hasError")

    await page.unmount()
  },
)

test("a chosen option whose label is empty on purpose is named as its option is, with no text, open or closed, and its value is published; trigger text missing for any other reason still fails closed", async () => {
  const options: readonly PickerOption[] = [
    { label: "", textValue: "Alpha", value: "alpha" },
    { label: "Beta", value: "beta" },
  ]

  const page = await renderForAgent(
    <Region options={options} value="alpha" />,
  )

  const trigger = findTrigger(page.canvas)

  // The trigger shows no text for the option, and says it by name.
  expect((await readChromiumText(trigger)).name).toBe(
    "Region: Alpha",
  )

  expect(findEntry(page.bridge(), "Region")).toEqual({
    actions: ["setValue"],
    choices: [{ label: "", value: "alpha" }],
    component: "Picker",
    kind: "singlePicker",
    label: "Region",
    ref: expect.any(String),
    value: "alpha",
  })

  // Open, its option has the same name, none, in Chromium's tree.
  const listbox = await openList(trigger)

  expect(await readChromiumOptions(listbox)).toEqual([
    { label: "", value: "" },
    { label: "Beta", value: "" },
  ])

  // Its selected option shows only a decorative check mark, which is
  // no hidden choice: the value is still published.
  expect(findEntry(page.bridge(), "Region")).toEqual({
    actions: ["setValue"],
    choices: [
      { label: "", value: "alpha" },
      { label: "Beta", value: "beta" },
    ],
    component: "Picker",
    kind: "singlePicker",
    label: "Region",
    ref: expect.any(String),
    value: "alpha",
  })

  await closeList()

  await page.unmount()

  // A chosen member with text whose element is missing still fails
  // closed: only a label empty on purpose names the choice with none.
  const describe = (isTextAbsent: boolean) =>
    describePicker({
      chosen: { isTextAbsent, value: "alpha" },
      component: "Picker",
      isOpen: false,
      label: "Region",
      link: readPickerAgentLink({}),
      members: [{ value: "alpha" }],
      value: "alpha",
    })

  expect(() => describe(false).getChoices?.()).toThrow(
    "An agent read is missing a part.",
  )

  expect(describe(true).getChoices?.()).toEqual([
    { label: "", value: "alpha" },
  ])
})

/** Labels that show no text, each as Chromium names its option: `""`. */
const TEXTLESS_LABELS = [
  { label: <></>, name: "an empty fragment" },
  { label: "   ", name: "whitespace only" },
  {
    label: (
      <span
        aria-hidden="true"
        className="block size-3 bg-current"
      />
    ),
    name: "a decorative icon only",
  },
]

test.each(TEXTLESS_LABELS)(
  "an accepted option whose label is $name stays the choice, named with no text, closed and then open; in a private picker, its value stays a placeholder",
  async ({ label }) => {
    for (const privacy of ["plain", "secret"] as const) {
      const options: readonly PickerOption[] = [
        { label, textValue: "Alpha", value: "alpha" },
        { label: "Beta", value: "beta" },
      ]

      const page = await renderForAgent(
        <Region options={options} value="alpha" />,
        privacy,
      )

      const trigger = findTrigger(page.canvas)

      const expectEntry = (choices: unknown[]) => {
        expect(findEntry(page.bridge(), "Region")).toEqual(
          privacy === "secret"
            ? {
                actions: ["setValue"],
                component: "Picker",
                isSecret: true,
                kind: "singlePicker",
                label: "Region",
                ref: expect.any(String),
                value: "[redacted]",
              }
            : {
                actions: ["setValue"],
                choices,
                component: "Picker",
                kind: "singlePicker",
                label: "Region",
                ref: expect.any(String),
                value: "alpha",
              },
        )
      }

      expectEntry([{ label: "", value: "alpha" }])

      const listbox = await openList(trigger)

      // Chromium names the accepted option with no text, as the entry
      // does, and leaves out the check mark a person sees beside it.
      expect(await readChromiumOptions(listbox)).toEqual([
        { label: "", value: "" },
        { label: "Beta", value: "" },
      ])

      // Open, the accepted choice stays, read from its own option.
      expectEntry([
        { label: "", value: "alpha" },
        { label: "Beta", value: "beta" },
      ])

      await closeList()

      await page.unmount()
    }
  },
)

test("an open option marked hidden is left out, read from its own element, whether, with no text, the option itself is marked or its text is, and the accepted value is still published", async () => {
  for (const hidden of [
    // An option with no text, marked as a whole, as an app may mark it.
    { label: "", textValue: "Blank", value: "blank" },
    {
      label: <span data-agent-hidden="">Vault 5150</span>,
      textValue: "Vault",
      value: "vault",
    },
  ]) {
    const page = await renderForAgent(
      <Region
        options={[...REGIONS, hidden]}
        value="atlas"
      />,
    )

    const listbox = await openList(findTrigger(page.canvas))

    const last = within(listbox)
      .getAllByRole("option")
      .at(-1)

    if (!last) {
      throw new Error("The list rendered no options.")
    }

    if (hidden.label === "") {
      last.setAttribute("data-agent-hidden", "")
    }

    expect(findEntry(page.bridge(), "Region")).toEqual({
      actions: ["setValue"],
      choices: EVERY_CHOICE,
      component: "Picker",
      kind: "singlePicker",
      label: "Region",
      ref: expect.any(String),
      value: "atlas",
    })

    expect(
      await readEveryOutput(page.bridge(), ["Region"]),
    ).not.toMatch(/Blank|Vault|5150/)

    await closeList()

    await page.unmount()
  }
})

test("a button composite that holds a picker stays a button, with no value and no read failure, closed and open", async () => {
  const anchor = document.body.appendChild(
    document.createElement("button"),
  )

  anchor.textContent = "Composite"

  const page = await renderForAgent(
    <AgentCompositeScope
      descriptor={{
        component: "Composite",
        getElement: () => anchor,
        kind: "button",
        label: "Composite",
        ownership: "dom",
      }}
    >
      <Region />
    </AgentCompositeScope>,
  )

  try {
    const bridge = page.bridge()

    const expectButton = () => {
      expect(findEntry(bridge, "Composite")).toEqual({
        actions: ["press"],
        component: "Composite",
        kind: "button",
        label: "Composite",
        ref: expect.any(String),
      })
    }

    expectButton()

    await openList(findTrigger(page.canvas))

    expectButton()

    await closeList()
  } finally {
    await page.unmount()

    anchor.remove()
  }
})
