/**
 * `readAgentName` in Chromium: the narrow name computation, hidden
 * text along the composed tree, and every name source checked again
 * at the end of a read, as the design's "Label resolution (phase 4)
 * must" list asks.
 */

import {
  afterEach,
  expect,
  expectTypeOf,
  test,
  vi,
} from "vitest"

import {
  readChromiumText,
  readChromiumTexts,
} from "../../testHelpers/chromiumText.ts"

import { createAgentBridge } from "./createAgentBridge.ts"
import { createAgentRegistry } from "./createAgentRegistry.ts"
import type { AgentName } from "./nameReader.ts"
import { readNameFromDom } from "./names.ts"
import { REDACTED } from "./projection.ts"
import type {
  AgentOutputChoice,
  AgentRegistry,
} from "./types.ts"

/** The name's text, which most tests check. */
const readAgentName = (element: Element) =>
  readNameFromDom(element).text

/**
 * `element`'s name, read inside a bridge's read under a region that
 * names `roots`, as a component's `getChoices` would read it.
 */
const readNameInRead = (
  element: Element,
  roots: readonly ShadowRoot[],
  readName: (
    element: Element,
  ) => AgentName = readNameFromDom,
) => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  const region = registry.registerRegion({
    getShadowRoots: () => roots,
  })

  let name: AgentName | undefined

  registry.register(
    {
      component: "Tabs",
      getChoices: () => {
        name = readName(element)

        return []
      },
      kind: "singlePicker",
      label: "Sections",
      ownership: "component",
      read: () => "",
    },
    { parent: region.node },
  )

  createAgentBridge(registry).snapshot()

  if (!name) {
    throw new Error("The read named nothing.")
  }

  return name
}

afterEach(() => {
  vi.restoreAllMocks()

  document.body.replaceChildren()
})

/** Parses `html` into a fresh element in the page and returns it. */
const mount = (html: string) => {
  const container = document.createElement("div")

  container.innerHTML = html

  document.body.append(container)

  return container
}

const find = (container: ParentNode, selector: string) => {
  const found = container.querySelector(selector)

  if (!found) {
    throw new Error(`No ${selector} in the fixture`)
  }

  return found
}

test("aria-labelledby to its own sources wins, then aria-label, then a label, then the content; one to any other element withholds the whole name", () => {
  const container = mount(`
    <span id="outside">Deploy</span>
    <button id="by-outside" aria-labelledby="outside" aria-label="Ignored">Ignored too</button>
    <button id="by-ids" aria-labelledby="first second" aria-label="Ignored"><span id="first">Deploy</span><span id="second">failures</span></button>
    <button id="by-label" aria-label="  Close   panel ">×</button>
    <label for="by-for">Email address</label><input id="by-for">
    <label>Display <input id="by-wrap"> name</label>
    <button id="by-content">Save <b>draft</b></button>
  `)

  expect(readAgentName(find(container, "#by-ids"))).toBe(
    "Deploy failures",
  )

  // Borrowed: withheld whole, never filled from another source.
  expect(
    readNameFromDom(find(container, "#by-outside")),
  ).toEqual({ hasHiddenText: true, text: "" })

  expect(readAgentName(find(container, "#by-label"))).toBe(
    "Close panel",
  )

  expect(readAgentName(find(container, "#by-for"))).toBe(
    "Email address",
  )

  expect(readAgentName(find(container, "#by-wrap"))).toBe(
    "Display name",
  )

  expect(
    readAgentName(find(container, "#by-content")),
  ).toBe("Save draft")
})

test("a descendant's aria-label or an image's alt stands for its content, and a block sets its text apart", () => {
  const container = mount(`
    <button id="labelled">Inbox <span aria-label="3 unread">●●●</span></button>
    <button id="image"><img alt="Settings" src="data:,"></button>
    <button id="blocks"><span style="display:block">Monthly</span><span style="display:block">Billed yearly</span></button>
  `)

  expect(readAgentName(find(container, "#labelled"))).toBe(
    "Inbox 3 unread",
  )

  expect(readAgentName(find(container, "#image"))).toBe(
    "Settings",
  )

  expect(readAgentName(find(container, "#blocks"))).toBe(
    "Monthly Billed yearly",
  )
})

test("hidden text gives nothing: hidden, aria-hidden, and data-agent-hidden", () => {
  const container = mount(`
    <button id="subject">Card <span hidden>4242</span><span aria-hidden="true">5555</span><span data-agent-hidden>6666</span>ending</button>
  `)

  expect(readAgentName(find(container, "#subject"))).toBe(
    "Card ending",
  )
})

test("an element it excludes is left out whole: its text is not shown, and its hidden text does not count as hidden, outside a read and inside one", () => {
  const container = mount(`
    <div role="option" id="textless"><span aria-hidden="true" id="textless-check">✓</span></div>
    <div role="option" id="named">Alpha<span aria-hidden="true" id="named-check">✓</span></div>
    <button id="shown">Save <span id="shown-part">draft</span></button>
  `)

  const textless = find(container, "#textless")

  const textlessCheck = find(container, "#textless-check")

  // Without it, the check is hidden text, so the option reads hidden.
  expect(readNameFromDom(textless)).toEqual({
    hasHiddenText: true,
    text: "",
  })

  expect(readNameFromDom(textless, textlessCheck)).toEqual({
    hasHiddenText: false,
    text: "",
  })

  expect(
    readNameFromDom(
      find(container, "#named"),
      find(container, "#named-check"),
    ),
  ).toEqual({ hasHiddenText: false, text: "Alpha" })

  // Shown text it excludes is left out too.
  expect(
    readNameFromDom(
      find(container, "#shown"),
      find(container, "#shown-part"),
    ),
  ).toEqual({ hasHiddenText: false, text: "Save" })

  // Inside a read, the name read without the check is kept apart from
  // the element's own, in both orders.
  expect(
    readNameInRead(textless, [], (element) => {
      const own = readNameFromDom(element)

      expect(
        readNameFromDom(element, textlessCheck),
      ).toEqual({
        hasHiddenText: false,
        text: "",
      })

      return own
    }),
  ).toEqual({ hasHiddenText: true, text: "" })

  expect(
    readNameInRead(textless, [], (element) => {
      const excluded = readNameFromDom(
        element,
        textlessCheck,
      )

      expect(readNameFromDom(element)).toEqual({
        hasHiddenText: true,
        text: "",
      })

      return excluded
    }),
  ).toEqual({ hasHiddenText: false, text: "" })

  // Something that is not a DOM element excludes nothing, and nor does
  // the named element itself, or an element outside it, even one its
  // name borrows, which stays withheld whole.
  expect(
    readNameFromDom(textless, {} as unknown as Element),
  ).toEqual({ hasHiddenText: true, text: "" })

  expect(readNameFromDom(textless, textless)).toEqual({
    hasHiddenText: true,
    text: "",
  })

  const borrowing = mount(`
    <button id="borrowing" aria-labelledby="borrowed">Save</button>
    <span id="borrowed">Deploy</span>
  `)

  expect(
    readNameFromDom(
      find(borrowing, "#borrowing"),
      find(borrowing, "#borrowed"),
    ),
  ).toEqual({ hasHiddenText: true, text: "" })
})

/**
 * A button whose name could reach the excluded element through a
 * source other than its content, each with the text `draft label`.
 */
const EXCLUDED_SOURCES = [
  {
    html: `<button id="subject" aria-labelledby="excluded"><span id="excluded" aria-label="draft label">✓</span>Save</button>`,
    source:
      "an aria-labelledby target that is the excluded element",
  },
  {
    html: `<button id="subject" aria-labelledby="inside"><span id="excluded"><span id="inside">draft label</span></span>Save</button>`,
    source: "an aria-labelledby target inside it",
  },
  {
    html: `<button id="subject" aria-labelledby="inside"><span id="excluded"><span id="inside" aria-hidden="true">draft label</span></span>Save</button>`,
    source:
      "an aria-hidden aria-labelledby target inside it",
  },
  {
    html: `<button id="subject"><span id="excluded"><label for="subject"><span aria-hidden="true">draft</span> label</label></span>Save</button>`,
    source: "a <label> inside it, with hidden text",
  },
]

/**
 * That `subject`'s name read without `excluded` is `Save`, with no
 * hidden text, directly and inside a bridge's read, where the unrelated
 * `#other` choice and the value it shares a text with stay shown.
 */
const expectNeverRead = (
  container: ParentNode,
  subject: Element,
  excluded: Element,
) => {
  expect(readNameFromDom(subject, excluded)).toEqual({
    hasHiddenText: false,
    text: "Save",
  })

  const registry = createAgentRegistry({
    generation: "test",
  })

  let name: AgentName | undefined

  registry.register({
    component: "Tabs",
    getChoices: () => {
      name = readNameFromDom(subject, excluded)

      return [
        { label: name.text, value: "save" },
        {
          label: readAgentName(find(container, "#other")),
          value: "draft label",
        },
      ]
    },
    kind: "singlePicker",
    label: "Sections",
    ownership: "component",
    read: () => "draft label",
  })

  const bridge = createAgentBridge(registry)

  expect(bridge.snapshot()).toMatchObject([
    {
      choices: [
        { label: "Save", value: "save" },
        { label: "draft label", value: "draft label" },
      ],
      label: "Sections",
      value: "draft label",
    },
  ])

  expect(name).toEqual({
    hasHiddenText: false,
    text: "Save",
  })

  // The same read again, with nothing changed, is still whole.
  expect(bridge.snapshot()).toMatchObject([
    { value: "draft label" },
  ])
}

test.each(EXCLUDED_SOURCES)(
  "an excluded element is never read through $source: the name is the rest, with no hidden text, and an unrelated choice with its text stays visible",
  ({ html }) => {
    const container = mount(`
    ${html}
    <button id="other">draft label</button>
  `)

    expectNeverRead(
      container,
      find(container, "#subject"),
      find(container, "#excluded"),
    )
  },
)

test.each([
  { attributes: "", slot: "visible" },
  {
    attributes: ' aria-hidden="true"',
    slot: "aria-hidden",
  },
])(
  "an excluded $slot slot forwarded through a nested open shadow root is never read: the name is the rest, with no hidden text, and an unrelated choice with its text stays visible",
  ({ attributes }) => {
    const container = mount(`
    <div id="subject" role="option">draft label</div>
    <button id="other">draft label</button>
  `)

    const subject = find(container, "#subject")

    // The option forwards its own text through its slot into an inner
    // host's slot, so flattening the inner slot gives the text with no
    // sign of the outer one between.
    const outer = subject.attachShadow({ mode: "open" })

    outer.innerHTML = `<inner-host><slot id="excluded"${attributes}></slot></inner-host><span>Save</span>`

    const inner = find(outer, "inner-host").attachShadow({
      mode: "open",
    })

    inner.innerHTML = "<slot></slot>"

    const excluded = find(outer, "#excluded")

    expect(
      (find(inner, "slot") as HTMLSlotElement)
        .assignedNodes({ flatten: true })
        .map((node) => node.textContent),
    ).toEqual(["draft label"])

    expectNeverRead(container, subject, excluded)
  },
)

test.each([
  { attributes: "", slot: "visible" },
  {
    attributes: ' aria-hidden="true"',
    slot: "aria-hidden",
  },
])(
  "an excluded $slot slot in a closed root no region names, forwarded through the option's own open root, is never read",
  ({ attributes }) => {
    const container = mount(`
    <div id="closed-host">draft label</div>
    <button id="other">draft label</button>
  `)

    // The option and its excluded slot sit in a closed root, so the
    // text's own assigned slot cannot be read from the text.
    const closed = find(
      container,
      "#closed-host",
    ).attachShadow({
      mode: "closed",
    })

    closed.innerHTML = `<div id="subject" role="option"><slot id="excluded"${attributes}></slot></div>`

    const subject = find(closed, "#subject")

    subject.attachShadow({ mode: "open" }).innerHTML =
      "<slot></slot><span>Save</span>"

    expectNeverRead(
      container,
      subject,
      find(closed, "#excluded"),
    )
  },
)

/**
 * `count` slots, each the only fallback of the one before, in `parent`,
 * with `text` at the bottom, built without the parser's nesting limit.
 */
const nestFallbackSlots = (
  parent: Element,
  count: number,
  text: string,
) => {
  let current = parent

  for (let index = 0; index < count; index += 1) {
    current = current.appendChild(
      document.createElement("slot"),
    )
  }

  current.append(text)
}

