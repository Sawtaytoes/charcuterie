/**
 * What an agent sees of `Slider` under a provider: one `number` entry,
 * read from the track's `aria-valuenow`, with its range.
 */

import { act, useState } from "react"
import { expect, test } from "vitest"

import {
  findEntry,
  readEntries,
  renderForAgent,
} from "../agentBridge.testHelpers.tsx"
import {
  expectAgentNamesUnique,
  expectAgentReadable,
} from "../testing/agent/index.ts"
import { Slider } from "./Slider.tsx"

const Volume = () => {
  const [value, setValue] = useState(40)

  return (
    <Slider
      label="Volume"
      max={100}
      min={0}
      onChange={setValue}
      step={5}
      value={value}
    />
  )
}

test("a slider is one number entry with its value and its range, and a person's change is the next read", async () => {
  const page = await renderForAgent(<Volume />)

  const bridge = page.bridge()

  expectAgentReadable(bridge, {
    actions: ["setValue"],
    kind: "number",
    label: "Volume",
  })

  expect(findEntry(bridge, "Volume")).toEqual({
    actions: ["setValue"],
    component: "Slider",
    kind: "number",
    label: "Volume",
    max: 100,
    min: 0,
    ref: expect.any(String),
    step: 5,
    value: 40,
  })

  const track = page.canvas.getByRole("slider", {
    name: "Volume",
  })

  await act(async () => {
    track.focus()

    track.dispatchEvent(
      new KeyboardEvent("keydown", {
        bubbles: true,
        key: "ArrowRight",
      }),
    )
  })

  expect(findEntry(bridge, "Volume").value).toBe(45)

  await expectAgentNamesUnique(bridge)

  await page.unmount()
})

test("a disabled or read-only slider offers no verbs, and a reversed range reads low to high", async () => {
  const page = await renderForAgent(
    <>
      <Slider isDisabled label="Bass" value={3} />
      <Slider isReadOnly label="Treble" value={2} />
      <Slider
        label="Balance"
        max={-10}
        min={10}
        value={0}
      />
    </>,
  )

  const bridge = page.bridge()

  expect(findEntry(bridge, "Bass")).toMatchObject({
    actions: [],
    isDisabled: true,
  })

  expect(findEntry(bridge, "Treble")).toMatchObject({
    actions: [],
    isReadOnly: true,
  })

  expect(findEntry(bridge, "Balance")).toMatchObject({
    max: 10,
    min: -10,
    value: 0,
  })

  await page.unmount()
})

test("secret: a slider's value is redacted", async () => {
  const page = await renderForAgent(
    <Slider label="Volume" value={40} />,
    "secret",
  )

  expect(readEntries(page.bridge())).toMatchObject([
    {
      isSecret: true,
      label: "Volume",
      value: "[redacted]",
    },
  ])

  await page.unmount()
})
