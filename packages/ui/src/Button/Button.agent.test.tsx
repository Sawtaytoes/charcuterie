/**
 * What an agent sees of `Button` and `IconButton` under a provider:
 * one `button` entry on one element, named by what a person reads.
 * Their behavior for a person is Gherkin (`button.feature`); this file
 * covers only the bridge's registration.
 */

import { AgentRegion } from "@charcuterie/logic/agent/react"
import { createRef } from "react"
import { createPortal } from "react-dom"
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

test("hidden: a button is left out; read-denied: too; a visible, readable button beside each registers", async () => {
  const hidden = await renderForAgent(
    <>
      <AgentRegion isHidden>
        <Button>Save</Button>
      </AgentRegion>
      <Button>Keep</Button>
    </>,
  )

  expect(
    readEntries(hidden.bridge()).map(({ label }) => label),
  ).toEqual(["Keep"])

  await hidden.unmount()

  const page = await renderForAgent(
    <>
      <Button>Save</Button>
      <Button>Keep</Button>
    </>,
  )

  expect(
    readEntries(
      page.bridge({
        canRead: ({ label }) => label !== "Save",
      }),
    ).map(({ label }) => label),
  ).toEqual(["Keep"])

  await page.unmount()
})

test("a button inside an inert shadow host offers no verbs, and one under a host that is not inert keeps press", async () => {
  const inertHost = document.createElement("div")

  inertHost.inert = true

  const openHost = document.createElement("div")

  document.body.append(inertHost, openHost)

  const page = await renderForAgent(
    <>
      {createPortal(
        <Button>Behind a dialog</Button>,
        inertHost.attachShadow({ mode: "open" }),
      )}
      {createPortal(
        <Button>In the open</Button>,
        openHost.attachShadow({ mode: "open" }),
      )}
    </>,
  )

  const bridge = page.bridge()

  expect(
    findEntry(bridge, "Behind a dialog"),
  ).toMatchObject({
    actions: [],
    isDisabled: true,
  })

  expect(findEntry(bridge, "In the open")).toMatchObject({
    actions: ["press"],
  })

  await page.unmount()

  inertHost.remove()

  openHost.remove()
})