/**
 * An option in an open root, with `slot` as its one light child: the
 * option's own open root forwards it, then shows `Save`.
 */
const mountForwardedSlot = (container: Element) => {
  const host = find(container, "#host")

  const root = host.attachShadow({ mode: "open" })

  const subject = root.appendChild(
    document.createElement("div"),
  )

  subject.setAttribute("role", "option")

  const slot = subject.appendChild(
    document.createElement("slot"),
  )

  subject.attachShadow({ mode: "open" }).innerHTML =
    "<slot></slot><span>Save</span>"

  return { slot, subject }
}

test("an excluded slot's 4,096 nested fallback slots are never entered", () => {
  const container = mount(`
    <div id="host"></div>
    <button id="other">draft label</button>
  `)

  const { slot, subject } = mountForwardedSlot(container)

  nestFallbackSlots(slot, 4096, "draft label")

  expectNeverRead(container, subject, slot)
})

test("slots nested past the limit, with nothing excluded, give no text, make only that name hidden, and withhold nothing else", () => {
  const container = mount(`
    <div id="host"></div>
    <button id="other">draft label</button>
  `)

  const { slot, subject } = mountForwardedSlot(container)

  nestFallbackSlots(slot, 4200, "draft label")

  expect(readNameFromDom(subject)).toEqual({
    hasHiddenText: true,
    text: "Save",
  })

  const registry = createAgentRegistry({
    generation: "test",
  })

  registry.register({
    component: "Tabs",
    getChoices: () => [
      {
        label: readNameFromDom(subject).text,
        value: "save",
      },
      {
        label: readAgentName(find(container, "#other")),
        value: "draft label",
      },
    ],
    kind: "singlePicker",
    label: "Sections",
    ownership: "component",
    read: () => "draft label",
  })

  expect(
    createAgentBridge(registry).snapshot(),
  ).toMatchObject([
    {
      choices: [
        { label: "Save", value: "save" },
        { label: "draft label", value: "draft label" },
      ],
      value: "draft label",
    },
  ])
})

/**
 * An option in a listbox, in a closed root no region names, whose own
 * open root renders `optionRoot`. The closed root's host holds
 * `hostContent`, which its slot `#forward`, the option's one child,
 * forwards into the option; with no `#forward`, the option's own slots
 * show their fallback.
 */
const mountClosedOption = ({
  forwardAttributes = "",
  hasForward = true,
  hostContent = "draft label",
  optionRoot = "<slot></slot><span>Save</span>",
}: {
  forwardAttributes?: string
  hasForward?: boolean
  hostContent?: string
  optionRoot?: string
}) => {
  const container = mount(`
    <div id="closed-host">${hostContent}</div>
    <button id="other">draft label</button>
  `)

  const closed = find(
    container,
    "#closed-host",
  ).attachShadow({
    mode: "closed",
  })

  const forward = hasForward
    ? `<slot id="forward"${forwardAttributes}></slot>`
    : ""

  closed.innerHTML = `<div role="listbox"><div id="subject" role="option">${forward}</div></div>`

  const subject = find(closed, "#subject")

  subject.attachShadow({ mode: "open" }).innerHTML =
    optionRoot

  return { closed, container, subject }
}

/** The bridge's output for one picker whose one choice is `label`. */
const snapshotOneChoice = (readLabel: () => string) => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  registry.register({
    component: "Tabs",
    getChoices: () => [
      { label: readLabel(), value: "save" },
    ],
    kind: "singlePicker",
    label: "Sections",
    ownership: "component",
    read: () => "save",
  })

  return createAgentBridge(registry).snapshot()
}

test.each([
  { mark: 'aria-hidden="true"' },
  { mark: "data-agent-hidden" },
  { mark: "data-agent-secret" },
])(
  "a forwarding slot under $mark, in a closed root no region names, hides what it forwards",
  async ({ mark }) => {
    const { subject } = mountClosedOption({
      forwardAttributes: ` ${mark}`,
    })

    expect(readNameFromDom(subject)).toEqual({
      hasHiddenText: true,
      text: "Save",
    })

    // Only Chromium's own mark changes its name.
    expect((await readChromiumText(subject)).name).toBe(
      mark === 'aria-hidden="true"'
        ? "Save"
        : "draft label Save",
    )

    const snapshot = snapshotOneChoice(
      () => readNameFromDom(subject).text,
    )

    expect(JSON.stringify(snapshot)).not.toContain("draft")

    expect(snapshot).toMatchObject([
      { choices: [{ label: "Save" }] },
    ])
  },
)

test("an excluded element a closed root no region names assigns into the option is never read", () => {
  const { closed, container, subject } = mountClosedOption({
    hostContent: '<span id="excluded">draft label</span>',
  })

  // Its own chain does not reach the option without the closed root.
  expect(closed.querySelector("#excluded")).toBeNull()

  expectNeverRead(
    container,
    subject,
    find(container, "#excluded"),
  )
})

test("a fallback branch nested past the limit gives nothing, and its siblings keep their text, as Chromium's do", async () => {
  const { container, subject } = mountClosedOption({
    hasForward: false,
    hostContent: "",
    optionRoot:
      "<slot>Visible sibling</slot><span>Save</span>",
  })

  const slot = find(
    subject.shadowRoot as ShadowRoot,
    "slot",
  )

  nestFallbackSlots(slot, 4200, "draft label")

  expect(readNameFromDom(subject)).toEqual({
    hasHiddenText: true,
    text: "Visible sibling Save",
  })

  // Chromium keeps the sibling too, and stops at the deep branch.
  expect((await readChromiumText(subject)).name).toBe(
    "Visible sibling",
  )

  // None of the deep branch is kept, so an unrelated choice with its
  // text, and the value, stay shown.
  const registry = createAgentRegistry({
    generation: "test",
  })

  registry.register({
    component: "Tabs",
    getChoices: () => [
      {
        label: readNameFromDom(subject).text,
        value: "save",
      },
      {
        label: readAgentName(find(container, "#other")),
        value: "draft label",
      },
    ],
    kind: "singlePicker",
    label: "Sections",
    ownership: "component",
    read: () => "draft label",
  })

  expect(
    createAgentBridge(registry).snapshot(),
  ).toMatchObject([
    {
      choices: [
        { label: "Visible sibling Save", value: "save" },
        { label: "draft label", value: "draft label" },
      ],
      value: "draft label",
    },
  ])
})

test.each([{ display: "block" }, { display: "contents" }])(
  "a fallback slot whose display is $display sets its words apart, as Chromium does",
  async ({ display }) => {
    const { subject } = mountClosedOption({
      hasForward: false,
      hostContent: "",
      optionRoot: `<slot>One<slot style="display: ${display}">Two</slot>Three</slot><span> Save</span>`,
    })

    expect(readNameFromDom(subject)).toEqual({
      hasHiddenText: false,
      text: "One Two Three Save",
    })

    expect((await readChromiumText(subject)).name).toBe(
      "One Two Three Save",
    )

    expect(
      snapshotOneChoice(
        () => readNameFromDom(subject).text,
      ),
    ).toMatchObject([
      { choices: [{ label: "One Two Three Save" }] },
    ])

    // An inline slot sets nothing apart, in both.
    const inline = mountClosedOption({
      hasForward: false,
      hostContent: "",
      optionRoot: `<slot>One<slot style="display: inline">Two</slot>Three</slot><span> Save</span>`,
    }).subject

    expect(readNameFromDom(inline).text).toBe(
      "OneTwoThree Save",
    )

    expect((await readChromiumText(inline)).name).toBe(
      "OneTwoThree Save",
    )
  },
)

test("an SVG element named slot, assigned to a slot, is read as an ordinary element, which outside an svg renders nothing, as in Chromium", async () => {
  const { subject } = mountClosedOption({ hostContent: "" })

  const forward = subject.querySelector("#forward")

  const svgSlot = document.createElementNS(
    "http://www.w3.org/2000/svg",
    "slot",
  )

  svgSlot.textContent = "draft label"

  // In place of the forwarding slot, as the option's own child.
  forward?.replaceWith(svgSlot)

  expect(readNameFromDom(subject)).toEqual({
    hasHiddenText: true,
    text: "Save",
  })

  expect((await readChromiumText(subject)).name).toBe(
    "Save",
  )

  expect(
    JSON.stringify(
      snapshotOneChoice(
        () => readNameFromDom(subject).text,
      ),
    ),
  ).not.toContain("draft")
})

test("an option moved into another closed root during a read is read again in that root, and is never judged by the roots it left", () => {
  const container = mount(`
    <div id="host-a">Draft</div>
    <div id="host-b">Draft</div>
  `)

  const rootA = find(container, "#host-a").attachShadow({
    mode: "closed",
  })

  // The replacement slot takes host A's text once the option leaves.
  rootA.innerHTML = `<div role="listbox"><div id="subject" role="option"><slot id="forward"></slot></div></div><slot id="replacement"></slot>`

  const rootB = find(container, "#host-b").attachShadow({
    mode: "closed",
  })

  rootB.innerHTML = `<div id="list-b" role="listbox"></div>`

  const subject = find(rootA, "#subject")

  subject.attachShadow({ mode: "open" }).innerHTML =
    "<slot></slot><span>Save</span>"

  expect(readNameFromDom(subject).text).toBe("Draft Save")

  let isMoved = false

  const snapshot = snapshotOneChoice(() => {
    const { text } = readNameFromDom(subject)

    // After the name is read: the option, with its forwarding slot,
    // moves into root B, where that slot is secret.
    if (!isMoved) {
      isMoved = true

      find(subject, "#forward").setAttribute(
        "data-agent-secret",
        "",
      )

      find(rootB, "#list-b").append(subject)
    }

    return text
  })

  expect(JSON.stringify(snapshot)).not.toContain("Draft")

  expect(readNameFromDom(subject)).toEqual({
    hasHiddenText: true,
    text: "Save",
  })
})

test("under an svg, only SVG elements whose children render give text: a slot inside one gives none, as in Chromium, while text, foreignObject content, and the svg's title still read", async () => {
  const { subject: underSlot } = mountClosedOption({
    hasForward: false,
    hostContent: "",
    optionRoot:
      "<svg><slot><text>Draft</text></slot></svg><span>Save</span>",
  })

  expect(readNameFromDom(underSlot)).toEqual({
    hasHiddenText: true,
    text: "Save",
  })

  expect((await readChromiumText(underSlot)).name).toBe(
    "Save",
  )

  expect(
    JSON.stringify(
      snapshotOneChoice(
        () => readNameFromDom(underSlot).text,
      ),
    ),
  ).not.toContain("Draft")

  // Its title names the svg, in both.
  const titled = mountClosedOption({
    hasForward: false,
    hostContent: "",
    optionRoot:
      "<svg><title>Close</title></svg> <span>Save</span>",
  }).subject

  expect(readNameFromDom(titled)).toEqual({
    hasHiddenText: false,
    text: "Close Save",
  })

  expect((await readChromiumText(titled)).name).toBe(
    "Close Save",
  )

  // Text and foreignObject content render, slotted in too.
  const { subject: drawn } = mountClosedOption({
    hostContent: "Slotted",
    optionRoot:
      "<svg><g><text>Drawn</text></g><foreignObject><slot></slot></foreignObject></svg><span>Save</span>",
  })

  expect(readNameFromDom(drawn)).toEqual({
    hasHiddenText: false,
    text: "Drawn Slotted Save",
  })
})

test("a slot's own aria-label does not stand for what it renders, as in Chromium", async () => {
  const { subject } = mountClosedOption({
    hasForward: false,
    hostContent: "",
    optionRoot:
      '<slot><slot aria-label="Slot label">Draft</slot></slot><span>Save</span>',
  })

  expect(readNameFromDom(subject)).toEqual({
    hasHiddenText: false,
    text: "Draft Save",
  })

  expect((await readChromiumText(subject)).name).toBe(
    "Draft Save",
  )
})

/**
 * A button holding `Prefix`, `count` nested spans around `Deep`, and
 * `Save`, with the innermost span.
 */
const mountNestedSpans = (count: number) => {
  const button = mount("<button>Prefix </button>")
    .firstElementChild as HTMLButtonElement

  let current: Element = button

  for (let index = 0; index < count; index += 1) {
    current = current.appendChild(
      document.createElement("span"),
    )
  }

  current.append("Deep")

  button.append(" Save")

  return { button, innermost: current }
}

