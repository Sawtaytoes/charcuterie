/**
 * Review round 7 of DOM-owned controls. A tracked description or error
 * gives its own rendered text: no `aria-labelledby` or `aria-label` on
 * it is followed. All of a private part's text is kept for the echo
 * check, each text node's text and the joined run, from a part marked
 * whole and from the controls a composite merges. Computed names and
 * whole place paths are checked against that text too. Each repro
 * below failed before the change.
 */

import { createElement, useRef } from "react"
import { expect, test } from "vitest"

import { createAgentBridge } from "../createAgentBridge.ts"
import {
  AgentCompositeScope,
  trackAgentControlPart,
  useAgentControl,
} from "./index.ts"
import {
  Field,
  findEntry,
  listEntries,
  mount,
  NamedTabs,
  Pointing,
  readOutputs,
} from "./ownSources.testHelpers.ts"

/** A text input whose description and error parts carry `partProps`. */
const AriaParts = ({
  descriptionProps,
  errorProps,
  label,
}: {
  descriptionProps: Record<string, string>
  errorProps: Record<string, string>
  label: string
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
      defaultValue: "",
      ref,
    }),
    createElement(
      "p",
      {
        ...descriptionProps,
        ref: trackAgentControlPart(ref, "description"),
      },
      "Visible description ",
      createElement(
        "span",
        { id: `${label}-fragment` },
        "fragment",
      ),
    ),
    createElement(
      "p",
      {
        ...errorProps,
        ref: trackAgentControlPart(ref, "error"),
      },
      "Visible error",
    ),
  )
}

/** A button named by its own text, through the seam. */
const SeamButton = ({ text }: { text: string }) => {
  const ref = useAgentControl<HTMLButtonElement>(
    undefined,
    "Button",
    "button",
  )

  return createElement(
    "button",
    { ref, type: "button" },
    text,
  )
}

/** A composite whose one contributing control is a password field. */
const SecretComposite = () => {
  const anchor = useRef<HTMLDivElement>(null)

  return createElement(
    "div",
    { ref: anchor },
    createElement(
      AgentCompositeScope,
      {
        descriptor: {
          component: "Login",
          getElement: () => anchor.current,
          kind: "text",
          label: "Login",
          ownership: "component",
        },
      },
      createElement(Field, {
        error: "Composite 5858 expired",
        id: "composite-pin",
        label: "Composite code",
        type: "password",
      }),
    ),
  )
}

test("a tracked part gives its own text, and follows no aria-labelledby or aria-label on it", async () => {
  const page = await mount(
    createElement(
      "div",
      null,
      createElement(
        "p",
        { id: "elsewhere" },
        "Elsewhere 6161",
      ),
      createElement(AriaParts, {
        descriptionProps: {
          "aria-labelledby": "inner-fragment",
        },
        errorProps: { "aria-labelledby": "elsewhere" },
        label: "inner",
      }),
      createElement(AriaParts, {
        descriptionProps: { "aria-label": "Said 7373" },
        errorProps: { "aria-label": "Said 7474" },
        label: "labelled",
      }),
    ),
  )

  for (const label of ["inner", "labelled"]) {
    expect(findEntry(page.registry, label)).toMatchObject({
      description: "Visible description fragment",
      error: "Visible error",
    })
  }

  expect(
    await readOutputs(page.registry, ["inner", "labelled"]),
  ).not.toMatch(/6161|7373|7474/)

  await page.unmount()
})

/**
 * Mounts `privatePart` beside a field and a composite that repeat
 * `phrase`, and checks that none of them shows it.
 */
const expectEchoWithheld = async (
  privatePart: ReturnType<typeof createElement>,
  phrase: string,
  pattern: RegExp,
) => {
  const page = await mount(
    createElement(
      "div",
      null,
      privatePart,
      createElement(Field, {
        description: phrase,
        error: phrase,
        id: "echo",
        label: "Echo field",
        value: phrase,
      }),
      createElement(NamedTabs, {
        label: "Echo tabs",
        tabs: ["Plain tab", phrase],
      }),
    ),
  )

  const echo = findEntry(page.registry, "Echo field")

  expect(echo).toBeDefined()

  expect(echo).not.toHaveProperty("description")

  expect(echo).not.toHaveProperty("error")

  expect(echo).toMatchObject({ isValueWithheld: true })

  expect(
    findEntry(page.registry, "Echo tabs")?.choices?.map(
      ({ label }) => label,
    ),
  ).toEqual(["Plain tab"])

  expect(
    await readOutputs(page.registry, [
      "Echo field",
      "Echo tabs",
    ]),
  ).not.toMatch(pattern)

  return page
}

test("all of a part marked hidden whole joins the echo check, and none of it shows in its own entry", async () => {
  const page = await expectEchoWithheld(
    createElement(Field, {
      description: "Hidden note 4343",
      descriptionProps: { "data-agent-hidden": "" },
      id: "noted",
      label: "Noted field",
    }),
    "Hidden note 4343",
    /4343/,
  )

  const noted = findEntry(page.registry, "Noted field")

  expect(noted).toBeDefined()

  expect(noted).not.toHaveProperty("description")

  await page.unmount()
})

test("a secret field that contributes to a composite keeps its error private", async () => {
  const page = await expectEchoWithheld(
    createElement(SecretComposite),
    "Composite 5858 expired",
    /5858/,
  )

  await page.unmount()
})

test("a secret field's error keeps each fragment alone as well as the whole sentence", async () => {
  const page = await expectEchoWithheld(
    // A password field's error, one fragment of it in bold.
    createElement(Field, {
      error: [
        "Code ",
        createElement(
          "strong",
          { key: "bold" },
          "Amber 9292",
        ),
        " expired",
      ],
      id: "pin",
      label: "Access code",
      type: "password",
    }),
    "Amber 9292",
    /9292/,
  )

  await page.unmount()
})

test("a computed name that spells private text is withheld, and a plain borrowed heading still blanks no name", async () => {
  const page = await mount(
    createElement(
      "div",
      null,
      createElement(Field, {
        error: "Amber 9292",
        id: "pin",
        label: "Access code",
        type: "password",
      }),
      createElement(SeamButton, { text: "Amber 9292" }),
      createElement("h3", { id: "email-heading" }, "Email"),
      createElement(Pointing, {
        id: "borrowing",
        labelledBy: "email-heading",
      }),
      createElement(SeamButton, { text: "Email" }),
    ),
  )

  const entries = listEntries(page.registry)

  const buttons = entries.filter(
    (entry) => entry.component === "Button",
  )

  expect(
    buttons.map(({ isNameWithheld, label }) => [
      label,
      isNameWithheld === true,
    ]),
  ).toEqual([
    ["", true],
    ["Email", false],
  ])

  expect(
    JSON.stringify(
      createAgentBridge(page.registry).snapshot(),
    ),
  ).not.toMatch(/9292/)

  await page.unmount()
})
