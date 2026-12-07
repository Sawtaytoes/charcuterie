/**
 * Review round 5 of DOM-owned controls: DOM-derived agent text comes
 * from a control's own sources alone. A name, a choice's label, a
 * place's label that points `aria-labelledby` at any other element is
 * withheld whole (since round 7, a tracked description or error
 * follows no aria attribute, and gives its own text), and an own
 * source outside the control that sits in a secret, hidden, or masked
 * region withholds it too. `canRead` still decides from the page's
 * full name. Each repro below failed before the change.
 */

import type { ReactNode } from "react"
import { act, createElement, useRef } from "react"
import { createRoot } from "react-dom/client"
import { expect, test } from "vitest"

import { createAgentBridge } from "../createAgentBridge.ts"
import { createAgentRegistry } from "../createAgentRegistry.ts"
import type {
  AgentChoice,
  AgentReadContext,
  AgentRegistry,
  AgentSnapshotEntry,
} from "../types.ts"
import {
  AgentOwnedPlaceScope,
  AgentRegistryProvider,
  readAgentName,
  trackAgentControlPart,
  useAgentControl,
  useAgentEntry,
  useAgentEntryNode,
} from "./index.ts"

;(
  globalThis as unknown as Record<string, boolean>
).IS_REACT_ACT_ENVIRONMENT = true

const mount = async (
  element: ReactNode,
  registry: AgentRegistry,
) => {
  const container = document.createElement("div")

  document.body.append(container)

  const root = createRoot(container)

  await act(async () => {
    root.render(
      createElement(
        AgentRegistryProvider,
        { registry },
        element,
      ),
    )
  })

  return {
    unmount: async () => {
      await act(async () => {
        root.unmount()
      })

      container.remove()
    },
  }
}

const listEntries = (
  entries: ReturnType<
    ReturnType<typeof createAgentBridge>["snapshot"]
  >,
) =>
  entries.filter(
    (entry): entry is AgentSnapshotEntry =>
      entry.ref !== "more" && "component" in entry,
  )

/** A choice named by an element, as the stock composites name one. */
const toChoice = (
  element: Element | null,
  value: string,
): AgentChoice => {
  const name = element
    ? readAgentName(element)
    : { hasHiddenText: true, text: "" }

  return {
    label: name.text,
    value,
    ...(name.text === "" && name.hasHiddenText
      ? { isHidden: true }
      : {}),
  }
}

/** A text input with an `aria-label`, a description, and an error. */
const Field = ({
  description,
  descriptionLabelledBy,
  error,
  id,
  label,
  type = "text",
}: {
  description: ReactNode
  /** What the description element points `aria-labelledby` at. */
  descriptionLabelledBy?: string
  error?: ReactNode
  id: string
  label: string
  type?: string
}) => {
  const ref = useAgentControl<HTMLInputElement>(
    undefined,
    "Field",
    "text",
  )

  return createElement(
    "div",
    null,
    createElement("input", {
      "aria-label": label,
      defaultValue: "typed",
      id,
      ref,
      type,
    }),
    createElement(
      "p",
      {
        "aria-labelledby": descriptionLabelledBy,
        id: `${id}-description`,
        ref: trackAgentControlPart(ref, "description"),
      },
      description,
    ),
    error === undefined
      ? null
      : createElement(
          "p",
          {
            id: `${id}-error`,
            ref: trackAgentControlPart(ref, "error"),
          },
          error,
        ),
  )
}

/** A secret owner, and the place it owns, whose panel holds `children`. */
const SecretOwner = ({
  children,
}: {
  children?: ReactNode
}) => {
  const panel = useRef<HTMLDivElement>(null)

  const owner = useAgentEntryNode({
    component: "Tabs",
    getChoices: () => [{ label: "One", value: "one" }],
    isSecret: true,
    kind: "singlePicker",
    label: "Sections",
    ownership: "component",
    read: () => "one",
  })

  return createElement(
    AgentOwnedPlaceScope,
    {
      getElement: () => panel.current,
      getLabel: () => "One",
      owner,
    },
    createElement(
      "div",
      { ref: panel },
      createElement(
        "h3",
        { id: "masked-heading" },
        "Panel heading 2718",
      ),
      children,
    ),
  )
}