test("content hundreds of levels deep is read whole, as in Chromium", async () => {
  const shallow = mountNestedSpans(512)

  expect(readNameFromDom(shallow.button)).toEqual({
    hasHiddenText: false,
    text: "Prefix Deep Save",
  })

  expect(
    (await readChromiumText(shallow.button)).name,
  ).toBe("Prefix Deep Save")
})

test("content thousands of levels deep is read whole: the walk keeps its own stack, so the call stack is no limit", () => {
  expect(
    readNameFromDom(mountNestedSpans(4000).button),
  ).toEqual({
    hasHiddenText: false,
    text: "Prefix Deep Save",
  })
})

test("an excluded element past an old limit of 512 levels makes nothing hidden", () => {
  const excluded = mountNestedSpans(513)

  expect(
    readNameFromDom(excluded.button, excluded.innermost),
  ).toEqual({ hasHiddenText: false, text: "Prefix Save" })
})

test("a closed root attached during a read, which its region then names, makes the read run again with that root", () => {
  const container = mount(`
    <div id="option" role="option"><span id="wrapper">Draft</span></div>
  `)

  const option = find(container, "#option")

  option.attachShadow({ mode: "open" }).innerHTML =
    "<span>Save</span> <slot></slot>"

  const roots: ShadowRoot[] = []

  const registry = createAgentRegistry({
    generation: "test",
  })

  const region = registry.registerRegion({
    getShadowRoots: () => roots,
  })

  let isAttached = false

  registry.register(
    {
      component: "Tabs",
      getChoices: () => {
        const { text } = readNameFromDom(option)

        // After the name is read: the wrapper takes a closed root whose
        // one slot is secret, and the region names it.
        if (!isAttached) {
          isAttached = true

          const closed = find(
            container,
            "#wrapper",
          ).attachShadow({
            mode: "closed",
          })

          closed.innerHTML =
            "<slot data-agent-secret></slot>"

          roots.push(closed)
        }

        return [{ label: text, value: "save" }]
      },
      kind: "singlePicker",
      label: "Sections",
      ownership: "component",
      read: () => "save",
    },
    { parent: region.node },
  )

  const bridge = createAgentBridge(registry)

  expect(JSON.stringify(bridge.snapshot())).not.toContain(
    "Draft",
  )

  expect(bridge.snapshot()).toMatchObject([
    { choices: [{ label: "Save" }] },
  ])
})

test.each([
  "slot",
  "use",
  "symbol",
  "defs",
  "mask",
  "clipPath",
  "pattern",
])(
  "an SVG %s, which SVG does not draw, gives nothing: neither its text nor its own aria-label, as in Chromium",
  async (localName) => {
    const { subject } = mountClosedOption({
      hasForward: false,
      hostContent: "",
      optionRoot: `<svg><${localName} aria-label="Draft attribute"><text>Draft child</text></${localName}></svg> <span>Save</span>`,
    })

    expect(
      find(subject.shadowRoot as ShadowRoot, "svg")
        .firstElementChild?.localName,
    ).toBe(localName)

    expect(readNameFromDom(subject)).toEqual({
      hasHiddenText: true,
      text: "Save",
    })

    expect((await readChromiumText(subject)).name).toBe(
      "Save",
    )

    expect(
      JSON.stringify(
        snapshotOneChoice(
          () => readNameFromDom(subject).text,
        ),
      ),
    ).not.toContain("Draft")
  },
)

test("a drawn SVG element's title names it, and its desc names nothing unless a name points at it, as in Chromium", async () => {
  const container = mount(`
    <div role="listbox">
      <div id="by-title" role="option" aria-labelledby="glyph"><svg><g role="img"><title id="glyph">Glyph</title><rect width="10" height="10"></rect></g></svg><span>Save</span></div>
      <div id="with-desc" role="option"><svg><g><desc>Described</desc><rect width="10" height="10"></rect></g></svg> <span>Save</span></div>
      <div id="by-desc" role="option" aria-labelledby="described"><svg><g><desc id="described">Described</desc><rect width="10" height="10"></rect></g></svg> <span>Other</span></div>
    </div>
    <svg><a id="link" href="#details"><title>Details</title><rect width="10" height="10"></rect></a></svg>
  `)

  const expected = [
    ["#by-title", "Glyph"],
    ["#link", "Details"],
    ["#with-desc", "Save"],
    ["#by-desc", "Described"],
  ] as const

  const elements = expected.map(([selector]) =>
    find(container, selector),
  )

  // One batch: each protocol round trip is slow on a busy runner.
  const chromium = await readChromiumTexts(elements)

  expect(
    elements.map((element, index) => [
      expected[index]?.[0],
      readNameFromDom(element),
      chromium[index]?.name,
    ]),
  ).toEqual(
    expected.map(([selector, name]) => [
      selector,
      { hasHiddenText: false, text: name },
      name,
    ]),
  )
})

test("an HTML slot named through aria-labelledby gives what it renders, never its own aria-label, as in Chromium", async () => {
  const container = mount('<div id="host"></div>')

  const root = find(container, "#host").attachShadow({
    mode: "open",
  })

  root.innerHTML = `<button aria-labelledby="choice"><slot id="choice" aria-label="Slot label">Draft</slot></button>`

  const button = find(root, "button")

  expect(readNameFromDom(button)).toEqual({
    hasHiddenText: false,
    text: "Draft",
  })

  expect((await readChromiumText(button)).name).toBe(
    "Draft",
  )

  expect(
    JSON.stringify(
      snapshotOneChoice(() => readNameFromDom(button).text),
    ),
  ).not.toContain("Slot label")
})

test("an SVG switch draws only its first child whose conditions hold, as Chromium lays it out, and the others give nothing", () => {
  const { subject } = mountClosedOption({
    hasForward: false,
    hostContent: "",
    optionRoot: `<svg width="200" height="40"><switch><text id="language" systemLanguage="zz" aria-label="Draft label" y="20">Draft</text><text id="extension" requiredExtensions="" y="20">Draft</text><text id="public" y="20">Public</text><text id="after" y="20">Draft</text></switch></svg> <span>Save</span>`,
  })

  const root = subject.shadowRoot as ShadowRoot

  // Chromium draws the one branch, and none of the others.
  expect(
    ["#language", "#extension", "#public", "#after"].map(
      (selector) =>
        find(root, selector).getBoundingClientRect().width >
        0,
    ),
  ).toEqual([false, false, true, false])

  expect(readNameFromDom(subject)).toEqual({
    hasHiddenText: true,
    text: "Public Save",
  })

  expect(
    JSON.stringify(
      snapshotOneChoice(
        () => readNameFromDom(subject).text,
      ),
    ),
  ).not.toContain("Draft")
})

test("a document change the region's roots callback makes at the end of a read makes the read run again", () => {
  const container = mount(
    `<div id="option" role="option">Draft</div>`,
  )

  const option = find(container, "#option")

  const registry = createAgentRegistry({
    generation: "test",
  })

  let calls = 0

  const region = registry.registerRegion({
    getShadowRoots: () => {
      calls += 1

      // The second call, at the end of the first read, renames the
      // option once, and gives the same roots.
      if (calls === 2) {
        option.textContent = "Final"
      }

      return []
    },
  })

  registry.register(
    {
      component: "Tabs",
      // Read past the engine, so only the document's observer can
      // see the change.
      getChoices: () => [
        { label: option.textContent ?? "", value: "save" },
      ],
      kind: "singlePicker",
      label: "Sections",
      ownership: "component",
      read: () => "save",
    },
    { parent: region.node },
  )

  expect(
    createAgentBridge(registry).snapshot(),
  ).toMatchObject([{ choices: [{ label: "Final" }] }])

  // Two reads, each calling it at its start and its end.
  expect(calls).toBe(4)
})

/** Whether the browser drew each element: a client rect, of any size. */
const readDrawn = (
  container: ParentNode,
  selectors: string[],
) =>
  selectors.map(
    (selector) =>
      find(container, selector).getClientRects().length > 0,
  )

test("an SVG switch branch the browser did not draw gives nothing, whatever its systemLanguage says, at any depth, as in Chromium", async () => {
  const container = mount(`
    <div role="listbox">
      <div id="flat" role="option"><svg><switch><rect id="flat-first" systemLanguage="zz,en-US" aria-label="Graphic" width="10" height="10"></rect><rect id="flat-second" aria-label="Second" width="10" height="10"></rect></switch></svg> <span>Save</span></div>
      <div id="nested" role="option"><svg><switch><switch systemLanguage="zz,en-US"><rect id="nested-first" aria-label="Graphic" width="10" height="10"></rect></switch><rect id="nested-second" aria-label="Second" width="10" height="10"></rect></switch></svg> <span>Save</span></div>
    </div>
  `)

  expect(navigator.language).toBe("en-US")

  // Chromium draws the second branch, and not the first.
  expect(
    readDrawn(container, [
      "#flat-first",
      "#flat-second",
      "#nested-first",
      "#nested-second",
    ]),
  ).toEqual([false, true, false, true])

  for (const selector of ["#flat-first", "#nested-first"]) {
    expect([
      selector,
      (await readChromiumText(find(container, selector)))
        .name,
    ]).toEqual([selector, ""])
  }

  for (const selector of ["#flat", "#nested"]) {
    const option = find(container, selector)

    expect([selector, readNameFromDom(option)]).toEqual([
      selector,
      { hasHiddenText: true, text: "Second Save" },
    ])

    expect(
      JSON.stringify(
        snapshotOneChoice(
          () => readNameFromDom(option).text,
        ),
      ),
    ).not.toContain("Graphic")
  }
})

test("a conditional SVG group the browser did not draw names nothing, even through aria-labelledby", () => {
  const container = mount(`
    <div role="listbox">
      <div id="option" role="option" aria-labelledby="graphic"><svg><g id="group" systemLanguage="zz"><title id="graphic">Graphic</title><rect width="10" height="10"></rect></g></svg> <span>Save</span></div>
    </div>
  `)

  expect(readDrawn(container, ["#group"])).toEqual([false])

  const option = find(container, "#option")

  // Chromium's name reads a hidden aria-labelledby target; the
  // engine's never does, so the name falls back to the content.
  expect(readNameFromDom(option)).toEqual({
    hasHiddenText: true,
    text: "Save",
  })

  expect(
    JSON.stringify(
      snapshotOneChoice(() => readNameFromDom(option).text),
    ),
  ).not.toContain("Graphic")
})

test("an SVG use that draws keeps its own aria-label, as in Chromium, and a switch's undrawn branch after it gives nothing", async () => {
  const container = mount(`
    <svg width="0" height="0"><defs><rect id="target" width="10" height="10"></rect></defs></svg>
    <div role="listbox">
      <div id="plain" role="option"><svg><use id="plain-use" href="#target" aria-label="Graphic"></use></svg> <span>Save</span></div>
      <div id="switched" role="option"><svg><switch><use id="switched-use" href="#target" aria-label="Graphic"></use><rect id="fallback" aria-label="Fallback" width="10" height="10"></rect></switch></svg> <span>Save</span></div>
    </div>
  `)

  expect(
    ["#plain-use", "#switched-use"].map(
      (selector) =>
        find(container, selector).getBoundingClientRect()
          .width,
    ),
  ).toEqual([10, 10])

  expect(readDrawn(container, ["#fallback"])).toEqual([
    false,
  ])

  const selectors = [
    "#plain-use",
    "#switched-use",
    "#fallback",
  ]

  // One batch: each protocol round trip is slow on a busy runner.
  const chromium = await readChromiumTexts(
    selectors.map((selector) => find(container, selector)),
  )

  expect(
    selectors.map((selector, index) => [
      selector,
      chromium[index]?.name,
      readNameFromDom(find(container, selector)).text,
    ]),
  ).toEqual([
    ["#plain-use", "Graphic", "Graphic"],
    ["#switched-use", "Graphic", "Graphic"],
    ["#fallback", "", ""],
  ])

  expect(
    readNameFromDom(find(container, "#plain")),
  ).toEqual({
    hasHiddenText: false,
    text: "Graphic Save",
  })

  expect(
    readNameFromDom(find(container, "#switched")),
  ).toEqual({ hasHiddenText: true, text: "Graphic Save" })
})

