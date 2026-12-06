/**
 * What an agent sees of `Button` and `IconButton` under a provider:
 * one `button` entry on one element, named by what a person reads.
 * Their behavior for a person is Gherkin (`button.feature`); this file
 * covers only the bridge's registration.
 */

import { createRef } from "react"
import { expect, test } from "vitest"

import {
  findEntry,
  readEntries,
  readEveryOutput,
  renderForAgent,
} from "../agentBridge.testHelpers.tsx"
import { IconButton } from "../IconButton/IconButton.tsx"
import {
  expectAgentNamesUnique,
  expectAgentReadable,
} from "../testing/agent/index.ts"
import { Button } from "./Button.tsx"

test("a button is one button entry, named by its text, with hidden text removed", async () => {
  const page = await renderForAgent(
    <Button>
      Save <span data-agent-hidden>draft 7731</span>
    </Button>,
  )

  const bridge = page.bridge()

  expectAgentReadable(bridge, {
    actions: ["press"],
    kind: "button",
    label: "Save",
  })

  expect(readEntries(bridge)).toEqual([
    {
      actions: ["press"],
      component: "Button",
      kind: "button",
      label: "Save",
      ref: expect.any(String),
    },
  ])

  expect(
    await readEveryOutput(bridge, ["Save", "draft 7731"]),
  ).not.toMatch(/7731/)

  await expectAgentNamesUnique(bridge)

  await page.unmount()
})

test("a disabled or loading button offers no verbs", async () => {
  const page = await renderForAgent(
    <>
      <Button isDisabled>Delete</Button>
      <Button isLoading>Upload</Button>
    </>,
  )

  const bridge = page.bridge()

  expect(findEntry(bridge, "Delete")).toMatchObject({
    actions: [],
    isDisabled: true,
  })

  // A loading button's name says so, as its spinner announces it.
  expect(
    findEntry(bridge, "Loading… Upload"),
  ).toMatchObject({
    actions: [],
    isDisabled: true,
  })

  await page.unmount()
})

test("an icon button is one IconButton entry named by its label, and the caller's ref still gets the element", async () => {
  const ref = createRef<HTMLButtonElement>()

  const page = await renderForAgent(
    <IconButton label="Refresh" ref={ref}>
      R
    </IconButton>,
  )

  const bridge = page.bridge()

  expect(readEntries(bridge)).toEqual([
    {
      actions: ["press"],
      component: "IconButton",
      kind: "button",
      label: "Refresh",
      ref: expect.any(String),
    },
  ])

  expect(ref.current).toBe(
    page.canvas.getByRole("button", { name: "Refresh" }),
  )

  await page.unmount()

  expect(ref.current).toBeNull()
})

test("hidden: a button is left out; read-denied: too", async () => {
  const hidden = await renderForAgent(
    <Button>Save</Button>,
    "hidden",
  )

  expect(readEntries(hidden.bridge())).toEqual([])

  await hidden.unmount()

  const page = await renderForAgent(<Button>Save</Button>)

  expect(
    readEntries(
      page.bridge({
        canRead: ({ label }) => label !== "Save",
      }),
    ),
  ).toEqual([])

  await page.unmount()
})
