/**
 * `readAgentName` in Chromium: the narrow name computation, hidden
 * text along the composed tree, and every name source checked again
 * at the end of a read, as the design's "Label resolution (phase 4)
 * must" list asks.
 */

import { afterEach, expect, test } from "vitest"

import { createAgentBridge } from "./createAgentBridge.ts"
import { createAgentRegistry } from "./createAgentRegistry.ts"
import { readNameFromDom as readAgentName } from "./names.ts"

afterEach(() => {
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

test("aria-labelledby wins, then aria-label, then a label, then the content", () => {
  const container = mount(`
    <span id="first">Deploy</span><span id="second">failures</span>
    <button id="by-ids" aria-labelledby="first second" aria-label="Ignored">Ignored too</button>
    <button id="by-label" aria-label="  Close   panel ">×</button>
    <label for="by-for">Email address</label><input id="by-for">
    <label>Display <input id="by-wrap"> name</label>
    <button id="by-content">Save <b>draft</b></button>
  `)

  expect(readAgentName(find(container, "#by-ids"))).toBe(
    "Deploy failures",
  )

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

test("an aria-labelledby target in a hidden region gives nothing", () => {
  const container = mount(`
    <div data-agent-hidden><span id="secret-name">Patient: Jo Smith</span></div>
    <div aria-hidden="true"><span id="covered">Covered</span></div>
    <span id="hidden-target" hidden>Hidden target</span>
    <button id="subject" aria-labelledby="secret-name covered hidden-target">Open record</button>
  `)

  expect(readAgentName(find(container, "#subject"))).toBe(
    "Open record",
  )
})

test("hidden or aria-hidden above the control hides the control, not its name; data-agent-hidden hides both", () => {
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
  ).toBe("Retry")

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

test("a closed root needs the component's context: its slot is found through the root", () => {
  const { button, root } = createHost(
    "closed",
    `<span>Plan </span><span hidden><slot></slot></span>`,
    `Secret tier`,
  )

  // Without the root, code outside cannot see the slot, so it reads
  // the light DOM as it stands. The component that made the root
  // passes it, and the text takes its slot's hidden wrapper.
  expect(readAgentName(button)).toBe("Secret tier")

  expect(readAgentName(button, { roots: [root] })).toBe(
    "Plan",
  )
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
