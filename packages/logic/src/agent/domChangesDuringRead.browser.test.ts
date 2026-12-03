/**
 * Page code that changes the DOM synchronously during a read, in
 * Chromium. A field's `getError` calls `checkValidity()`, and the
 * page's `invalid` handler changes the page in a way no per-element
 * check can see: it replaces the field's input, or it hides the text
 * a computed name came from. Any synchronous mutation during a read
 * now makes the bridge read again. The first three tests failed
 * against 39437c8; the last shows a page that does not change is read
 * once.
 */

import { afterEach, expect, test } from "vitest"

import { createAgentBridge } from "./createAgentBridge.ts"
import { createAgentRegistry } from "./createAgentRegistry.ts"

afterEach(() => {
  document.body.replaceChildren()
})

/** A PIN field with three digits, which its pattern rejects. */
const createPinInput = (
  marks: Record<string, string> = {},
) => {
  const wrapper = document.createElement("div")

  for (const [name, value] of Object.entries(marks)) {
    wrapper.setAttribute(name, value)
  }

  const input = document.createElement("input")

  input.id = "pin"

  input.pattern = "[0-9]{4}"

  input.value = "123"

  wrapper.append(input)

  return { input, wrapper }
}

/**
 * The page's handler replaces the rejected input with a same-ID input
 * under `mark`, once. The field finds its input by ID, as page code
 * often does.
 */
const readReplacedInput = (mark: string) => {
  const { input, wrapper } = createPinInput()

  document.body.append(wrapper)

  input.addEventListener("invalid", () => {
    const replacement = createPinInput({ [mark]: "" })

    wrapper.replaceWith(replacement.wrapper)
  })

  const registry = createAgentRegistry({
    generation: "test",
  })

  registry.register({
    component: "Field",
    getElement: () => document.getElementById("pin"),
    getError: () => {
      const current = document.getElementById("pin")

      return current instanceof HTMLInputElement &&
        !current.checkValidity()
        ? "Rejected PIN: 123"
        : undefined
    },
    kind: "text",
    label: "PIN",
    ownership: "dom",
    read: () =>
      (
        document.getElementById(
          "pin",
        ) as HTMLInputElement | null
      )?.value ?? "",
  })

  return createAgentBridge(registry)
}

test("an input replaced by a hidden one during the read leaves nothing of it", async () => {
  const bridge = readReplacedInput("data-agent-hidden")

  const outputs = JSON.stringify([
    bridge.snapshot(),
    await bridge.query({ kind: "text" }),
  ])

  expect(outputs).not.toMatch(/PIN|123/)
})

test("an input replaced by a secret one during the read is redacted", async () => {
  const bridge = readReplacedInput("data-agent-secret")

  const snapshot = bridge.snapshot()

  expect(snapshot).toMatchObject([
    { isSecret: true, label: "PIN", value: "[redacted]" },
  ])

  const outputs = JSON.stringify([
    snapshot,
    await bridge.query({ kind: "text" }),
  ])

  expect(outputs).not.toMatch(/Rejected|123/)
})

/** Text a name may use: none inside a hidden element. */
const getVisibleText = (element: Element | null) =>
  element?.closest(
    '[hidden], [aria-hidden="true"], [data-agent-hidden]',
  )
    ? ""
    : (element?.textContent ?? "")

test.each([
  ["hidden", ""],
  ["aria-hidden", "true"],
  ["data-agent-hidden", ""],
])(
  "a name's source text hidden with %s after getLabel runs is left out",
  async (attribute, value) => {
    const source = document.createElement("span")

    source.textContent = "Recovery code for Dana"

    const { input, wrapper } = createPinInput()

    document.body.append(source, wrapper)

    input.addEventListener("invalid", () => {
      if (!source.hasAttribute(attribute)) {
        source.setAttribute(attribute, value)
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
          : "Use four digits",
      getLabel: () => getVisibleText(source),
      kind: "text",
      ownership: "dom",
      read: () => input.value,
    })

    const bridge = createAgentBridge(registry)

    const outputs = JSON.stringify([
      bridge.snapshot(),
      await bridge.query({ kind: "text" }),
    ])

    expect(outputs).not.toContain("Dana")
  },
)

test("a page that does not change is read once, each callback once", () => {
  const { input, wrapper } = createPinInput()

  input.value = "1234"

  document.body.append(wrapper)

  const counts = { element: 0, error: 0, label: 0, read: 0 }

  const registry = createAgentRegistry({
    generation: "test",
  })

  registry.register({
    component: "Field",
    getElement: () => {
      counts.element += 1

      return input
    },
    getError: () => {
      counts.error += 1

      return input.checkValidity()
        ? undefined
        : "Use four digits"
    },
    getLabel: () => {
      counts.label += 1

      return "PIN"
    },
    kind: "text",
    ownership: "dom",
    read: () => {
      counts.read += 1

      return input.value
    },
  })

  expect(
    createAgentBridge(registry).snapshot(),
  ).toMatchObject([{ label: "PIN", value: "1234" }])

  expect(counts).toEqual({
    element: 1,
    error: 1,
    label: 1,
    read: 1,
  })
})