test("light-DOM text a closed root no region names renders in no slot gives nothing, as in Chromium", async () => {
  const container = mount(`
    <div role="listbox">
      <div id="option" role="option">Draft <span slot="label">Save</span> <span id="draft">Draft</span></div>
    </div>
  `)

  const option = find(container, "#option")

  option.attachShadow({
    mode: "closed",
  }).innerHTML = `<slot name="label"></slot>`

  // Neither the text in the host nor the element beside it is drawn.
  const range = document.createRange()

  range.selectNodeContents(option.firstChild as Text)

  expect([
    range.getClientRects().length,
    ...readDrawn(container, ["#draft"]),
  ]).toEqual([0, false])

  expect((await readChromiumText(option)).name).toBe("Save")

  expect(readNameFromDom(option)).toEqual({
    hasHiddenText: true,
    text: "Save",
  })

  expect(
    JSON.stringify(
      snapshotOneChoice(() => readNameFromDom(option).text),
    ),
  ).not.toContain("Draft")
})

/**
 * Each option's name from the engine and from Chromium, read in one
 * batch, since each protocol round trip is slow on a busy runner.
 */
const readNamesBothWays = async (container: ParentNode) => {
  const options = [
    ...container.querySelectorAll("[role=option]"),
  ]

  const chromium = await readChromiumTexts(options)

  return {
    chromium: options.map((option, index) => [
      option.id,
      chromium[index]?.name,
    ]),
    engine: options.map((option) => [
      option.id,
      readNameFromDom(option).text,
    ]),
  }
}

/** An option for each `display` value, named "Draft Save". */
const mountDisplays = (displays: readonly string[]) =>
  mount(`
    <div role="listbox">
      ${displays.map((display) => `<div id="display-${display}" role="option"><span style="display: ${display}">Draft</span> <span>Save</span></div>`).join("")}
    </div>
  `)

test("a source is shown when the browser lays it out, for every inline-level display value, none, and at zero size, as in Chromium", async () => {
  const container = mountDisplays([
    "inline",
    "inline-block",
    "inline-flex",
    "ruby",
    "contents",
    "none",
    "math",
  ])

  find(container, "[role=listbox]").insertAdjacentHTML(
    "beforeend",
    `<div id="zero-size" role="option"><span style="display: inline-block; width: 0; height: 0; overflow: hidden">Draft</span> <span>Save</span></div>`,
  )

  const { chromium, engine } =
    await readNamesBothWays(container)

  expect(engine).toEqual(chromium)
})

test("a source is shown when the browser lays it out, for every block-level display value, as in Chromium", async () => {
  const container = mountDisplays([
    "block",
    "flex",
    "grid",
    "table",
    "table-cell",
    "table-row",
    "list-item",
    "flow-root",
  ])

  const { chromium, engine } =
    await readNamesBothWays(container)

  expect(engine).toEqual(chromium)
})

test("a source is shown when the browser lays it out, for a closed or open details and content-visibility, as in Chromium", async () => {
  const container = mount(`
    <div role="listbox">
      <div id="closed-details" role="option"><details><summary>Summary</summary>Draft <span>Draft</span></details> <span>Save</span></div>
      <div id="open-details" role="option"><details open><summary>Summary</summary>Draft</details> <span>Save</span></div>
      <div id="content-hidden" role="option"><div style="content-visibility: hidden">Draft</div> <span>Save</span></div>
      <div id="until-found" role="option"><div hidden="until-found">Draft</div> <span>Save</span></div>
    </div>
    <div style="height: 5000px"></div>
    <div role="listbox">
      <div id="offscreen-auto" role="option"><div style="content-visibility: auto">Draft <span>Draft</span></div> <span>Save</span></div>
    </div>
  `)

  const { chromium, engine } =
    await readNamesBothWays(container)

  expect(engine).toEqual(chromium)
})

test("a source is shown when the browser lays it out, through nested open roots, as in Chromium", async () => {
  const container = mount(`
    <div role="listbox">
      <div id="nested-roots" role="option"><span>Save</span></div>
    </div>
  `)

  // An open root inside an open root, whose inner slot is not
  // displayed.
  const outer = find(
    container,
    "#nested-roots",
  ).attachShadow({
    mode: "open",
  })

  outer.innerHTML = `<span id="inner-host"><b>Light</b></span> <slot></slot>`

  find(outer, "#inner-host").attachShadow({
    mode: "open",
  }).innerHTML =
    `<i>Inner</i> <slot style="display: none"></slot>`

  const { chromium, engine } =
    await readNamesBothWays(container)

  expect(engine).toEqual(chromium)
})

test("a source the browser did not lay out stays hidden under an onscreen content-visibility: auto ancestor, which closes no panel, as in Chromium", async () => {
  const container = mount(`
    <div style="content-visibility: auto">
      <div role="listbox">
        <div id="details" role="option"><details><summary>Visible</summary>Hidden</details></div>
      </div>
    </div>
  `)

  const option = find(container, "#details")

  // `content-visibility: auto` skips its content until a frame finds
  // it near the viewport.
  for (const _ of [1, 2]) {
    await new Promise(requestAnimationFrame)
  }

  expect((await readChromiumText(option)).name).toBe(
    "Visible",
  )

  expect(readNameFromDom(option)).toEqual({
    hasHiddenText: true,
    text: "Visible",
  })
})

const WRAPPERS = {
  bare: "Wrapped",
  beside: `<span style="display: contents">Wrapped</span><i></i>`,
  contents: `<span style="display: contents">Wrapped</span>`,
  nested: `<span style="display: contents"><span style="display: contents">Wrapped</span></span>`,
  normal: `<span>Wrapped</span>`,
}

const mountRegions = (where: string) =>
  `<div role="listbox">${Object.entries(WRAPPERS)
    .map(
      ([kind, html]) =>
        `<div id="${where}-${kind}" role="option"><div style="content-visibility: auto">${html}</div></div>`,
    )
    .join("")}</div>`

test("text in a content-visibility: auto region is drawn wherever the region lays out its content, as in Chromium, when an element with a box in it can say so; text with none to ask, bare or in display: contents wrappers, is drawn only strictly onscreen", async () => {
  const container = mount(`
    ${mountRegions("onscreen")}
    <div style="height: ${innerHeight + 40}px"></div>
    ${mountRegions("near")}
    <div style="height: ${innerHeight * 3}px"></div>
    ${mountRegions("far")}
  `)

  // `content-visibility: auto` skips its content until a frame finds
  // it near the viewport.
  for (const _ of [1, 2]) {
    await new Promise(requestAnimationFrame)
  }

  const { chromium, engine } =
    await readNamesBothWays(container)

  const expectNames = (isUnaskedShown: boolean) =>
    ["onscreen", "near", "far"].flatMap((where) =>
      Object.keys(WRAPPERS).map((kind) => [
        `${where}-${kind}`,
        where === "far" ||
        (where === "near" &&
          UNASKED_WRAPPERS.has(kind) &&
          !isUnaskedShown)
          ? ""
          : "Wrapped",
      ]),
    )

  expect(chromium).toEqual(expectNames(true))

  // A region whose content has no element with a box cannot say
  // whether it skips, so its text is drawn only where the region is
  // strictly onscreen. Just below the fold Chromium draws it too, and
  // the engine hides it.
  expect(engine).toEqual(expectNames(false))
})

/** Wrappers whose region renders no element with a box to ask. */
const UNASKED_WRAPPERS = new Set([
  "bare",
  "contents",
  "nested",
])

test("an onscreen list item that is a content-visibility: auto region holding its label alone is named by it, as in Chromium", async () => {
  const container = mount(`
    <ul role="listbox">
      <li id="first" role="option" style="content-visibility: auto">Label</li>
      <li id="second" role="option" style="content-visibility: auto">Other <span style="display: contents">label</span></li>
    </ul>
  `)

  for (const _ of [1, 2]) {
    await new Promise(requestAnimationFrame)
  }

  const { chromium, engine } =
    await readNamesBothWays(container)

  expect(chromium).toEqual([
    ["first", "Label"],
    ["second", "Other label"],
  ])

  expect(engine).toEqual(chromium)
})

/**
 * A `content-visibility: auto` region holding text alone, onscreen,
 * under what the engine cannot follow, or scrolled out of a scroller.
 */
const UNFOLLOWED_REGIONS = {
  clipPath: `<div style="clip-path: inset(0 0 100% 0)"><div style="content-visibility: auto">Owned</div></div>`,
  fixed: `<div style="position: fixed; top: 0; left: 0"><div style="content-visibility: auto">Owned</div></div>`,
  scrolled: `<div class="scroller" style="overflow: auto; height: 40px"><div style="content-visibility: auto">Owned</div><div style="height: 400px"></div></div>`,
}

test("text alone in an onscreen content-visibility: auto region under a clip path or a fixed element, or just scrolled out of a scroller, is hidden, where Chromium draws it: the engine shows less", async () => {
  const container = mount(`
    <div role="listbox">
      ${Object.entries(UNFOLLOWED_REGIONS)
        .map(
          ([kind, html]) =>
            `<div id="${kind}" role="option">${html}</div>`,
        )
        .join("")}
    </div>
  `)

  find(container, ".scroller").scrollTop = 200

  for (const _ of [1, 2]) {
    await new Promise(requestAnimationFrame)
  }

  const options = Object.keys(UNFOLLOWED_REGIONS).map(
    (kind) => find(container, `#${kind}`),
  )

  const chromium = await readChromiumTexts(options)

  expect(
    options.map((option) => [
      option.id,
      readNameFromDom(option),
    ]),
  ).toEqual(
    options.map(({ id }) => [
      id,
      { hasHiddenText: true, text: "" },
    ]),
  )

  // Chromium draws each: a clip path and a fixed position do not stop
  // it, and a region just scrolled out of a scroller is within its
  // margin. The engine shows less.
  expect(chromium.map(({ name }) => name)).toEqual([
    "Owned",
    "Owned",
    "Owned",
  ])
})

test("a content-visibility: auto region asks the elements a slot in it renders, as in Chromium", async () => {
  const container = mount(`
    <div role="listbox"><div id="slot-onscreen" role="option">Owned <b>Bold</b></div></div>
    <div style="height: ${innerHeight * 3}px"></div>
    <div role="listbox"><div id="slot-far" role="option">Owned <b>Bold</b></div></div>
  `)

  const options = ["#slot-onscreen", "#slot-far"].map(
    (selector) => find(container, selector),
  )

  // Light-DOM text renders through the slot, whose parent is the
  // region: only the slotted `<b>` has a box to ask.
  for (const option of options) {
    option.attachShadow({
      mode: "open",
    }).innerHTML = `<div style="content-visibility: auto"><slot></slot></div>`
  }

  for (const _ of [1, 2]) {
    await new Promise(requestAnimationFrame)
  }

  const chromium = await readChromiumTexts(options)

  expect(
    options.map((option, index) => [
      option.id,
      chromium[index]?.name,
      readNameFromDom(option).text,
    ]),
  ).toEqual([
    ["slot-onscreen", "Owned Bold", "Owned Bold"],
    ["slot-far", "", ""],
  ])
})

/**
 * A `content-visibility: auto` region whose only content is text,
 * within a viewport's height of the viewport but clipped out by an
 * element above it, so Chromium skips it.
 */
const CLIPPED_REGIONS = {
  auto: `<div style="overflow: auto; height: 35px"><div style="height: 1400px"></div><div style="content-visibility: auto; contain-intrinsic-size: 20px">Owned</div></div>`,
  clip: `<div style="overflow: clip; height: 35px"><div style="height: 1400px"></div><div style="content-visibility: auto; contain-intrinsic-size: 20px">Owned</div></div>`,
  nested: `<div style="content-visibility: auto; overflow: clip; height: 35px"><div style="height: 1400px"></div><div style="content-visibility: auto; contain-intrinsic-size: 20px">Owned</div></div>`,
}

test("text alone in a content-visibility: auto region that a clipping element above skips, in a clip, a scroller, or another region, is hidden, as in Chromium", async () => {
  const container = mount(`
    <div role="listbox">
      ${Object.entries(CLIPPED_REGIONS)
        .map(
          ([kind, html]) =>
            `<div id="${kind}" role="option">${html}</div>`,
        )
        .join("")}
    </div>
  `)

  for (const _ of [1, 2]) {
    await new Promise(requestAnimationFrame)
  }

  const options = Object.keys(CLIPPED_REGIONS).map((kind) =>
    find(container, `#${kind}`),
  )

  const chromium = await readChromiumTexts(options)

  expect(
    options.map((option, index) => [
      option.id,
      chromium[index]?.name,
      readNameFromDom(option),
    ]),
  ).toEqual(
    options.map(({ id }) => [
      id,
      "",
      { hasHiddenText: true, text: "" },
    ]),
  )
})