/** A plain composite whose choices are named by two tab elements. */
const Tabs = ({
  first,
  second,
}: {
  first: Record<string, string>
  second: Record<string, string>
}) => {
  const group = useRef<HTMLDivElement>(null)

  const one = useRef<HTMLButtonElement>(null)

  const two = useRef<HTMLButtonElement>(null)

  useAgentEntry({
    component: "Tabs",
    getChoices: () => [
      toChoice(one.current, "one"),
      toChoice(two.current, "two"),
    ],
    getElement: () => group.current,
    kind: "singlePicker",
    label: "Plain tabs",
    ownership: "component",
    read: () => "one",
  })

  return createElement(
    "div",
    { ref: group, role: "tablist" },
    createElement(
      "button",
      { ...first, ref: one, role: "tab", type: "button" },
      "First tab",
    ),
    createElement(
      "button",
      { ...second, ref: two, role: "tab", type: "button" },
      "Second tab",
    ),
  )
}

/** A plain owner whose one place is labelled by a tab element. */
const PlacedOwner = ({
  tab,
  children,
}: {
  tab: Record<string, string>
  children?: ReactNode
}) => {
  const tabElement = useRef<HTMLButtonElement>(null)

  const panel = useRef<HTMLDivElement>(null)

  const owner = useAgentEntryNode({
    component: "Tabs",
    getChoices: () => [{ label: "Only", value: "only" }],
    kind: "singlePicker",
    label: "Placed tabs",
    ownership: "component",
    read: () => "only",
  })

  return createElement(
    "div",
    null,
    createElement(
      "button",
      {
        ...tab,
        ref: tabElement,
        role: "tab",
        type: "button",
      },
      "Own tab text",
    ),
    createElement(
      AgentOwnedPlaceScope,
      {
        getElement: () => panel.current,
        getLabel: () =>
          tabElement.current
            ? readAgentName(tabElement.current).text
            : "",
        owner,
      },
      createElement("div", { ref: panel }, children),
    ),
  )
}

/** A slider-like control, and its label part wherever it renders. */
const PartSlider = ({
  id,
  renderLabel = (label) => label,
}: {
  id: string
  renderLabel?: (label: ReactNode) => ReactNode
}) => {
  const ref = useAgentControl(undefined, "Slider", "number")

  return createElement(
    "div",
    null,
    renderLabel(
      createElement(
        "span",
        {
          id: `${id}-label`,
          ref: trackAgentControlPart(ref, "label"),
        },
        `Label of ${id} 6020`,
      ),
    ),
    createElement("div", {
      "aria-labelledby": `${id}-label`,
      "aria-valuenow": "4",
      id,
      ref,
      role: "slider",
    }),
  )
}

/** A text input named only by what `labelledBy` points at. */
const Pointing = ({
  id,
  labelledBy,
}: {
  id: string
  labelledBy: string
}) => {
  const ref = useAgentControl<HTMLInputElement>(
    undefined,
    "Pointing",
    "text",
  )

  return createElement("input", {
    "aria-labelledby": labelledBy,
    defaultValue: "",
    id,
    ref,
  })
}

/**
 * A secret field, a secret owner with a masked heading, and a control
 * whose `aria-labelledby` points at one of them.
 */
const mountPrivatePage = (pointing: ReactNode) => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  return mount(
    createElement(
      "div",
      null,
      // A password field is secret by its type: its error is its own.
      createElement(Field, {
        description: "Pin rules",
        error: "Code 5150 expired",
        id: "pin",
        label: "Access code",
        type: "password",
      }),
      createElement(SecretOwner),
      pointing,
    ),
    registry,
  ).then((page) => ({ ...page, registry }))
}

