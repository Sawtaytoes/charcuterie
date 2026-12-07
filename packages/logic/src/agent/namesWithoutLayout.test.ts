// @vitest-environment jsdom

/**
 * `readAgentName` in a DOM with no layout engine, such as jsdom: it
 * cannot tell what is shown, so every source is hidden, in a closed
 * panel as in an open one.
 */

import { afterEach, expect, test } from "vitest"

import { createAgentBridge } from "./createAgentBridge.ts"
import { createAgentRegistry } from "./createAgentRegistry.ts"
import { readNameFromDom } from "./names.ts"

afterEach(() => {
  document.body.replaceChildren()
})

test("with no layout engine, every name is empty and hidden: an aria-label, text, and a label, in a closed panel and an open one", () => {
  document.body.innerHTML = `
    <div hidden><button id="closed-label" aria-label="Closed panel ARIA"></button></div>
    <div hidden><button id="closed-text">Closed panel text</button></div>
    <button id="open-label" aria-label="Open panel ARIA"></button>
    <button id="open-text">Open panel text</button>
    <label>Field label <input id="field"></label>
  `

  for (const id of [
    "closed-label",
    "closed-text",
    "open-label",
    "open-text",
    "field",
  ]) {
    const element = document.getElementById(id)

    if (!element) {
      throw new Error(`#${id} did not render`)
    }

    expect([id, readNameFromDom(element)]).toEqual([
      id,
      { hasHiddenText: true, text: "" },
    ])
  }

  // Through a bridge, the label is withheld too.
  const registry = createAgentRegistry({
    generation: "test",
  })

  const button = document.getElementById("closed-label")

  registry.register({
    component: "Tabs",
    getChoices: () => [
      {
        label: button ? readNameFromDom(button).text : "",
        value: "save",
      },
    ],
    kind: "singlePicker",
    label: "Sections",
    ownership: "component",
    read: () => "save",
  })

  expect(
    JSON.stringify(createAgentBridge(registry).snapshot()),
  ).not.toContain("ARIA")
})