test("under a closed panel, anything under SVG is hidden: a source in an option, and an option in a foreignObject, drawn or not", () => {
  const container = mount(`
    <div hidden>
      <div role="listbox">
        <div id="inside" role="option"><svg><switch><g><rect width="10" height="10"></rect></g><foreignObject width="80" height="20"><span>Skipped branch</span></foreignObject></switch></svg> <span>Save</span></div>
      </div>
      <svg>
        <switch>
          <g><rect width="10" height="10"></rect></g>
          <foreignObject width="80" height="20"><div role="listbox"><div id="skipped" role="option">Skipped branch</div></div></foreignObject>
        </switch>
        <foreignObject width="80" height="20"><div role="listbox"><div id="drawn" role="option">Drawn branch</div></div></foreignObject>
      </svg>
    </div>
  `)

  expect(
    readNameFromDom(find(container, "#inside")),
  ).toEqual({ hasHiddenText: true, text: "Save" })

  for (const selector of ["#skipped", "#drawn"]) {
    expect([
      selector,
      readNameFromDom(find(container, selector)),
    ]).toEqual([
      selector,
      { hasHiddenText: true, text: "" },
    ])
  }
})

test("a title gives only its own text: an element inside it gives nothing, its aria-label included, as Chromium gives no aria-label there", async () => {
  const container = mount(`
    <svg id="icon" role="img" width="10" height="10"><title>Icon<g style="display: contents" aria-label="NestedHidden"></g></title><rect width="10" height="10"></rect></svg>
    <svg id="deep" role="img" width="10" height="10"><title>Icon<g aria-label="NestedHidden"><g style="display: contents">Deeper</g></g></title><rect width="10" height="10"></rect></svg>
  `)

  // Chromium reads a title's text content, its elements' text included,
  // and never their aria-label; the engine reads the title's own text
  // alone, which is stricter.
  for (const [selector, chromium] of [
    ["#icon", "Icon"],
    ["#deep", "IconDeeper"],
  ]) {
    const icon = find(container, selector)

    expect([
      selector,
      (await readChromiumText(icon)).name,
      readNameFromDom(icon).text,
    ]).toEqual([selector, chromium, "Icon"])
  }
})

test("a closed details gives nothing but its summary, a display: contents element's aria-label included, as in Chromium", async () => {
  const container = mount(`
    <div role="listbox">
      <div id="contents" role="option"><details><summary>Visible</summary><span style="display: contents" aria-label="Contents label">Draft</span></details> <span>Save</span></div>
      <div id="nested" role="option"><details><summary>Visible</summary><div><span style="display: contents" aria-label="Contents label"></span></div></details> <span>Save</span></div>
    </div>
  `)

  for (const selector of ["#contents", "#nested"]) {
    const option = find(container, selector)

    expect([
      selector,
      (await readChromiumText(option)).name,
      readNameFromDom(option).text,
    ]).toEqual([selector, "Visible Save", "Visible Save"])
  }

  // Under a closed panel too, with no layout to ask.
  const panel = mount(`
    <div hidden><div role="listbox"><div id="closed" role="option"><details><summary>Visible</summary><span aria-label="Contents label">Draft</span> Text</details> <span>Save</span></div></div></div>
  `)

  expect(readNameFromDom(find(panel, "#closed"))).toEqual({
    hasHiddenText: true,
    text: "Visible Save",
  })
})

/** Every name source in `container`'s controls, read by the engine. */
const readEveryControlName = (container: ParentNode) =>
  [
    ...container.querySelectorAll("button, [role=option]"),
  ].map((control) => [control.id, readNameFromDom(control)])

const NO_LAYOUT_FIXTURE = `
  <div hidden><button id="closed-label" aria-label="Closed panel ARIA"></button></div>
  <div hidden><button id="closed-text">Closed panel text</button></div>
  <button id="open-label" aria-label="Open panel ARIA"></button>
  <button id="open-text">Open panel text</button>
  <div role="listbox"><div id="option" role="option"><span>Save</span></div></div>
`

const HIDDEN_NAMES = [
  "closed-label",
  "closed-text",
  "open-label",
  "open-text",
  "option",
].map((id) => [id, { hasHiddenText: true, text: "" }])

test("in a document with no browsing context, which lays nothing out, every name is empty and hidden, in a closed panel and an open one", () => {
  const detached =
    document.implementation.createHTMLDocument("")

  detached.body.innerHTML = NO_LAYOUT_FIXTURE

  const button = detached.getElementById("open-text")

  // No box anywhere, as in jsdom.
  expect([
    button?.getClientRects().length,
    button?.checkVisibility(),
  ]).toEqual([0, false])

  expect(readEveryControlName(detached)).toEqual(
    HIDDEN_NAMES,
  )
})

test("in a window whose layout engine gives no box, as jsdom's, every name is empty and hidden, in a closed panel and an open one", () => {
  const container = mount(NO_LAYOUT_FIXTURE)

  // A DOM with a window and no layout: no element has a box, and no
  // text a rect. A detached element's list is empty.
  const empty = document
    .createElement("div")
    .getClientRects()

  vi.spyOn(
    Element.prototype,
    "getClientRects",
  ).mockReturnValue(empty)

  vi.spyOn(
    Range.prototype,
    "getClientRects",
  ).mockReturnValue(empty)

  vi.spyOn(
    Element.prototype,
    "checkVisibility",
  ).mockReturnValue(false)

  expect(readEveryControlName(container)).toEqual(
    HIDDEN_NAMES,
  )
})

test("an own aria-labelledby target in a hidden region gives nothing, and one outside the control withholds the name, hidden or not", () => {
  const container = mount(`
    <button id="subject" aria-labelledby="secret-name covered hidden-target"><span data-agent-hidden><span id="secret-name">Patient: Jo Smith</span></span><span aria-hidden="true"><span id="covered">Covered</span></span><span id="hidden-target" hidden>Hidden target</span>Open record</button>
    <div data-agent-hidden><span id="outside-name">Patient: Jo Smith</span></div>
    <button id="borrowing" aria-labelledby="outside-name">Open record</button>
  `)

  expect(readAgentName(find(container, "#subject"))).toBe(
    "Open record",
  )

  expect(
    readNameFromDom(find(container, "#borrowing")),
  ).toEqual({ hasHiddenText: true, text: "" })
})

test("hidden above the control hides the control, not its name; aria-hidden and data-agent-hidden hide both", () => {
  const container = mount(`
    <div role="tabpanel" hidden><button id="in-closed-panel">Retry</button></div>
    <div aria-hidden="true"><button id="under-aria-hidden">Retry</button></div>
    <div data-agent-hidden><button id="under-agent-hidden">Retry</button></div>
  `)

  expect(
    readAgentName(find(container, "#in-closed-panel")),
  ).toBe("Retry")

  expect(
    readAgentName(find(container, "#under-aria-hidden")),
  ).toBe("")

  expect(
    readAgentName(find(container, "#under-agent-hidden")),
  ).toBe("")
})

test("a Text source is checked through its parent element", () => {
  const container = mount(
    `<button id="subject"><span aria-hidden="true">Secret</span>Shown</button>`,
  )

  const button = find(container, "#subject")

  // A text node straight under the hidden element, with no element of
  // its own between.
  expect(button.firstChild?.firstChild?.nodeType).toBe(
    Node.TEXT_NODE,
  )

  expect(readAgentName(button)).toBe("Shown")
})

/** A host in the page with an open or closed shadow root. */
const createHost = (
  mode: ShadowRootMode,
  shadowHtml: string,
  lightHtml: string,
) => {
  const container = mount(
    `<button id="subject"><x-label id="host">${lightHtml}</x-label></button>`,
  )

  const host = find(container, "#host")

  const root = host.attachShadow({ mode })

  root.innerHTML = shadowHtml

  return { button: find(container, "#subject"), root }
}

test("slotted text goes up through its slot: a hidden slot or a hidden shadow wrapper hides it", () => {
  const hiddenWrapper = createHost(
    "open",
    `<span>Plan </span><span aria-hidden="true"><slot name="price"></slot></span>`,
    `<span slot="price">$40</span>`,
  )

  expect(readAgentName(hiddenWrapper.button)).toBe("Plan")

  document.body.replaceChildren()

  const hiddenSlot = createHost(
    "open",
    `<span>Plan </span><slot hidden></slot>`,
    `Basic`,
  )

  // The light-DOM text sits directly under the host, with no hidden
  // ancestor of its own: only its slot hides it.
  expect(readAgentName(hiddenSlot.button)).toBe("Plan")
})

test("a node no slot takes does not render, so it gives nothing", () => {
  const { button } = createHost(
    "open",
    `<span>Shown</span><slot name="named"></slot>`,
    `<span>Unslotted</span>`,
  )

  expect(readAgentName(button)).toBe("Shown")
})

test("a closed root needs its region's roots: its slot is found through the root", () => {
  const { button, root } = createHost(
    "closed",
    `<span>Plan </span><span hidden><slot></slot></span>`,
    `Secret tier`,
  )

  // Without the root, code outside cannot see the slot, so it reads
  // the light DOM as it stands; the browser did not lay that text out,
  // so it is hidden. A region names the root, the read resolves it,
  // and the text takes its slot's hidden wrapper.
  expect(readNameFromDom(button)).toEqual({
    hasHiddenText: true,
    text: "",
  })

  expect(readNameInRead(button, [root])).toEqual({
    hasHiddenText: true,
    text: "Plan",
  })
})

test("an element inside a hidden iframe's <iframe> gives nothing", () => {
  const container = mount(
    `<div data-agent-hidden><iframe></iframe></div>`,
  )

  const frame = find(
    container,
    "iframe",
  ) as HTMLIFrameElement

  const frameDocument = frame.contentDocument

  if (!frameDocument) {
    throw new Error("The iframe has no document")
  }

  frameDocument.body.innerHTML = `<button>Inside</button>`

  expect(readAgentName(find(frameDocument, "button"))).toBe(
    "",
  )
})

/**
 * A place named by `tab`, holding one field whose `getError` runs
 * `change` each time it is called: page code that runs during a read.
 */
const createPlaceReader = (
  tab: Element,
  change: (call: number) => void,
) => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  let labelReads = 0

  const place = registry.registerPlace({
    get label() {
      labelReads += 1

      return readAgentName(tab)
    },
  })

  let errorCalls = 0

  registry.register(
    {
      component: "Field",
      getError: () => {
        errorCalls += 1

        change(errorCalls)

        return undefined
      },
      kind: "text",
      label: "Card number",
      ownership: "dom",
      read: () => "",
    },
    { parent: place.node },
  )

  return {
    bridge: createAgentBridge(registry),
    getLabelReads: () => labelReads,
  }
}

const createShadowTab = (text: string) => {
  const { button, root } = createHost(
    "open",
    `<span id="text">${text}</span>`,
    "",
  )

  const span = root.getElementById("text")

  const textNode = span?.firstChild

  if (!span || !textNode) {
    throw new Error("No text span")
  }

  return { button, span, textNode }
}

test("a stable page reads each name once, in one pass", async () => {
  const { button } = createShadowTab("Billing")

  const { bridge, getLabelReads } = createPlaceReader(
    button,
    () => {},
  )

  // A snapshot shows a place only where it is needed, and still reads it.
  expect(bridge.snapshot()).toMatchObject([
    { label: "Card number" },
  ])

  expect(getLabelReads()).toBe(1)

  expect(
    await bridge.query({ within: "Card number" }),
  ).toMatchObject([{ place: "Billing" }])

  expect(getLabelReads()).toBe(2)
})

test("a name source inside a shadow root that hides during the read throws the read away", async () => {
  const { button, span } = createShadowTab("Billing 4242")

  // Each read's field callback hides the place's name text, inside a
  // shadow root the document's observer cannot see.
  const { bridge, getLabelReads } = createPlaceReader(
    button,
    () => {
      span.setAttribute("aria-hidden", "true")
    },
  )

  const snapshot = bridge.snapshot()

  // Read again, and the name it kept has no hidden text.
  expect(getLabelReads()).toBe(2)

  expect(snapshot).toEqual([
    expect.objectContaining({ label: "Card number" }),
  ])

  span.removeAttribute("aria-hidden")

  const query = await bridge.query({
    within: "Card number",
  })

  expect(getLabelReads()).toBe(4)

  expect(JSON.stringify([snapshot, query])).not.toMatch(
    /Billing|4242/,
  )
})

