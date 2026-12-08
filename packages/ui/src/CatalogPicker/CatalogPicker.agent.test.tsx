/**
 * What an agent sees of `CatalogPicker` under a provider: one
 * `singlePicker` entry, owned by its caller and anchored on the
 * trigger, named by its `label`. Its value is the caller's `value`.
 * Its choices are the rows the open panel renders, each named by its
 * own element; a chosen item the panel does not render, and the chosen
 * item while the panel is closed, is named by the text the trigger
 * shows. The trigger's own name says the chosen value, so it never
 * names the entry. Its behavior for a person is covered by
 * `CatalogPicker.test.tsx`; this file covers only the bridge.
 */

import { AgentCompositeScope } from "@charcuterie/logic/agent/react"
import type { ReactNode } from "react"
import { act, useState } from "react"
import { userEvent, waitFor, within } from "storybook/test"
import { expect, test } from "vitest"

import {
  findEntry,
  readEntries,
  readEveryOutput,
  renderForAgent,
} from "../agentBridge.testHelpers.tsx"
import { Button } from "../Button/Button.tsx"
import { readChromiumText } from "../chromiumName.testHelpers.ts"
import { Field } from "../Field/Field.tsx"
import { IconButton } from "../IconButton/IconButton.tsx"
import { readPickerAgentLink } from "../pickerAgent.ts"
import {
  expectAgentNamesUnique,
  expectAgentReadable,
} from "../testing/agent/index.ts"
import type {
  CatalogPickerGroup,
  CatalogPickerItem,
} from "./CatalogPicker.tsx"
import { CatalogPicker } from "./CatalogPicker.tsx"
import { CatalogPickerPanel } from "./CatalogPickerPanel.tsx"

// Invented. The chosen item's text is what a secret output must never
// spell.
const GROUPS: readonly CatalogPickerGroup[] = [
  { id: "one", label: "Provider One" },
  { id: "two", label: "Second Source" },
]

const ITEMS: readonly CatalogPickerItem[] = [
  {
    description: "Quill 4410",
    groupId: "one",
    label: "Harbor Atlas",
    value: "atlas",
  },
  { groupId: "one", label: "Beta", value: "beta" },
  { groupId: "two", label: "Gamma", value: "gamma" },
]

/** While closed: the trigger's text, the item's label. */
const CHOSEN = { label: "Harbor Atlas", value: "atlas" }

/** Open on the first tab: each row's own name. */
const FIRST_TAB = [
  {
    label: "Harbor Atlas Quill 4410, Provider One",
    value: "atlas",
  },
  { label: "Beta, Provider One", value: "beta" },
]

/** A parent that accepts each choice, or ignores it. */
const Model = ({
  clearIcon,
  favorites,
  isAccepting = true,
  isDisabled = false,
  label = "Model",
}: {
  clearIcon?: ReactNode
  favorites?: readonly string[]
  isAccepting?: boolean
  isDisabled?: boolean
  label?: string
}) => {
  const [value, setValue] = useState("atlas")

  return (
    <CatalogPicker
      clearIcon={clearIcon}
      favorites={favorites}
      groups={GROUPS}
      isDisabled={isDisabled}
      items={ITEMS}
      label={label}
      onChange={(next) => {
        if (isAccepting) {
          setValue(next)
        }
      }}
      value={value}
    />
  )
}

const PAGE = (
  <>
    <Model />
    <Button>Save</Button>
  </>
)

const body = within(document.body)

const findTrigger = (canvas: ReturnType<typeof within>) =>
  canvas.getByRole("button", { name: /^Model:/ })

/** Opens the panel by a person's click, and returns it. */
const openPanel = async (trigger: HTMLElement) => {
  await act(async () => {
    await userEvent.click(trigger)
  })

  const dialog = await body.findByRole("dialog")

  await waitFor(() => {
    expect(body.getByRole("combobox")).toHaveFocus()
  })

  return dialog
}

const closePanel = async () => {
  await act(async () => {
    await userEvent.keyboard("{Escape}")
  })

  await waitFor(() => {
    expect(body.queryByRole("dialog")).toBeNull()
  })
}

const LABELS = [
  "Model",
  "Harbor Atlas",
  "Beta",
  "Gamma",
  "Save",
]

