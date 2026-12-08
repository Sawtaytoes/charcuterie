/**
 * Composites whose kind is not a picker's, around stock controls: each
 * merges its parts as `@charcuterie/logic` 2.17.0 merged them, and a
 * `Picker` among the parts gives only its marks. So a composite keeps
 * the choices, the value, and the range its other parts gave it before
 * pickers registered.
 */

import type { AgentEntryDescriptor } from "@charcuterie/logic/agent/react"
import { AgentCompositeScope } from "@charcuterie/logic/agent/react"
import type { ReactNode } from "react"
import { expect, test } from "vitest"

import {
  findEntry,
  renderForAgent,
} from "./agentBridge.testHelpers.tsx"
import { Picker } from "./Picker/Picker.tsx"
import { RadioGroup } from "./RadioGroup/RadioGroup.tsx"
import { Slider } from "./Slider/Slider.tsx"
import { TextLink } from "./TextLink/TextLink.tsx"

/** A visible anchor for a composite, outside what it holds. */
const mountAnchor = () => {
  const anchor = document.body.appendChild(
    document.createElement("span"),
  )

  anchor.textContent = "Composite"

  return anchor
}

/**
 * Renders `children` inside a composite named "Composite", with
 * `fields` as its own, anchored on a new visible element, and returns
 * the page and a cleanup.
 */
const renderInComposite = async (
  fields: Pick<AgentEntryDescriptor, "kind"> &
    Partial<AgentEntryDescriptor>,
  children: ReactNode,
) => {
  const anchor = mountAnchor()

  const page = await renderForAgent(
    <AgentCompositeScope
      descriptor={{
        component: "Composite",
        label: "Composite",
        ownership: "caller",
        ...fields,
        getElement: () => anchor,
      }}
    >
      {children}
    </AgentCompositeScope>,
  )

  return {
    cleanUp: async () => {
      await page.unmount()

      anchor.remove()
    },
    page,
  }
}

test("a text composite whose read is a radio group's selected hidden option keeps the group's choices, so its value is withheld", async () => {
  const { cleanUp, page } = await renderInComposite(
    { kind: "text", read: () => "opaque-atlas" },
    <RadioGroup
      items={[
        { label: "Solo", value: "solo" },
        {
          label: (
            <span data-agent-hidden>opaque-atlas</span>
          ),
          value: "opaque-atlas",
        },
      ]}
      label="Plan"
      selectedValue="opaque-atlas"
    />,
  )

  try {
    const entry = findEntry(page.bridge(), "Composite")

    expect(entry).toMatchObject({
      isValueWithheld: true,
      kind: "text",
    })

    expect("value" in entry).toBe(false)
  } finally {
    await cleanUp()
  }
})

test("a link composite with a picker before its link publishes the link's destination, not the picker's value", async () => {
  const { cleanUp, page } = await renderInComposite(
    { kind: "link" },
    <>
      <Picker
        label="Region"
        onChange={() => undefined}
        options={[
          { label: "Atlas", value: "atlas" },
          { label: "Beta", value: "beta" },
        ]}
        value="atlas"
      />
      <TextLink href="#details">Details</TextLink>
    </>,
  )

  try {
    expect(
      findEntry(page.bridge(), "Composite"),
    ).toMatchObject({ kind: "link", value: "#details" })
  } finally {
    await cleanUp()
  }
})

test("a text composite with a slider keeps the slider's min, max, and step", async () => {
  const { cleanUp, page } = await renderInComposite(
    { kind: "text", read: () => "Loud" },
    <Slider
      label="Volume"
      max={100}
      min={0}
      onChange={() => undefined}
      step={5}
      value={40}
    />,
  )

  try {
    expect(
      findEntry(page.bridge(), "Composite"),
    ).toMatchObject({
      kind: "text",
      max: 100,
      min: 0,
      step: 5,
      value: "Loud",
    })
  } finally {
    await cleanUp()
  }
})