test("a name source that leaves the document during the read throws the read away", async () => {
  const { button, span } = createShadowTab("Billing")

  let current = span

  const { bridge, getLabelReads } = createPlaceReader(
    button,
    (call) => {
      // A replaced node with the same text: the name reads the same,
      // and its source still left.
      if (call === 1) {
        const copy = current.cloneNode(true) as HTMLElement

        current.replaceWith(copy)

        current = copy
      }
    },
  )

  expect(
    await bridge.query({ within: "Card number" }),
  ).toMatchObject([{ place: "Billing" }])

  expect(getLabelReads()).toBe(2)
})

test("a name source that reads differently twice in one read throws the read away", () => {
  const { button, textNode } = createShadowTab("Billing")

  const registry = createAgentRegistry({
    generation: "test",
  })

  let labelReads = 0

  // Page code changes the tab's text between two reads of its name,
  // in every read, and puts it back: the end of the read sees what
  // the start saw, and only the two answers differ.
  const place = registry.registerPlace({
    get label() {
      labelReads += 1

      const name = readAgentName(button)

      textNode.nodeValue = "Payroll"

      readAgentName(button)

      textNode.nodeValue = "Billing"

      return name
    },
  })

  registry.register(
    {
      component: "Field",
      kind: "text",
      label: "Card number",
      ownership: "dom",
      read: () => "",
    },
    { parent: place.node },
  )

  expect(createAgentBridge(registry).snapshot()).toEqual([])

  expect(labelReads).toBe(2)
})

test("a name says when hidden text was left out of it", () => {
  const container = mount(`
    <button id="all-hidden"><span data-agent-hidden>private-record</span></button>
    <button id="part-hidden">Log <span data-agent-hidden>Jo Smith</span></button>
    <button id="hidden-label"><span aria-label="Jo Smith" data-agent-hidden></span></button>
    <span id="hidden-target" aria-label="Jo Smith" data-agent-hidden></span>
    <button id="by-hidden-target" aria-labelledby="hidden-target"></button>
    <button id="blank"> <svg aria-hidden="true"></svg> </button>
    <button id="plain">Save</button>
  `)

  expect(
    readNameFromDom(find(container, "#all-hidden")),
  ).toEqual({ hasHiddenText: true, text: "" })

  expect(
    readNameFromDom(find(container, "#part-hidden")),
  ).toEqual({ hasHiddenText: true, text: "Log" })

  expect(
    readNameFromDom(find(container, "#hidden-label")),
  ).toEqual({ hasHiddenText: true, text: "" })

  expect(
    readNameFromDom(find(container, "#by-hidden-target")),
  ).toEqual({ hasHiddenText: true, text: "" })

  // Nothing names it, and nothing was hidden: merely unnamed.
  expect(
    readNameFromDom(find(container, "#blank")),
  ).toEqual({ hasHiddenText: false, text: "" })

  expect(
    readNameFromDom(find(container, "#plain")),
  ).toEqual({ hasHiddenText: false, text: "Save" })
})

test("a name whose hidden text shows during the read, with the same text, throws the read away", () => {
  // Inside a shadow root, which the document's observer cannot see.
  const host = mount("").appendChild(
    document.createElement("div"),
  )

  const root = host.attachShadow({ mode: "open" })

  root.innerHTML = `
    <button aria-labelledby="target" aria-label="Billing"><span id="target" data-agent-hidden>Billing</span></button>
  `

  const button = find(root, "button")

  const target = find(root, "#target")

  const registry = createAgentRegistry({
    generation: "test",
  })

  const names: unknown[] = []

  registry.register({
    component: "Tabs",
    getChoices: () => {
      const name = readNameFromDom(button)

      names.push(name)

      // The text stays "Billing", from the target now rather than
      // from the aria-label, so only `hasHiddenText` changes.
      target.removeAttribute("data-agent-hidden")

      return [{ label: name.text, value: "billing" }]
    },
    getElement: () => button,
    kind: "singlePicker",
    label: "Sections",
    ownership: "component",
    read: () => "billing",
  })

  createAgentBridge(registry).snapshot()

  expect(names).toEqual([
    { hasHiddenText: true, text: "Billing" },
    { hasHiddenText: false, text: "Billing" },
  ])
})

/** Reads `names` through a picker's choices, and returns every output. */
const readThroughBridge = async (
  getChoices: () => { label: string; value: string }[],
  place?: () => string,
) => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  const placeNode = place
    ? registry.registerPlace(
        Object.defineProperty({}, "label", {
          enumerable: true,
          get: place,
        }) as { label: string },
      ).node
    : null

  registry.register(
    {
      component: "Tabs",
      getChoices,
      kind: "singlePicker",
      label: "Sections",
      ownership: "component",
      read: () => "one",
    },
    { parent: placeNode },
  )

  const bridge = createAgentBridge(registry)

  return JSON.stringify([
    bridge.snapshot(),
    await bridge.query({ within: "Sections" }),
    await bridge.query({ text: "token" }),
  ])
}

test("text hidden by CSS gives nothing, as a person's tools see it", async () => {
  const container = mount(`
    <button id="css">Report<span style="display: none"> display-token</span><span style="visibility: hidden"> visibility-token</span></button>
    <button id="again" style="visibility: hidden">Shown <span style="visibility: visible">again</span></button>
    <button id="rehidden">Kept <span style="visibility: hidden">gone <span style="visibility: visible">back</span></span></button>
  `)

  expect(readNameFromDom(find(container, "#css"))).toEqual({
    hasHiddenText: true,
    text: "Report",
  })

  // `visibility` hides a source in any panel, the control's own
  // content included; a descendant that shows itself still names it.
  expect(
    readNameFromDom(find(container, "#again")),
  ).toEqual({
    hasHiddenText: true,
    text: "again",
  })

  // A descendant can show text a hidden one around it hid.
  expect(readAgentName(find(container, "#rehidden"))).toBe(
    "Kept back",
  )

  const output = await readThroughBridge(() => [
    {
      label: readAgentName(find(container, "#css")),
      value: "one",
    },
  ])

  expect(output).toContain("Report")

  expect(output).not.toMatch(/token/)
})

test("a control in a panel closed by display keeps its name; one closed by visibility does not; a source in another closed panel gives nothing", () => {
  const container = mount(`
    <div style="display: none">
      <button id="in-panel">Billing</button>
    </div>
    <div style="visibility: hidden">
      <button id="in-invisible-panel">Payroll</button>
    </div>
    <div style="display: none"><label for="by-other">Other</label></div>
    <button id="by-other">Own text</button>
  `)

  expect(readAgentName(find(container, "#in-panel"))).toBe(
    "Billing",
  )

  // The tradeoff the design takes: a panel that closes with
  // `visibility` withholds its names until it opens.
  expect(
    readNameFromDom(find(container, "#in-invisible-panel")),
  ).toEqual({ hasHiddenText: true, text: "" })

  expect(readAgentName(find(container, "#by-other"))).toBe(
    "Own text",
  )
})

test("a control's own aria-label is checked like any other source", async () => {
  const container = mount(`
    <div data-agent-hidden><button id="marked" aria-label="direct-token">x</button></div>
  `)

  const marked = find(container, "#marked")

  expect(readNameFromDom(marked)).toEqual({
    hasHiddenText: true,
    text: "",
  })

  // As a place's label, it leaks nowhere.
  const output = await readThroughBridge(
    () => [{ label: "One", value: "one" }],
    () => readAgentName(marked),
  )

  expect(output).toContain("One")

  expect(output).not.toMatch(/direct-token/)

  // A light-DOM button no slot takes does not render, open or closed.
  for (const mode of ["open", "closed"] as const) {
    const host = mount("").appendChild(
      document.createElement("div"),
    )

    const root = host.attachShadow({ mode })

    root.innerHTML = `<slot name="other"></slot>`

    const button = host.appendChild(
      document.createElement("button"),
    )

    button.setAttribute("aria-label", "direct-token")

    expect(readNameInRead(button, [root]).text).toBe("")
  }
})

test("a slot's fallback gives nothing while nodes are assigned to it", () => {
  const host = mount("").appendChild(
    document.createElement("div"),
  )

  const root = host.attachShadow({ mode: "open" })

  root.innerHTML = `
    <slot><label for="slotted">fallback-token</label></slot>
    <button id="slotted">Own text</button>
  `

  const button = find(root, "button")

  expect(readAgentName(button)).toBe("fallback-token")

  host.append(document.createElement("span"))

  host.lastElementChild?.append("Assigned")

  expect(readAgentName(button)).toBe("Own text")
})

test("two sources of the same text that swap which is hidden during the read throw the read away", () => {
  const host = mount("").appendChild(
    document.createElement("div"),
  )

  const root = host.attachShadow({ mode: "open" })

  root.innerHTML = `<button><span id="first">Billing</span><span id="second" data-agent-hidden>Billing</span></button>`

  const button = find(root, "button")

  const first = find(root, "#first")

  const second = find(root, "#second")

  let reads = 0

  const registry = createAgentRegistry({
    generation: "test",
  })

  registry.register({
    component: "Tabs",
    getChoices: () => {
      reads += 1

      const name = readNameFromDom(button)

      if (reads === 1) {
        // The same name, from the other span now.
        first.setAttribute("data-agent-hidden", "")

        second.removeAttribute("data-agent-hidden")
      }

      return [{ label: name.text, value: "billing" }]
    },
    getElement: () => button,
    kind: "singlePicker",
    label: "Sections",
    ownership: "component",
    read: () => "billing",
  })

  createAgentBridge(registry).snapshot()

  expect(reads).toBe(2)
})

test("a name read inside a read uses the closed roots its regions name, so a tab's hidden slot stays hidden", async () => {
  const { button, root } = createHost(
    "closed",
    `<slot></slot><span hidden><slot name="secret"></slot></span>`,
    `Public <span slot="secret">closed-token</span>`,
  )

  const registry = createAgentRegistry({
    generation: "test",
  })

  const region = registry.registerRegion({
    getShadowRoots: () => [root],
  })

  // A component names its tab as the ui package does: with no roots
  // of its own.
  registry.register(
    {
      component: "Tabs",
      getChoices: () => [
        { label: readAgentName(button), value: "one" },
      ],
      kind: "singlePicker",
      label: "Sections",
      ownership: "component",
      read: () => "one",
    },
    { parent: region.node },
  )

  const bridge = createAgentBridge(registry)

  const output = JSON.stringify([
    bridge.snapshot(),
    await bridge.query({ within: "Sections" }),
  ])

  expect(output).toContain('"label":"Public"')

  expect(output).not.toMatch(/closed-token/)
})

test("a source hidden by visibility gives nothing, even when the control is hidden the same way", () => {
  const container = mount(`
    <div style="visibility: hidden">
      <label for="shown">sibling-token</label>
      <label for="hidden-too">sibling-token</label>
      <button id="shown" style="visibility: visible">Own text</button>
      <button id="hidden-too">Own text</button>
    </div>
  `)

  expect(
    readNameFromDom(find(container, "#shown")),
  ).toEqual({
    hasHiddenText: true,
    text: "Own text",
  })

  expect(
    readNameFromDom(find(container, "#hidden-too")),
  ).toEqual({ hasHiddenText: true, text: "" })
})

test("content-visibility: hidden hides the content below it, and a control under it keeps its name", () => {
  const container = mount(`
    <button id="direct">Report<span style="content-visibility: hidden"> cv-token</span></button>
    <button id="nested">Report<span style="content-visibility: hidden"><span> cv-token</span></span></button>
    <button id="own" style="content-visibility: hidden">cv-token</button>
    <div style="content-visibility: hidden"><button id="in-panel">Billing</button></div>
    <div style="content-visibility: hidden"><label for="by-other">cv-token</label></div>
    <button id="by-other">Own text</button>
  `)

  for (const id of ["#direct", "#nested"]) {
    expect(readNameFromDom(find(container, id))).toEqual({
      hasHiddenText: true,
      text: "Report",
    })
  }

  // The control's own content is skipped.
  expect(readAgentName(find(container, "#own"))).toBe("")

  expect(readAgentName(find(container, "#in-panel"))).toBe(
    "Billing",
  )

  expect(readAgentName(find(container, "#by-other"))).toBe(
    "Own text",
  )
})