/** Every output a page gives for `names`, as one string. */
const readOutputs = async (
  registry: AgentRegistry,
  names: readonly string[],
) => {
  const bridge = createAgentBridge(registry)

  return JSON.stringify([
    bridge.snapshot(),
    ...(await Promise.all(
      names.flatMap((name) => [
        bridge.query({ text: name }),
        bridge.query({ within: name }),
      ]),
    )),
  ])
}

test("a tab that points at a secret field's error or a masked heading is a hidden choice", async () => {
  const page = await mountPrivatePage(
    createElement(Tabs, {
      first: { "aria-labelledby": "pin-error" },
      second: { "aria-labelledby": "masked-heading" },
    }),
  )

  const entries = listEntries(
    createAgentBridge(page.registry).snapshot(),
  )

  // Both tabs are hidden choices: neither label is shown.
  expect(
    entries.find((entry) => entry.label === "Plain tabs")
      ?.choices ?? [],
  ).toEqual([])

  expect(
    await readOutputs(page.registry, [
      "Plain tabs",
      "First tab",
      "Code",
      "Panel heading",
    ]),
  ).not.toMatch(/5150|2718|Panel heading/)

  await page.unmount()
})

test("a place labelled by a tab that points at a masked heading has no label, and says so", async () => {
  const page = await mountPrivatePage(
    createElement(
      PlacedOwner,
      { tab: { "aria-labelledby": "masked-heading" } },
      createElement(Field, {
        description: "Plain help",
        id: "inside",
        label: "Inside field",
      }),
    ),
  )

  // Asked for by name, an entry shows its place.
  const inside = await createAgentBridge(
    page.registry,
  ).query({ within: "Inside field" })

  expect(JSON.stringify(inside)).toMatch(
    /isPlaceWithheld":true/,
  )

  expect(
    await readOutputs(page.registry, [
      "Inside field",
      "Own tab text",
      "Panel heading",
    ]),
  ).not.toMatch(/2718|Panel heading/)

  await page.unmount()
})

test("a description part that points at a secret field's error keeps its own text, and the error stays out", async () => {
  const page = await mountPrivatePage(
    createElement(Field, {
      description: "Own description",
      descriptionLabelledBy: "pin-error",
      id: "described",
      label: "Described field",
    }),
  )

  const described = listEntries(
    createAgentBridge(page.registry).snapshot(),
  ).find((entry) => entry.label === "Described field")

  // Round 7: aria attributes on a tracked part are not followed, so
  // the part gives its own visible text.
  expect(described).toMatchObject({
    description: "Own description",
  })

  expect(
    await readOutputs(page.registry, [
      "Described field",
      "Code",
    ]),
  ).not.toMatch(/5150/)

  await page.unmount()
})

test("canRead gets an owner's full page name, borrowed text included, so an owner's own fallback cannot pass its policy", async () => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  const seen: string[] = []

  const calls = { canRead: 0, getLabel: 0 }

  const Owner = () => {
    const element = useRef<HTMLDivElement>(null)

    const panel = useRef<HTMLDivElement>(null)

    const owner = useAgentEntryNode({
      component: "Owner",
      getChoices: () => [{ label: "Only", value: "only" }],
      getElement: () => element.current,
      getLabel: () => {
        calls.getLabel += 1

        return element.current
          ? readAgentName(element.current).text
          : ""
      },
      kind: "singlePicker",
      ownership: "component",
      read: () => "only",
    })

    return createElement(
      "div",
      null,
      createElement(
        "span",
        { id: "restricted-owner" },
        "Restricted Owner",
      ),
      createElement("div", {
        "aria-label": "Own fallback",
        "aria-labelledby": "restricted-owner",
        ref: element,
      }),
      createElement(
        AgentOwnedPlaceScope,
        {
          getElement: () => panel.current,
          getLabel: () => "Only",
          owner,
        },
        createElement(
          "div",
          { ref: panel },
          createElement(Field, {
            description: "Under the owner",
            id: "under",
            label: "Under owner",
          }),
        ),
      ),
    )
  }

  const page = await mount(createElement(Owner), registry)

  const canRead = ({
    component,
    label,
  }: AgentReadContext) => {
    if (component === "Owner") {
      calls.canRead += 1

      seen.push(label)
    }

    return !label.startsWith("Restricted")
  }

  const entries = listEntries(
    createAgentBridge(registry, { canRead }).snapshot(),
  )

  // The policy saw the page's name and denied the owner, which takes
  // the field under it along.
  expect(seen).toEqual(["Restricted Owner"])

  expect(calls).toEqual({ canRead: 1, getLabel: 1 })

  expect(entries.map(({ component }) => component)).toEqual(
    [],
  )

  // With no policy, the owner's name is withheld whole: it never
  // falls to its own `aria-label`.
  const open = listEntries(
    createAgentBridge(registry).snapshot(),
  )

  expect(
    open.map(({ component, isNameWithheld, label }) => [
      component,
      label,
      isNameWithheld === true,
    ]),
  ).toEqual(
    expect.arrayContaining([
      ["Owner", "", true],
      ["Field", "Under owner", false],
    ]),
  )

  expect(open).toHaveLength(2)

  expect(JSON.stringify(open)).not.toMatch(
    /Restricted|Own fallback/,
  )

  await page.unmount()
})

