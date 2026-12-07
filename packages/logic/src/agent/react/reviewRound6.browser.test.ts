/**
 * Review round 6 of DOM-owned controls: private text stays private in
 * every output field. A tracked description or error is read relative
 * to its control, so text marked `data-agent-secret` inside it, or a
 * part marked itself, is left out as it is for a name. Private text a
 * read left out, and all of a secret entry's tracked parts, is checked
 * against descriptions, errors, choice labels, and place labels too,
 * while plain text a name declined to borrow blanks nothing. The
 * policy name's own sources are rechecked at the end of the read. Each
 * repro below failed before the change.
 */

import { createElement } from "react"
import { expect, test } from "vitest"

import { createAgentBridge } from "../createAgentBridge.ts"
import { createAgentRegistry } from "../createAgentRegistry.ts"
import { readNameFromDom } from "../names.ts"
import type {
  AgentReadContext,
  AgentSnapshotEntry,
} from "../types.ts"
import { useAgentControl } from "./index.ts"
import {
  Field,
  findEntry,
  InnerPartButton,
  listEntries,
  mount,
  NamedPlace,
  NamedTabs,
  PartButton,
  Pointing,
  readOutputs,
} from "./ownSources.testHelpers.ts"

test("a tracked description or error drops text marked secret inside it, and a part marked secret whole", async () => {
  const page = await mount(
    createElement(
      "div",
      null,
      createElement(PartButton, {
        description: [
          "Inner hint ",
          createElement(
            "span",
            { "data-agent-secret": "", key: "secret" },
            "Inner 9191",
          ),
        ],
        error: [
          "Inner error ",
          createElement(
            "span",
            { "data-agent-secret": "", key: "secret" },
            "Inner 9292",
          ),
        ],
        label: "Inner parts",
      }),
      createElement(PartButton, {
        description: "Marked 8181",
        descriptionProps: { "data-agent-secret": "" },
        error: "Marked 8282",
        errorProps: { "data-agent-secret": "" },
        label: "Marked parts",
      }),
      createElement(InnerPartButton, {
        label: "Child parts",
      }),
    ),
  )

  // The shown words stay; the marked words are left out, as for a name.
  expect(
    findEntry(page.registry, "Inner parts"),
  ).toMatchObject({
    description: "Inner hint",
    error: "Inner error",
  })

  // A part marked itself gives nothing.
  const marked = findEntry(page.registry, "Marked parts")

  expect(marked).toBeDefined()

  expect(marked).not.toHaveProperty("description")

  expect(marked).not.toHaveProperty("error")

  // Marked spans inside the control, tracked as its parts, are left
  // out of its name and of every part.
  const child = findEntry(page.registry, "Child parts")

  expect(child).toBeDefined()

  expect(child).not.toHaveProperty("description")

  expect(child).not.toHaveProperty("error")

  expect(
    await readOutputs(page.registry, [
      "Inner parts",
      "Marked parts",
      "Child parts",
    ]),
  ).not.toMatch(/9191|9292|8181|8282|Marked 8|7171|7272/)

  await page.unmount()
})

test("private text left out of one output is withheld from descriptions, errors, choice labels, and place labels elsewhere", async () => {
  const page = await mount(
    createElement(
      "div",
      null,
      // A password field is secret by its type: its error is private.
      createElement(Field, {
        error: "Code 5150 expired",
        id: "pin",
        label: "Access code",
        type: "password",
      }),
      // Hidden text left out of a name is private too.
      createElement(VaultButton),
      createElement(Field, {
        description: "Code 5150 expired",
        error: "Vault 7070 is locked",
        id: "echo",
        label: "Echo field",
      }),
      createElement(NamedTabs, {
        label: "Echo tabs",
        tabs: ["Plain tab", "Code 5150 expired"],
      }),
      createElement(
        NamedPlace,
        { tab: "Vault 7070" },
        createElement(Field, {
          description: "Inside help",
          id: "inside",
          label: "Inside field",
        }),
      ),
    ),
  )

  const echo = findEntry(page.registry, "Echo field")

  expect(echo).toBeDefined()

  expect(echo).not.toHaveProperty("description")

  expect(echo).not.toHaveProperty("error")

  // The error is still a fact.
  expect(echo).toMatchObject({ hasError: true })

  expect(
    findEntry(page.registry, "Echo tabs")?.choices?.map(
      ({ label }) => label,
    ),
  ).toEqual(["Plain tab"])

  const bridge = createAgentBridge(page.registry)

  const [inside] = (await bridge.query({
    within: "Inside field",
  })) as readonly Record<string, unknown>[]

  expect(inside).toMatchObject({ label: "Inside field" })

  expect(inside).not.toHaveProperty("place")

  expect(inside).toMatchObject({ isPlaceWithheld: true })

  expect(
    await readOutputs(page.registry, [
      "Echo field",
      "Echo tabs",
      "Inside field",
      "Placed tabs",
    ]),
  ).not.toMatch(/5150|7070/)

  await page.unmount()
})