test("a hidden control has a hidden name, whatever names it from outside", () => {
  const container = mount(`
    <span id="public">Public</span>
    <div data-agent-hidden><button id="marked" aria-labelledby="public">x</button></div>
  `)

  expect(
    readNameFromDom(find(container, "#marked")),
  ).toEqual({
    hasHiddenText: true,
    text: "",
  })

  // A light-DOM control no slot takes does not render.
  const host = container.appendChild(
    document.createElement("div"),
  )

  host.attachShadow({
    mode: "open",
  }).innerHTML = `<slot name="other"></slot>`

  const unslotted = host.appendChild(
    document.createElement("button"),
  )

  unslotted.setAttribute("aria-labelledby", "public")

  expect(readNameFromDom(unslotted)).toEqual({
    hasHiddenText: true,
    text: "",
  })
})

test("a value or a choice value that spells a name's hidden text is withheld, and the public label stays", async () => {
  const container = mount(`
    <button id="tab">General <span data-agent-hidden>partial-key</span></button>
    <button id="other">Other</button>
  `)

  const registry = createAgentRegistry({
    generation: "test",
  })

  registry.register({
    component: "Tabs",
    getChoices: () => [
      {
        label: readAgentName(find(container, "#tab")),
        value: "partial-key",
      },
      {
        label: readAgentName(find(container, "#other")),
        value: "other",
      },
    ],
    kind: "singlePicker",
    label: "Sections",
    ownership: "component",
    read: () => "partial-key",
  })

  const bridge = createAgentBridge(registry)

  const snapshot = bridge.snapshot()

  expect(snapshot).toMatchObject([
    {
      choices: [
        { isValueWithheld: true, label: "General" },
        { label: "Other", value: "other" },
      ],
      isValueWithheld: true,
      label: "Sections",
    },
  ])

  // The published shape: a choice's `value` is always a string, so a
  // withheld one reads as `REDACTED`.
  const [entry] = snapshot

  expect(
    entry && "choices" in entry ? entry.choices?.[0] : null,
  ).toEqual({
    isValueWithheld: true,
    label: "General",
    value: REDACTED,
  })

  expectTypeOf<
    AgentOutputChoice["value"]
  >().toEqualTypeOf<string>()

  // The placeholder is not the choice's text: no query finds it by it.
  expect(
    await bridge.query({
      text: "redacted",
      within: "Sections",
    }),
  ).toMatchObject([{ choiceCount: 0 }])

  const output = JSON.stringify([
    snapshot,
    await bridge.query({ within: "Sections" }),
    await bridge.query({ text: "General" }),
  ])

  expect(output).not.toMatch(/partial/)
})

test("hidden text matches a value as the bridge folds names: case, accents, ß, and punctuation as separators", () => {
  const container = mount(`
    <button id="log">Log <span data-agent-hidden>Jo Smith</span></button>
    <button id="street">Street <span data-agent-hidden>Hauptstraße</span></button>
    <button id="plain">Plain</button>
  `)

  const registry = createAgentRegistry({
    generation: "test",
  })

  registry.register({
    component: "Tabs",
    getChoices: () => [
      {
        label: readAgentName(find(container, "#log")),
        value: "log-jo-smith",
      },
      {
        label: readAgentName(find(container, "#street")),
        value: "HAUPTSTRASSE",
      },
      {
        label: readAgentName(find(container, "#plain")),
        value: "plain-smithy",
      },
    ],
    kind: "singlePicker",
    label: "Sections",
    ownership: "component",
    read: () => "log-jo-smith",
  })

  const snapshot = createAgentBridge(registry).snapshot()

  expect(snapshot).toMatchObject([
    {
      choices: [
        { isValueWithheld: true, label: "Log" },
        { isValueWithheld: true, label: "Street" },
        // Whole words only: "smithy" is not "Smith".
        { label: "Plain", value: "plain-smithy" },
      ],
      isValueWithheld: true,
    },
  ])

  expect(JSON.stringify(snapshot)).not.toMatch(
    /jo-smith|hauptstrasse/i,
  )
})

test("a closed panel keeps its names only when the panel's hiding is all that hides a source; visibility always hides", () => {
  // Each source is the button's own `<label>`, beside it in the panel.
  const container = mount(`
    <div id="by-attribute" hidden>
      <label for="by-shared">Shared</label>
      <label for="by-inherit" style="visibility: inherit">Inherited</label>
      <label for="by-own-hidden" hidden>Private phrase</label>
      <label for="by-own-none" style="display: none">Private phrase</label>
      <label for="by-own-aria" aria-hidden="true">Private phrase</label>
      <label for="by-own-marked" data-agent-hidden>Private phrase</label>
      <label for="by-own-visibility" style="visibility: hidden">Private phrase</label>
      <label for="by-own-svg"><svg><text visibility="hidden">SVG private phrase</text></svg></label>
      <button id="by-shared">Own text</button>
      <button id="by-inherit">Own text</button>
      <button id="by-own-hidden">Own text</button>
      <button id="by-own-none">Own text</button>
      <button id="by-own-aria">Own text</button>
      <button id="by-own-marked">Own text</button>
      <button id="by-own-visibility">Own text</button>
      <button id="by-own-svg">Own text</button>
    </div>
    <div id="by-display" style="display: none">
      <label for="by-shared-none">Shared</label>
      <button id="by-shared-none">Own text</button>
    </div>
    <div id="by-visibility" style="visibility: hidden">
      <label for="by-shared-visibility">Shared</label>
      <button id="by-shared-visibility">Own text</button>
    </div>
  `)

  const hidden = { hasHiddenText: true, text: "Own text" }

  // An own source outside the control under `data-agent-hidden`
  // withholds the whole name.
  const withheld = { hasHiddenText: true, text: "" }

  const shared = { hasHiddenText: false, text: "Shared" }

  const expected = {
    "#by-inherit": {
      hasHiddenText: false,
      text: "Inherited",
    },
    "#by-own-aria": hidden,
    "#by-own-hidden": hidden,
    "#by-own-marked": withheld,
    "#by-own-none": hidden,
    "#by-own-svg": hidden,
    "#by-own-visibility": hidden,
    "#by-shared": shared,
    "#by-shared-none": shared,
  }

  const readAll = () =>
    Object.fromEntries(
      Object.keys(expected).map((id) => [
        id,
        readNameFromDom(find(container, id)),
      ]),
    )

  // Closed: the panel hides the control and the shared source alike.
  expect(readAll()).toEqual(expected)

  find(container, "#by-attribute").removeAttribute("hidden")

  find(container, "#by-display").removeAttribute("style")

  // Open: the same answers, so closing a panel never shows more.
  expect(readAll()).toEqual(expected)

  // A panel that closes with `visibility` withholds its names until
  // it opens: the computed style cannot say which element hid them.
  expect(
    readNameFromDom(
      find(container, "#by-shared-visibility"),
    ),
  ).toEqual({ hasHiddenText: true, text: "" })

  find(container, "#by-visibility").removeAttribute("style")

  expect(
    readNameFromDom(
      find(container, "#by-shared-visibility"),
    ),
  ).toEqual(shared)
})

test("SVG's visibility attribute hides a source, in a closed panel and an open one", () => {
  const container = mount(`
    <div id="panel" style="visibility: hidden">
      <button id="by-svg" aria-labelledby="svg"><svg><text id="svg" visibility="hidden">SVG private phrase</text></svg><span style="visibility: visible">Own text</span></button>
    </div>
  `)

  const expected = { hasHiddenText: true, text: "Own text" }

  expect(
    readNameFromDom(find(container, "#by-svg")),
  ).toEqual(expected)

  find(container, "#panel").removeAttribute("style")

  expect(
    readNameFromDom(find(container, "#by-svg")),
  ).toEqual(expected)
})

test("hidden text split by inline markup is one word, and a symbol matches in plain text", () => {
  const container = mount(`
    <button id="split">Log <span data-agent-hidden>pro<strong>ject</strong></span></button>
    <button id="symbol">Go <span data-agent-hidden>！</span></button>
    <button id="plain">Plain</button>
  `)

  const registry = createAgentRegistry({
    generation: "test",
  })

  registry.register({
    component: "Tabs",
    getChoices: () => [
      {
        label: readAgentName(find(container, "#split")),
        value: "log-project",
      },
      {
        label: readAgentName(find(container, "#symbol")),
        value: "!",
      },
      {
        label: readAgentName(find(container, "#plain")),
        value: "plain",
      },
    ],
    kind: "singlePicker",
    label: "Sections",
    ownership: "component",
    read: () => "log-project",
  })

  const snapshot = createAgentBridge(registry).snapshot()

  expect(snapshot).toMatchObject([
    {
      choices: [
        { isValueWithheld: true, label: "Log" },
        { isValueWithheld: true, label: "Go" },
        { label: "Plain", value: "plain" },
      ],
      isValueWithheld: true,
    },
  ])

  expect(JSON.stringify(snapshot)).not.toMatch(/project|!/)
})

test("hidden text a later callback adds in a shadow root is caught when the read ends", async () => {
  const host = document.body.appendChild(
    document.createElement("div"),
  )

  const root = host.attachShadow({ mode: "open" })

  root.innerHTML = `<button id="tab">General <span data-agent-hidden>first-token</span></button>`

  const tab = root.getElementById("tab")

  if (!tab) {
    throw new Error("No tab")
  }

  const registry = createAgentRegistry({
    generation: "test",
  })

  registry.register({
    component: "Tabs",
    getChoices: () => [
      { label: readAgentName(tab), value: "late-token" },
    ],
    kind: "singlePicker",
    label: "Sections",
    ownership: "component",
    read: () => "late-token",
  })

  let errorCalls = 0

  // Page code in a later callback, inside a shadow root the
  // document's observer cannot see: the name's text and whether it
  // hid text stay the same, but it hides more.
  registry.register({
    component: "Field",
    getError: () => {
      errorCalls += 1

      if (errorCalls === 1) {
        const late = document.createElement("span")

        late.setAttribute("data-agent-hidden", "")

        late.textContent = " late-token"

        tab.append(late)
      }

      return undefined
    },
    kind: "text",
    label: "Notes",
    ownership: "dom",
    read: () => "",
  })

  const bridge = createAgentBridge(registry)

  const output = JSON.stringify([
    bridge.snapshot(),
    await bridge.query({ within: "Sections" }),
  ])

  expect(errorCalls).toBeGreaterThan(1)

  expect(output).toContain('"label":"General"')

  expect(output).not.toMatch(/token/)
})

test("a control taken out of the page leaves a fresh read", async () => {
  const container = mount(
    `<button id="publish" title="Publish">Publish</button>`,
  )

  const button = find(container, "#publish")

  const registry = createAgentRegistry({
    generation: "test",
  })

  registry.register({
    component: "Button",
    getElement: () => button,
    getLabel: () => readAgentName(button),
    kind: "button",
    ownership: "dom",
  })

  const bridge = createAgentBridge(registry)

  expect(bridge.snapshot()).toMatchObject([
    { actions: ["press"], label: "Publish" },
  ])

  button.remove()

  const output = JSON.stringify([
    bridge.snapshot(),
    await bridge.query({ within: "Publish" }),
    await bridge.query({ text: "Publish" }),
  ])

  expect(output).not.toMatch(/Publish|press/)
})

test("aria-hidden is no closed panel: a label that shares it with the control gives nothing", () => {
  const container = mount(`
    <div aria-hidden="true">
      <label for="wrapped">Card holder</label>
      <button id="wrapped">x</button>
    </div>
    <div hidden>
      <label for="closed">Card holder</label>
      <button id="closed">x</button>
    </div>
  `)

  expect(
    readNameFromDom(find(container, "#wrapped")),
  ).toEqual({
    hasHiddenText: true,
    text: "",
  })

  // A closed panel still keeps its names.
  expect(readAgentName(find(container, "#closed"))).toBe(
    "Card holder",
  )
})

test("a control's own aria-label in a panel hidden by visibility gives nothing", () => {
  const container = mount(`
    <div style="visibility: hidden">
      <button id="own-label" aria-label="Retry payment">x</button>
    </div>
  `)

  expect(
    readNameFromDom(find(container, "#own-label")),
  ).toEqual({ hasHiddenText: true, text: "" })
})

/** A same-origin iframe in the page, with `html` in its body. */
const mountFrame = (html: string, frameAttributes = "") => {
  const frame = find(
    mount(`<iframe ${frameAttributes}></iframe>`),
    "iframe",
  ) as HTMLIFrameElement

  const frameDocument = frame.contentDocument

  if (!frameDocument) {
    throw new Error("The iframe has no document")
  }

  frameDocument.body.innerHTML = html

  return { frame, frameDocument }
}