test("a picker trigger no entry registers names nothing, pointed at directly or through a card around it", async () => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  const page = await mount(
    createElement(
      "div",
      null,
      createElement(
        "section",
        { id: "card" },
        createElement("h3", null, "Shipping"),
        // A picker's trigger shows the chosen value.
        createElement(
          "button",
          { id: "trigger", type: "button" },
          "Harbor Atlas 7731",
        ),
      ),
      createElement(Pointing, {
        id: "direct",
        labelledBy: "trigger",
      }),
      createElement(Pointing, {
        id: "through-card",
        labelledBy: "card",
      }),
    ),
    registry,
  )

  const bridge = createAgentBridge(registry)

  const entries = listEntries(bridge.snapshot())

  expect(
    entries.map(({ isNameWithheld, label }) => [
      label,
      isNameWithheld === true,
    ]),
  ).toEqual([
    ["", true],
    ["", true],
  ])

  expect(
    JSON.stringify([
      entries,
      await bridge.query({ text: "Harbor" }),
      await bridge.query({ text: "Shipping" }),
    ]),
  ).not.toMatch(/7731|Harbor|Shipping/)

  await page.unmount()
})

test("an own label element or label part inside a masked place withholds the name of a control outside it", async () => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  const OutsideInput = () => {
    const ref = useAgentControl<HTMLInputElement>(
      undefined,
      "Outside",
      "text",
    )

    return createElement("input", {
      defaultValue: "",
      id: "outside-input",
      ref,
    })
  }

  const page = await mount(
    createElement(
      "div",
      null,
      createElement(
        SecretOwner,
        null,
        createElement(
          "label",
          { htmlFor: "outside-input" },
          "Panel label 2718",
        ),
      ),
      createElement(OutsideInput),
      // A slider whose label part renders inside the masked panel.
      createElement(PartSlider, {
        id: "split",
        renderLabel: (label) =>
          createElement(SecretOwner, null, label),
      }),
      // A slider whose label part sits beside it, in plain sight.
      createElement(PartSlider, { id: "beside" }),
    ),
    registry,
  )

  const bridge = createAgentBridge(registry)

  const entries = listEntries(bridge.snapshot())

  expect(
    entries
      .filter(({ component }) => component !== "Tabs")
      .map(({ isNameWithheld, label }) => [
        label,
        isNameWithheld === true,
      ]),
  ).toEqual([
    ["", true],
    ["", true],
    ["Label of beside 6020", false],
  ])

  expect(
    JSON.stringify([
      entries,
      await bridge.query({ text: "Panel label" }),
      await bridge.query({ text: "Label of split" }),
    ]),
  ).not.toMatch(/2718|Label of split/)

  await page.unmount()
})

