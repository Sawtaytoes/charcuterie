/**
 * What an agent sees of `BadgeButton` under a provider: one `button`
 * entry on its one element, named by what a person reads, as `Button`
 * is. Its behavior for a person is in `BadgeButton.test.tsx`; this
 * file covers only the bridge's registration.
 */

import { AgentRegion } from "@charcuterie/logic/agent/react"
import { createRef } from "react"
import { expect, test } from "vitest"

import {
  findEntry,
  readEntries,
  readEveryOutput,
  renderForAgent,
} from "../agentBridge.testHelpers.tsx"
import {
  expectAgentNamesUnique,
  expectAgentReadable,
} from "../testing/agent/index.ts"
import { BadgeButton } from "./BadgeButton.tsx"

const ignore = () => undefined

test("a badge button is one BadgeButton entry, named by its text, with hidden text removed, and the caller's ref still gets the element", async () => {
  const ref = createRef<HTMLButtonElement>()

  const page = await renderForAgent(
    <BadgeButton onClick={ignore} ref={ref}>
      Start point <span data-agent-hidden>0412</span>
    </BadgeButton>,
  )

  const bridge = page.bridge()

  expectAgentReadable(bridge, {
    actions: ["press"],
    kind: "button",
    label: "Start point",
  })

  expect(readEntries(bridge)).toEqual([
    {
      actions: ["press"],
      component: "BadgeButton",
      kind: "button",
      label: "Start point",
      ref: expect.any(String),
    },
  ])

  expect(
    await readEveryOutput(bridge, ["Start point", "0412"]),
  ).not.toMatch(/0412/)

  await expectAgentNamesUnique(bridge)

  expect(ref.current).toBe(
    page.canvas.getByRole("button", {
      name: /Start point/,
    }),
  )

  await page.unmount()

  expect(ref.current).toBeNull()
})

test("a disabled badge button offers no verbs", async () => {
  const page = await renderForAgent(
    <>
      <BadgeButton isDisabled onClick={ignore}>
        Locked
      </BadgeButton>
      <BadgeButton onClick={ignore}>Open</BadgeButton>
    </>,
  )

  const bridge = page.bridge()

  expect(findEntry(bridge, "Locked")).toMatchObject({
    actions: [],
    isDisabled: true,
  })

  expect(findEntry(bridge, "Open")).toMatchObject({
    actions: ["press"],
  })

  await page.unmount()
})

test("hidden: a badge button is left out; read-denied: too; a visible, readable one beside each registers", async () => {
  const hidden = await renderForAgent(
    <>
      <AgentRegion isHidden>
        <BadgeButton onClick={ignore}>Drop</BadgeButton>
      </AgentRegion>
      <BadgeButton onClick={ignore}>Keep</BadgeButton>
    </>,
  )

  expect(
    readEntries(hidden.bridge()).map(({ label }) => label),
  ).toEqual(["Keep"])

  await hidden.unmount()

  const page = await renderForAgent(
    <>
      <BadgeButton onClick={ignore}>Drop</BadgeButton>
      <BadgeButton onClick={ignore}>Keep</BadgeButton>
    </>,
  )

  expect(
    readEntries(
      page.bridge({
        canRead: ({ label }) => label !== "Drop",
      }),
    ).map(({ label }) => label),
  ).toEqual(["Keep"])

  await page.unmount()
})