/** A button whose name holds hidden text: see the test above. */
const VaultButton = () => {
  const ref = useAgentControl<HTMLButtonElement>(
    undefined,
    "Button",
    "button",
  )

  return createElement(
    "button",
    { ref, type: "button" },
    "Open ",
    createElement(
      "span",
      { "data-agent-hidden": "" },
      "Vault 7070",
    ),
  )
}

test("plain text a name declined to borrow is not private: it blanks no description, error, value, or choice", async () => {
  const page = await mount(
    createElement(
      "div",
      null,
      createElement("h3", { id: "email-heading" }, "Email"),
      // Withheld whole: it points at text outside itself.
      createElement(Pointing, {
        id: "borrowing",
        labelledBy: "email-heading",
      }),
      createElement(Field, {
        description: "Email is used for receipts",
        error: "Email is required",
        id: "contact",
        label: "Contact",
        value: "Email",
      }),
      createElement(NamedTabs, {
        label: "Channels",
        tabs: ["Email", "Phone"],
      }),
    ),
  )

  const entries = listEntries(page.registry)

  expect(
    entries.find(
      (entry) =>
        entry.component === "Pointing" &&
        entry.isNameWithheld === true,
    ),
  ).toBeDefined()

  const contact = entries.find(
    (entry) => entry.label === "Contact",
  )

  expect(contact).toMatchObject({
    description: "Email is used for receipts",
    error: "Email is required",
    value: "Email",
  })

  expect(contact).not.toHaveProperty("isValueWithheld")

  expect(
    entries
      .find((entry) => entry.label === "Channels")
      ?.choices?.map(({ label }) => label),
  ).toEqual(["Email", "Phone"])

  await page.unmount()
})

test("a policy name's fallback that a later callback changes inside a shadow root makes the read check again", () => {
  // Inside a shadow root, which the document's observer cannot see.
  const host = document.createElement("div")

  document.body.append(host)

  const root = host.attachShadow({ mode: "open" })

  root.innerHTML = `
    <span id="empty-target"></span>
    <button aria-labelledby="empty-target" aria-label="Allow button" type="button"></button>
  `

  const button = root.querySelector("button")

  if (!button) {
    throw new Error("no button")
  }

  const registry = createAgentRegistry({
    generation: "test",
  })

  registry.register({
    component: "Button",
    getElement: () => button,
    getLabel: () => readNameFromDom(button).text,
    kind: "button",
    ownership: "dom",
  })

  registry.register({
    component: "Later",
    getLabel: () => {
      // After the button's name was read.
      button.setAttribute("aria-label", "Deny button")

      return "Later"
    },
    kind: "button",
    ownership: "component",
  })

  const seen: string[] = []

  const canRead = ({
    component,
    label,
  }: AgentReadContext) => {
    if (component === "Button") {
      seen.push(label)
    }

    return label !== "Deny button"
  }

  const entries = createAgentBridge(registry, {
    canRead,
  })
    .snapshot()
    .filter(
      (entry): entry is AgentSnapshotEntry =>
        entry.ref !== "more" && "component" in entry,
    )

  // The name borrows nothing it may show, so it is withheld.
  // The read saw the fallback change, and read again: the policy
  // decided from the page's name as it now is.
  expect(seen.at(-1)).toBe("Deny button")

  expect(
    entries.map(({ component }) => component),
  ).not.toContain("Button")

  host.remove()
})