test("a composite that reads another control's name before that control is read gets it withheld, and a page that does not change reads whole every time", async () => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  const Reader = () => {
    const group = useRef<HTMLDivElement>(null)

    useAgentEntry({
      component: "Reader",
      getChoices: () => [
        toChoice(
          document.getElementById("late-slider"),
          "other",
        ),
        toChoice(group.current, "self"),
      ],
      getElement: () => group.current,
      kind: "singlePicker",
      label: "Reader",
      ownership: "component",
      read: () => "self",
    })

    return createElement(
      "div",
      { ref: group },
      "Reader text",
    )
  }

  const page = await mount(
    createElement(
      "div",
      null,
      // Registered first, so read first.
      createElement(Reader),
      createElement(PartSlider, { id: "late-slider" }),
    ),
    registry,
  )

  const bridge = createAgentBridge(registry)

  const first = bridge.snapshot()

  const entries = listEntries(first)

  // The slider's own name comes from its own label part; another
  // control's read of it borrows that part, so it is withheld.
  expect(
    entries.map(({ choices, label }) => [
      label,
      (choices ?? []).map((choice) => choice.label),
    ]),
  ).toEqual([
    ["Reader", ["Reader text"]],
    ["Label of late-slider 6020", []],
  ])

  for (let index = 0; index < 3; index += 1) {
    expect(bridge.snapshot()).toEqual(first)
  }

  const answer = await bridge.query({
    text: "Label of late-slider",
  })

  expect(answer).not.toHaveProperty("error")

  await page.unmount()
})

test("a plain aria-labelledby to text outside the control is withheld whole with its flag, while canRead still sees the page's name", async () => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  const page = await mount(
    createElement(
      "div",
      null,
      createElement("span", { id: "plain" }, "Shown 3141"),
      createElement(Pointing, {
        id: "plain-input",
        labelledBy: "plain",
      }),
    ),
    registry,
  )

  const seen: string[] = []

  const entries = listEntries(
    createAgentBridge(registry, {
      canRead: ({ label }) => {
        seen.push(label)

        return true
      },
    }).snapshot(),
  )

  expect(
    entries.map(({ isNameWithheld, label }) => [
      label,
      isNameWithheld === true,
    ]),
  ).toEqual([["", true]])

  expect(seen).toEqual(["Shown 3141"])

  expect(JSON.stringify(entries)).not.toMatch(/3141/)

  await page.unmount()
})

test("own sources name a control as before: its text, its aria-label, its label element, a label part, and an aria-labelledby to itself or one of its own labels", async () => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  const Own = ({
    props,
    tag,
    text,
  }: {
    props: Record<string, unknown>
    tag: string
    text?: ReactNode
  }) =>
    createElement(
      tag,
      {
        ...props,
        ref: useAgentControl(undefined, "Own", "button"),
      },
      text,
    )

  const page = await mount(
    createElement(
      "div",
      null,
      createElement(Own, {
        props: { type: "button" },
        tag: "button",
        text: "Own text",
      }),
      createElement(Own, {
        props: {
          "aria-label": "Own aria-label",
          type: "button",
        },
        tag: "button",
        text: "Ignored text",
      }),
      createElement(
        "label",
        { htmlFor: "own-labelled", id: "own-label" },
        "Own label element",
      ),
      createElement(Own, {
        props: {
          "aria-labelledby": "own-labelled own-label",
          id: "own-labelled",
          type: "button",
        },
        tag: "button",
        text: "Self text",
      }),
      createElement(
        "label",
        null,
        "Wrapping label ",
        createElement(Own, {
          props: { type: "checkbox" },
          tag: "input",
        }),
      ),
      createElement(PartSlider, { id: "own-part" }),
    ),
    registry,
  )

  expect(
    listEntries(createAgentBridge(registry).snapshot()).map(
      ({ isNameWithheld, label }) => [
        label,
        isNameWithheld === true,
      ],
    ),
  ).toEqual([
    ["Own text", false],
    ["Own aria-label", false],
    ["Self text Own label element", false],
    ["Wrapping label", false],
    ["Label of own-part 6020", false],
  ])

  await page.unmount()
})