test("a frame element hidden by visibility, display, or hidden hides the names inside it", () => {
  for (const attributes of [
    `style="visibility: hidden"`,
    `style="display: none"`,
    "hidden",
  ]) {
    const { frameDocument } = mountFrame(
      `<button>Inside</button>`,
      attributes,
    )

    expect(
      readNameFromDom(find(frameDocument, "button")),
    ).toEqual({ hasHiddenText: true, text: "" })
  }

  // A shown frame keeps them.
  const { frameDocument } = mountFrame(
    `<button>Inside</button>`,
  )

  expect(readAgentName(find(frameDocument, "button"))).toBe(
    "Inside",
  )
})

test("a control in a removed frame leaves the projection, though it says it is connected", async () => {
  const { frame, frameDocument } = mountFrame(
    `<button>Publish</button>`,
  )

  const button = find(frameDocument, "button")

  const registry = createAgentRegistry({
    generation: "test",
  })

  registry.register({
    component: "Button",
    getElement: () => button,
    getLabel: () => readAgentName(button),
    kind: "button",
    ownership: "dom",
  })

  const bridge = createAgentBridge(registry)

  expect(bridge.snapshot()).toMatchObject([
    { actions: ["press"], label: "Publish" },
  ])

  frame.remove()

  // What makes it a trap: the retained node still says it is
  // connected, to a document with no window.
  expect(button.isConnected).toBe(true)

  expect(button.ownerDocument.defaultView).toBeNull()

  const output = JSON.stringify([
    bridge.snapshot(),
    await bridge.query({ within: "Publish" }),
    await bridge.query({ text: "Publish" }),
  ])

  expect(output).not.toMatch(/Publish|press/)
})

/**
 * Every output of `registry`'s bridge: what a leak check
 * reads.
 */
const readEveryOutput = async (registry: AgentRegistry) => {
  const bridge = createAgentBridge(registry)

  const snapshot = bridge.snapshot()

  const refs = snapshot.map((entry) => entry.ref)

  return {
    output: JSON.stringify([
      snapshot,
      ...(await Promise.all(
        refs.map((ref) => bridge.query({ within: ref })),
      )),
      await bridge.query({ text: "partial" }),
      await bridge.query({ text: "key" }),
    ]),
    snapshot,
  }
}

test("under aria-hidden, a text field's name is empty, and a value that spells its label's hidden text is still withheld", async () => {
  const container = mount(`
    <div aria-hidden="true">
      <label for="key">API key <span data-agent-hidden>partial-key</span></label>
      <input id="key">
    </div>
  `)

  const input = find(container, "#key")

  const registry = createAgentRegistry({
    generation: "test",
  })

  registry.register({
    component: "TextField",
    getElement: () => input,
    getLabel: () => readAgentName(input),
    kind: "text",
    ownership: "dom",
    read: () => "partial-key",
  })

  const { output, snapshot } =
    await readEveryOutput(registry)

  // Still registered and actionable, with no name.
  expect(snapshot).toMatchObject([
    { isValueWithheld: true, kind: "text", label: "" },
  ])

  expect(output).not.toMatch(/partial/)
})

test("under aria-hidden, a picker's current value that spells its own name's hidden text is still withheld", async () => {
  const container = mount(`
    <div aria-hidden="true">
      <button id="picker">Region <span data-agent-hidden>partial-key</span></button>
    </div>
  `)

  const picker = find(container, "#picker")

  const registry = createAgentRegistry({
    generation: "test",
  })

  registry.register({
    component: "Picker",
    getChoices: () => [{ label: "North", value: "north" }],
    getElement: () => picker,
    getLabel: () => readAgentName(picker),
    kind: "singlePicker",
    ownership: "component",
    read: () => "partial-key",
  })

  const { output, snapshot } =
    await readEveryOutput(registry)

  expect(snapshot).toMatchObject([
    { isValueWithheld: true, kind: "singlePicker" },
  ])

  expect(output).not.toMatch(/partial/)
})

test("under aria-hidden, a choice value that spells its tab's hidden text is still withheld", async () => {
  const container = mount(`
    <div aria-hidden="true">
      <button id="tab">General <span data-agent-hidden>partial-key</span></button>
    </div>
    <button id="other">Other</button>
  `)

  const registry = createAgentRegistry({
    generation: "test",
  })

  registry.register({
    component: "Tabs",
    getChoices: () => [
      {
        label: readAgentName(find(container, "#tab")),
        value: "partial-key",
      },
      {
        label: readAgentName(find(container, "#other")),
        value: "other",
      },
    ],
    kind: "singlePicker",
    label: "Sections",
    ownership: "component",
    read: () => "other",
  })

  const { output, snapshot } =
    await readEveryOutput(registry)

  expect(snapshot).toMatchObject([
    {
      choices: [
        { isValueWithheld: true, value: REDACTED },
        { label: "Other", value: "other" },
      ],
      label: "Sections",
    },
  ])

  expect(output).not.toMatch(/partial/)
})

/** A text field whose name `html` builds, read with `value`, in every output. */
const readUnnameableField = async (
  html: string,
  value: string,
) => {
  const container = mount(html)

  const input = find(container, "#field")

  const registry = createAgentRegistry({
    generation: "test",
  })

  registry.register({
    component: "TextField",
    getElement: () => input,
    getLabel: () => readAgentName(input),
    kind: "text",
    ownership: "dom",
    read: () => value,
  })

  return readEveryOutput(registry)
}

test("under aria-hidden, a value that repeats one aria-labelledby target is withheld, not only one that repeats them all", async () => {
  const { output, snapshot } = await readUnnameableField(
    `
      <span id="token">target-token</span>
      <span id="owner">Owner</span>
      <div aria-hidden="true">
        <input id="field" aria-labelledby="token owner">
      </div>
    `,
    "target-token",
  )

  expect(snapshot).toMatchObject([
    { isValueWithheld: true, kind: "text", label: "" },
  ])

  expect(output).not.toMatch(/target-token/)
})

test("under aria-hidden, a value that repeats the aria-label an aria-labelledby overrides is withheld", async () => {
  const { output, snapshot } = await readUnnameableField(
    `
      <span id="shown">Account</span>
      <div aria-hidden="true">
        <input id="field" aria-labelledby="shown" aria-label="override-token">
      </div>
    `,
    "override-token",
  )

  expect(snapshot).toMatchObject([
    { isValueWithheld: true, kind: "text", label: "" },
  ])

  expect(output).not.toMatch(/override-token/)
})

test("a control that can be named keeps a value that repeats one of its shown sources", async () => {
  const { snapshot } = await readUnnameableField(
    `
      <label id="token" for="field">target-token</label>
      <label id="owner" for="field">Owner</label>
      <input id="field" aria-labelledby="token owner">
    `,
    "target-token",
  )

  expect(snapshot).toMatchObject([
    {
      kind: "text",
      label: "target-token Owner",
      value: "target-token",
    },
  ])
})

test("a secret tab bar's hidden tab text still withholds an independent field's value that repeats it", async () => {
  const container = mount(`
    <div id="bar" role="tablist">
      <button id="tab">General <span data-agent-hidden>partial-key</span></button>
    </div>
    <input id="notes">
  `)

  const registry = createAgentRegistry({
    generation: "test",
  })

  registry.register({
    component: "Tabs",
    getChoices: () => [
      {
        label: readAgentName(find(container, "#tab")),
        value: "general",
      },
    ],
    getElement: () => find(container, "#bar"),
    isSecret: true,
    kind: "singlePicker",
    label: "Sections",
    ownership: "component",
    read: () => "general",
  })

  registry.register({
    component: "TextField",
    getElement: () => find(container, "#notes"),
    kind: "text",
    label: "Notes",
    ownership: "dom",
    read: () => "partial-key",
  })

  const { output, snapshot } =
    await readEveryOutput(registry)

  expect(snapshot).toMatchObject([
    { isSecret: true, label: "Sections" },
    { isValueWithheld: true, label: "Notes" },
  ])

  expect(output).not.toMatch(/partial/)
})

test("a masked place's hidden label text still withholds an independent field's value, and its label getter is never called", async () => {
  const container = mount(`
    <div id="bar" role="tablist"><button>Billing</button></div>
    <div id="panel">
      <h3 id="heading">Billing <span data-agent-hidden>panel-token</span></h3>
      <input id="inside">
    </div>
    <input id="notes">
  `)

  const registry = createAgentRegistry({
    generation: "test",
  })

  const owner = registry.register({
    component: "Tabs",
    getChoices: () => [
      { label: "Billing", value: "billing" },
    ],
    getElement: () => find(container, "#bar"),
    isSecret: true,
    kind: "singlePicker",
    label: "Sections",
    ownership: "component",
    read: () => "billing",
  })

  let labelReads = 0

  const place = registry.registerPlace(
    {
      getElement: () => find(container, "#panel"),
      get label() {
        labelReads += 1

        return readAgentName(find(container, "#heading"))
      },
    },
    { parent: owner.node },
  )

  registry.register(
    {
      component: "TextField",
      getElement: () => find(container, "#inside"),
      kind: "text",
      label: "Card number",
      ownership: "dom",
      read: () => "",
    },
    { parent: place.node },
  )

  registry.register({
    component: "TextField",
    getElement: () => find(container, "#notes"),
    kind: "text",
    label: "Notes",
    ownership: "dom",
    read: () => "panel-token",
  })

  const { output, snapshot } =
    await readEveryOutput(registry)

  expect(snapshot).toContainEqual(
    expect.objectContaining({
      isValueWithheld: true,
      label: "Notes",
    }),
  )

  expect(output).not.toMatch(/panel-token/)

  expect(labelReads).toBe(0)
})

test("a masked place with nothing registered under it still withholds an independent field's value that repeats its hidden text, and its label getter is never called", async () => {
  const container = mount(`
    <div id="bar" role="tablist"><button>Billing</button></div>
    <div id="panel">
      <h3 id="heading">Billing <span data-agent-hidden>empty-panel-token</span></h3>
    </div>
    <input id="notes">
  `)

  const registry = createAgentRegistry({
    generation: "test",
  })

  const owner = registry.register({
    component: "Tabs",
    getChoices: () => [
      { label: "Billing", value: "billing" },
    ],
    getElement: () => find(container, "#bar"),
    isSecret: true,
    kind: "singlePicker",
    label: "Sections",
    ownership: "component",
    read: () => "billing",
  })

  let labelReads = 0

  registry.registerPlace(
    {
      getElement: () => find(container, "#panel"),
      get label() {
        labelReads += 1

        return readAgentName(find(container, "#heading"))
      },
    },
    { parent: owner.node },
  )

  registry.register({
    component: "TextField",
    getElement: () => find(container, "#notes"),
    kind: "text",
    label: "Notes",
    ownership: "dom",
    read: () => "empty-panel-token",
  })

  const { output, snapshot } =
    await readEveryOutput(registry)

  expect(snapshot).toContainEqual(
    expect.objectContaining({
      isValueWithheld: true,
      label: "Notes",
    }),
  )

  expect(output).not.toMatch(/empty-panel-token/)

  expect(labelReads).toBe(0)
})

test("a tab bar whose choice list throws still withholds a value that repeats hidden text under a wrapper with its own aria-label", async () => {
  const container = mount(`
    <div id="bar" role="tablist">
      <div aria-label="Account sections">
        <button id="tab">General <span data-agent-hidden>wrapped-key</span></button>
      </div>
    </div>
    <input id="notes">
  `)

  const registry = createAgentRegistry({
    generation: "test",
  })

  registry.register({
    component: "Tabs",
    getChoices: () => {
      throw new Error("no choices")
    },
    getElement: () => find(container, "#bar"),
    kind: "singlePicker",
    label: "Sections",
    ownership: "component",
    read: () => "general",
  })

  registry.register({
    component: "TextField",
    getElement: () => find(container, "#notes"),
    kind: "text",
    label: "Notes",
    ownership: "dom",
    read: () => "wrapped-key",
  })

  const { output, snapshot } =
    await readEveryOutput(registry)

  expect(snapshot).toContainEqual(
    expect.objectContaining({
      isValueWithheld: true,
      label: "Notes",
    }),
  )

  expect(output).not.toMatch(/wrapped-key/)
})

test("a descendant's own aria-label still stands for its content in a name", () => {
  const container = mount(`
    <button id="named"><span aria-label="Shown label">covered text</span></button>
  `)

  expect(readAgentName(find(container, "#named"))).toBe(
    "Shown label",
  )
})