test("a closed picker is one singlePicker entry, named by its label, with the caller's value and the chosen choice the trigger shows", async () => {
  const page = await renderForAgent(PAGE)

  const bridge = page.bridge()

  expectAgentReadable(bridge, {
    actions: ["setValue"],
    kind: "singlePicker",
    label: "Model",
  })

  expect(findEntry(bridge, "Model")).toEqual({
    actions: ["setValue"],
    choices: [CHOSEN],
    component: "CatalogPicker",
    kind: "singlePicker",
    label: "Model",
    ref: expect.any(String),
    value: "atlas",
  })

  expect(
    readEntries(bridge).map(({ component, label }) => [
      component,
      label,
    ]),
  ).toEqual([
    ["CatalogPicker", "Model"],
    ["Button", "Save"],
  ])

  await expectAgentNamesUnique(bridge)

  // Chromium names the trigger "<label>: <chosen>, <group>": the
  // entry's name is the stable start of it.
  expect(
    (await readChromiumText(findTrigger(page.canvas))).name,
  ).toBe("Model: Harbor Atlas, Provider One")

  await page.unmount()
})

test("an open picker's choices are the rows its panel renders, each named as Chromium names it; the chosen item off the shown tab is named by the trigger's text; closed again, only the chosen one", async () => {
  const page = await renderForAgent(PAGE)

  const bridge = page.bridge()

  const dialog = await openPanel(findTrigger(page.canvas))

  // The panel's own controls, its search field and its rail, are parts
  // of the picker, not entries of their own.
  expect(
    readEntries(bridge).map(({ label }) => label),
  ).toEqual(["Model", "Save"])

  expect(findEntry(bridge, "Model")).toMatchObject({
    choices: FIRST_TAB,
    value: "atlas",
  })

  const listbox = within(dialog).getByRole("listbox")

  expect(
    await Promise.all(
      within(listbox)
        .getAllByRole("option")
        .map(
          async (option) =>
            (await readChromiumText(option)).name,
        ),
    ),
  ).toEqual(FIRST_TAB.map(({ label }) => label))

  await expectAgentNamesUnique(bridge)

  await act(async () => {
    await userEvent.click(
      within(dialog).getByRole("button", {
        name: "Second Source",
      }),
    )
  })

  await waitFor(() => {
    expect(
      within(listbox).getAllByRole("option").length,
    ).toBe(1)
  })

  // The chosen item is not rendered on this tab: the trigger's text
  // names it, after the rows the panel shows.
  expect(findEntry(bridge, "Model")).toMatchObject({
    choices: [
      { label: "Gamma, Second Source", value: "gamma" },
      CHOSEN,
    ],
    value: "atlas",
  })

  await closePanel()

  expect(findEntry(bridge, "Model")).toMatchObject({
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
      <Model isAccepting={isAccepting} />,
    )

    const bridge = page.bridge()

    await openPanel(findTrigger(page.canvas))

    await act(async () => {
      await userEvent.click(
        body.getByRole("option", {
          name: "Beta, Provider One",
        }),
      )
    })

    await waitFor(() => {
      expect(body.queryByRole("dialog")).toBeNull()
    })

    const entry = findEntry(bridge, "Model")

    expect(entry.value).toBe(expected)

    expect(entry.choices).toEqual([
      {
        label:
          expected === "atlas" ? "Harbor Atlas" : "Beta",
        value: expected,
      },
    ])

    await page.unmount()
  },
)

test.each([{ state: "closed" }, { state: "open" }])(
  "a static $state page reads the same three times, one pass each",
  async ({ state }) => {
    const page = await renderForAgent(PAGE)

    if (state === "open") {
      await openPanel(findTrigger(page.canvas))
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

test("inside a secret region, open or closed, the picker's value is redacted, its choices are left out, and no output spells its text", async () => {
  const page = await renderForAgent(PAGE, "secret")

  const bridge = page.bridge()

  const expectSecret = async () => {
    expect(findEntry(bridge, "Model")).toEqual({
      actions: ["setValue"],
      component: "CatalogPicker",
      isSecret: true,
      kind: "singlePicker",
      label: "Model",
      ref: expect.any(String),
      value: "[redacted]",
    })

    const outputs = await readEveryOutput(bridge, LABELS)

    expect(outputs).not.toMatch(/Harbor|Atlas|atlas|4410/)

    expect(outputs).not.toMatch(/Beta|Gamma/)
  }

  await expectSecret()

  await openPanel(findTrigger(page.canvas))

  await expectSecret()

  await page.unmount()
})

test("the portaled panel anchors its own part: under a hidden mark the trigger is not under, it gives no rows; under a secret mark, it makes the whole entry secret", async () => {
  const page = await renderForAgent(PAGE)

  const bridge = page.bridge()

  const dialog = await openPanel(findTrigger(page.canvas))

  // The panel's portal root, which the trigger does not render under.
  const portal = dialog.parentElement as HTMLElement

  expect(portal.contains(findTrigger(page.canvas))).toBe(
    false,
  )

  portal.setAttribute("data-agent-hidden", "")

  expect(findEntry(bridge, "Model")).toMatchObject({
    choices: [CHOSEN],
    value: "atlas",
  })

  expect(await readEveryOutput(bridge, LABELS)).not.toMatch(
    /Beta|Gamma|4410/,
  )

  portal.removeAttribute("data-agent-hidden")

  expect(findEntry(bridge, "Model")).toMatchObject({
    choices: FIRST_TAB,
  })

  // Last: the engine keeps a secret's text for the entry after its
  // mark is gone, so nothing after this could read it plainly again.
  portal.setAttribute("data-agent-secret", "")

  expect(findEntry(bridge, "Model")).toMatchObject({
    isSecret: true,
    value: "[redacted]",
  })

  expect("choices" in findEntry(bridge, "Model")).toBe(
    false,
  )

  expect(await readEveryOutput(bridge, LABELS)).not.toMatch(
    /Beta|Gamma|4410|Harbor/,
  )

  await page.unmount()
})

test("a disabled picker is disabled, and offers no action", async () => {
  const page = await renderForAgent(<Model isDisabled />)

  expect(findEntry(page.bridge(), "Model")).toMatchObject({
    actions: [],
    choices: [CHOSEN],
    isDisabled: true,
    value: "atlas",
  })

  await page.unmount()
})

test("hidden: the picker is left out, open or closed, and so is its clear button while it searches; a visible picker beside it registers", async () => {
  const page = await renderForAgent(
    <>
      <div data-agent-hidden="">
        <Model clearIcon="x" />
      </div>
      <Model label="Backup" />
      <Button>Save</Button>
    </>,
  )

  const bridge = page.bridge()

  // The positive control: the visible picker is there, so an empty
  // registry cannot pass this test.
  expect(
    readEntries(bridge).map(({ label }) => label),
  ).toEqual(["Backup", "Save"])

  await openPanel(findTrigger(page.canvas))

  await searchFor("be")

  expect(
    readEntries(bridge).map(({ label }) => label),
  ).toEqual(["Backup", "Save"])

  expect(await readEveryOutput(bridge, LABELS)).not.toMatch(
    /Model|Harbor|Beta|Gamma|Clear search/,
  )

  await page.unmount()
})

/** Types `query` into the open panel's search field, and waits for its clear button. */
const searchFor = async (query: string) => {
  await act(async () => {
    await userEvent.type(body.getByRole("combobox"), query)
  })

  await waitFor(() => {
    expect(
      within(body.getByRole("dialog")).getByRole("button", {
        name: "Clear search",
      }),
    ).toBeVisible()
  })
}

test("while the picker searches, its clear button is a button entry, as in 4.33.0, named Clear search, with no place", async () => {
  const page = await renderForAgent(<Model clearIcon="x" />)

  const bridge = page.bridge()

  expect(
    readEntries(bridge).map(({ label }) => label),
  ).toEqual(["Model"])

  await openPanel(findTrigger(page.canvas))

  await searchFor("be")

  expect(
    readEntries(bridge).map(({ label }) => label),
  ).toEqual(["Model", "Clear search"])

  expect(findEntry(bridge, "Clear search")).toEqual({
    actions: ["press"],
    component: "IconButton",
    kind: "button",
    label: "Clear search",
    ref: expect.any(String),
  })

  await page.unmount()
})

/** A composite's anchor: a visible button, outside the picker. */
const mountAnchor = () => {
  const anchor = document.body.appendChild(
    document.createElement("button"),
  )

  anchor.textContent = "Composite"

  return anchor
}

/** A composite of `kind` around `children`, anchored on `anchor`. */
const renderComposite = ({
  anchor,
  children,
  kind,
}: {
  anchor: Element
  children: ReactNode
  kind: "button" | "singlePicker"
}) => (
  <AgentCompositeScope
    descriptor={{
      component: "Composite",
      getElement: () => anchor,
      kind,
      label: "Composite",
      ownership: kind === "button" ? "dom" : "caller",
    }}
  >
    {children}
  </AgentCompositeScope>
)

test("a button composite that holds a picker stays a button, with no value and no read failure, closed, open, and searching", async () => {
  const anchor = mountAnchor()

  const page = await renderForAgent(
    renderComposite({
      anchor,
      children: <Model clearIcon="x" />,
      kind: "button",
    }),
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

    await openPanel(findTrigger(page.canvas))

    expectButton()

    await searchFor("be")

    expectButton()
  } finally {
    await page.unmount()

    anchor.remove()
  }
})

test("a picker that searches inside a button composite publishes only the composite, as 4.33.0 did: its clear button is one more part", async () => {
  const anchor = mountAnchor()

  const page = await renderForAgent(
    renderComposite({
      anchor,
      children: <Model clearIcon="x" />,
      kind: "button",
    }),
  )

  try {
    await openPanel(findTrigger(page.canvas))

    await searchFor("be")

    expect(
      body.getByRole("button", { name: "Clear search" }),
    ).toBeVisible()

    expect(
      readEntries(page.bridge()).map(({ label }) => label),
    ).toEqual(["Composite"])
  } finally {
    await page.unmount()

    anchor.remove()
  }
})

test("a single picker composite that holds a picker takes its value", async () => {
  const anchor = mountAnchor()

  const page = await renderForAgent(
    renderComposite({
      anchor,
      children: <Model />,
      kind: "singlePicker",
    }),
  )

  try {
    expect(
      findEntry(page.bridge(), "Composite"),
    ).toMatchObject({
      choices: [CHOSEN],
      kind: "singlePicker",
      value: "atlas",
    })
  } finally {
    await page.unmount()

    anchor.remove()
  }
})

test.each([
  {
    case: "hidden",
    // Only the composite, as in 4.33.0.
    expected: [{ label: "Composite" }],
    mark: { "data-agent-hidden": "" },
  },
  {
    case: "private",
    // Only the composite, made private by the picker's trigger. The
    // clear button is one more of its parts, as in 4.33.0, so it has
    // no entry to leak.
    expected: [{ isSecret: true, label: "Composite" }],
    mark: { "data-agent-secret": "" },
  },
])(
  "inside a visible composite, a picker whose trigger is $case publishes only the composite while it searches",
  async ({ expected, mark }) => {
    // The composite's visible anchor, outside the picker.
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
        <div {...mark}>
          <Model clearIcon="x" />
        </div>
      </AgentCompositeScope>,
    )

    try {
      const bridge = page.bridge()

      await openPanel(findTrigger(page.canvas))

      await searchFor("be")

      expect(readEntries(bridge)).toMatchObject(expected)

      expect(readEntries(bridge)).toHaveLength(
        expected.length,
      )
    } finally {
      await page.unmount()

      anchor.remove()
    }
  },
)

test.each([
  {
    canRead: () => true,
    case: "visible",
    // The picker's own, registered when the panel searches, comes last.
    expected: [
      "Model",
      "Clear search",
      "Save",
      "Clear search",
    ],
    isHidden: false,
  },
  {
    canRead: ({ label }: { label: string }) =>
      label !== "Model",
    case: "read-denied",
    expected: ["Clear search", "Save"],
    isHidden: false,
  },
  {
    canRead: () => true,
    case: "hidden",
    // The hidden picker's clear button is hidden with it, so its name
    // joins the hidden phrases, and the button outside, which shares
    // it, is named with no text while the hidden picker searches.
    expected: ["", "Save"],
    isHidden: true,
  },
])(
  "while a $case picker searches, its clear button goes where the picker's entry goes; a clear button outside it stays",
  async ({ canRead, expected, isHidden }) => {
    const picker = <Model clearIcon="x" />

    const page = await renderForAgent(
      <>
        {isHidden ? (
          <div data-agent-hidden="">{picker}</div>
        ) : (
          picker
        )}
        <IconButton label="Clear search">x</IconButton>
        <Button>Save</Button>
      </>,
    )

    const bridge = page.bridge({ canRead })

    await openPanel(findTrigger(page.canvas))

    await searchFor("be")

    expect(
      readEntries(bridge).map(({ label }) => label),
    ).toEqual(expected)

    expect(
      readEntries(bridge)
        .filter(
          ({ label }) =>
            label !== "Save" && label !== "Model",
        )
        .map(({ component }) => component),
    ).toEqual(
      expected
        .filter(
          (label) => label !== "Save" && label !== "Model",
        )
        .map(() => "IconButton"),
    )

    if (!isHidden && expected.includes("Model")) {
      // The search narrows the rows, and the entry says so.
      expect(findEntry(bridge, "Model").choices).toEqual([
        { label: "Beta, Provider One", value: "beta" },
        CHOSEN,
      ])
    }

    await page.unmount()
  },
)

test("an open picker's choices come in the order its panel lists them, as Chromium reads them", async () => {
  const page = await renderForAgent(
    <Model favorites={["beta", "atlas"]} />,
  )

  const bridge = page.bridge()

  const dialog = await openPanel(findTrigger(page.canvas))

  await act(async () => {
    await userEvent.click(
      within(dialog).getByRole("button", {
        name: "Favorites",
      }),
    )
  })

  const listbox = within(dialog).getByRole("listbox")

  await waitFor(() => {
    expect(
      within(listbox).getAllByRole("option")[0],
    ).toHaveAccessibleName("Beta, Provider One")
  })

  const shown = await Promise.all(
    within(listbox)
      .getAllByRole("option")
      .map(
        async (option) =>
          (await readChromiumText(option)).name,
      ),
  )

  expect(shown).toEqual([
    "Beta, Provider One",
    "Harbor Atlas Quill 4410, Provider One",
  ])

  expect(
    findEntry(bridge, "Model").choices?.map(
      ({ label }) => label,
    ),
  ).toEqual(shown)

  await page.unmount()
})

test("a panel marked both hidden and secret is ignored whole: the visible trigger's entry keeps its value, then and after", async () => {
  const page = await renderForAgent(PAGE)

  const bridge = page.bridge()

  const dialog = await openPanel(findTrigger(page.canvas))

  const portal = dialog.parentElement as HTMLElement

  portal.setAttribute("data-agent-hidden", "")

  portal.setAttribute("data-agent-secret", "")

  expect(findEntry(bridge, "Model")).toEqual({
    actions: ["setValue"],
    choices: [CHOSEN],
    component: "CatalogPicker",
    kind: "singlePicker",
    label: "Model",
    ref: expect.any(String),
    value: "atlas",
  })

  portal.removeAttribute("data-agent-hidden")

  portal.removeAttribute("data-agent-secret")

  // No secret was seeded: the value reads plainly once the marks go.
  expect(findEntry(bridge, "Model")).toMatchObject({
    choices: FIRST_TAB,
    value: "atlas",
  })

  await page.unmount()
})

test("a row that leaves the panel leaves nothing behind in the picker's link", async () => {
  const link = readPickerAgentLink({})

  const page = await renderForAgent(null)

  const renderPanel = (
    items: readonly CatalogPickerItem[],
  ) =>
    page.rerender(
      <CatalogPickerPanel
        agentLink={link}
        emptyLabel="No matches"
        favorites={[]}
        favoritesLabel="Favorites"
        groups={GROUPS}
        itemSize="md"
        items={items}
        label="Model"
        onDismiss={() => undefined}
        onSelect={() => undefined}
        searchPlaceholder="Search"
        value="atlas"
      />,
    )

  await renderPanel(ITEMS)

  expect([...link.choices.keys()].sort()).toEqual([
    "atlas",
    "beta",
  ])

  await renderPanel(
    ITEMS.filter(({ value }) => value !== "beta"),
  )

  expect([...link.choices.keys()]).toEqual(["atlas"])

  // The link holds its three fixed parts and its map of rows, and
  // nothing kept for each row it has seen.
  expect(Object.keys(link).sort()).toEqual([
    "choices",
    "elements",
    "track",
  ])

  expect(Object.keys(link.track).sort()).toEqual([
    "check",
    "panel",
    "trigger",
    "value",
  ])

  await page.rerender(null)

  expect(link.choices.size).toBe(0)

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
          description="Billed per call"
          error="Pick a cheaper model"
          label="Model"
        >
          <CatalogPicker
            groups={GROUPS}
            items={ITEMS}
            label="Model"
            onChange={() => undefined}
            value="atlas"
          />
        </Field>
        <Model label="Backup" />
      </>,
      privacy,
    )

    const bridge = page.bridge()

    expect(findEntry(bridge, "Model")).toMatchObject(
      privacy === "plain"
        ? {
            description: "Billed per call",
            error: "Pick a cheaper model",
          }
        : { hasError: true, isSecret: true },
    )

    if (privacy === "secret") {
      expect(
        await readEveryOutput(bridge, ["Model", "Backup"]),
      ).not.toMatch(/Billed|cheaper/)
    }

    // A picker outside a field has none.
    const backup = findEntry(bridge, "Backup")

    expect(backup).not.toHaveProperty("description")

    expect(backup).not.toHaveProperty("error")

    expect(backup).not.toHaveProperty("hasError")

    await page.unmount()
  },
)
