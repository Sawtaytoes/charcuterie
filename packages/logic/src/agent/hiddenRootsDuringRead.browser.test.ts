/**
 * Page changes during a read inside a shadow root or an iframe's
 * document, in Chromium. The document observer sees none of them, so
 * the read checks each mark it sampled, and each node a name's text
 * came from, again at its end. Each test failed against 6ed8a56.
 */

import { afterEach, expect, test } from "vitest"

import { createAgentBridge } from "./createAgentBridge.ts"
import { createAgentRegistry } from "./createAgentRegistry.ts"
import { readAgentText } from "./marks.ts"

afterEach(() => {
  document.body.replaceChildren()
})

/** A PIN field with three digits, which its pattern rejects. */
const createPinField = (ownerDocument: Document) => {
  const wrapper = ownerDocument.createElement("div")

  const input = ownerDocument.createElement("input")

  input.pattern = "[0-9]{4}"

  input.value = "123"

  wrapper.append(input)

  return { input, wrapper }
}

/** A component's shadow root, attached to a host in the page. */
const createShadowRoot = () => {
  const host = document.createElement("pin-field")

  document.body.append(host)

  return { host, root: host.attachShadow({ mode: "open" }) }
}

/**
 * A field whose `getError` calls `checkValidity()`, and whose
 * `invalid` handler, once, adds `mark` to the field's wrapper.
 */
const readMarkedField = async (
  input: HTMLInputElement,
  wrapper: HTMLElement,
  mark: string,
) => {
  input.addEventListener("invalid", () => {
    if (!wrapper.hasAttribute(mark)) {
      wrapper.setAttribute(mark, "")
    }
  })

  const registry = createAgentRegistry({
    generation: "test",
  })

  registry.register({
    component: "Field",
    getElement: () => input,
    getError: () =>
      input.checkValidity()
        ? undefined
        : "Rejected PIN: 123",
    kind: "text",
    label: "PIN",
    ownership: "dom",
    read: () => input.value,
  })

  const bridge = createAgentBridge(registry)

  const snapshot = bridge.snapshot()

  // The handler marked the page once; clear it so `query` sees it again.
  wrapper.removeAttribute(mark)

  const query = await bridge.query({ kind: "text" })

  return { query, snapshot }
}

test.each([
  ["data-agent-hidden", []],
  [
    "data-agent-secret",
    [{ isSecret: true, label: "PIN", value: "[redacted]" }],
  ],
])(
  "a field marked %s inside a shadow root during the read is read again",
  async (mark, expected) => {
    const { root } = createShadowRoot()

    const { input, wrapper } = createPinField(document)

    root.append(wrapper)

    const { query, snapshot } = await readMarkedField(
      input,
      wrapper,
      mark,
    )

    expect(snapshot).toMatchObject(expected)

    expect(query).toMatchObject(expected)

    expect(JSON.stringify([snapshot, query])).not.toMatch(
      /Rejected|123/,
    )
  },
)

test("a field marked secret inside a same-origin iframe during the read is read again", async () => {
  const frame = document.createElement("iframe")

  document.body.append(frame)

  const frameDocument = frame.contentDocument

  if (!frameDocument) {
    throw new Error("The iframe has no document.")
  }

  const { input, wrapper } = createPinField(frameDocument)

  frameDocument.body.append(wrapper)

  const { query, snapshot } = await readMarkedField(
    input,
    wrapper,
    "data-agent-secret",
  )

  for (const output of [snapshot, query]) {
    expect(output).toMatchObject([
      { isSecret: true, value: "[redacted]" },
    ])
  }

  expect(JSON.stringify([snapshot, query])).not.toMatch(
    /Rejected|123/,
  )
})

test("a field inside a shadow root whose host is hidden is hidden", () => {
  const { host, root } = createShadowRoot()

  host.setAttribute("data-agent-hidden", "")

  const { input, wrapper } = createPinField(document)

  root.append(wrapper)

  const registry = createAgentRegistry({
    generation: "test",
  })

  registry.register({
    component: "Field",
    getElement: () => input,
    kind: "text",
    label: "PIN",
    ownership: "dom",
    read: () => input.value,
  })

  expect(createAgentBridge(registry).snapshot()).toEqual([])
})

test("a name's source text hidden inside a shadow root after getLabel runs is left out", async () => {
  const { root } = createShadowRoot()

  const source = document.createElement("span")

  source.textContent = "Recovery code for Dana"

  const { input, wrapper } = createPinField(document)

  root.append(source, wrapper)

  input.addEventListener("invalid", () => {
    if (!source.hasAttribute("hidden")) {
      source.setAttribute("hidden", "")
    }
  })

  const registry = createAgentRegistry({
    generation: "test",
  })

  registry.register({
    component: "Field",
    getElement: () => input,
    getError: () =>
      input.checkValidity() ? undefined : "Use four digits",
    getLabel: () => readAgentText(source),
    kind: "text",
    ownership: "dom",
    read: () => input.value,
  })

  const bridge = createAgentBridge(registry)

  const snapshot = bridge.snapshot()

  source.removeAttribute("hidden")

  const query = await bridge.query({ kind: "text" })

  expect(JSON.stringify([snapshot, query])).not.toContain(
    "Dana",
  )
})
