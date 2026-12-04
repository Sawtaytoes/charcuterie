import { act } from "react"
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
} from "../testing/index.ts"
import { RadioGroup } from "./RadioGroup.tsx"

const Plan = ({
  isReadOnly = false,
}: {
  isReadOnly?: boolean
}) => (
  <RadioGroup
    isReadOnly={isReadOnly}
    itemShape="tile"
    items={[
      { hint: "One seat", label: "Solo", value: "solo" },
      {
        hint: (
          <>
            Billed to{" "}
            <span data-agent-hidden>card 4242</span>
          </>
        ),
        label: "Team",
        value: "team",
      },
    ]}
    label="Plan"
    selectedValue="team"
  />
)

const NAMES = ["Plan", "Solo", "Team"]

test("the group is one singlePicker, and each choice is its option's whole shown name, hint included", async () => {
  const page = await renderForAgent(<Plan />)

  const bridge = page.bridge()

  expectAgentReadable(bridge, {
    actions: ["setValue"],
    kind: "singlePicker",
    label: "Plan",
  })

  expect(findEntry(bridge, "Plan")).toMatchObject({
    choices: [
      { label: "Solo One seat", value: "solo" },
      { label: "Team Billed to", value: "team" },
    ],
    component: "RadioGroup",
    value: "team",
  })

  for (const choice of findEntry(bridge, "Plan").choices ??
    []) {
    expect(
      page.canvas.getByRole("radio", {
        name: (name: string) => name.includes(choice.label),
      }),
    ).toBeDefined()
  }

  await act(async () => {
    page.canvas.getByRole("radio", { name: /Solo/ }).click()
  })

  expect(findEntry(bridge, "Plan")).toMatchObject({
    value: "solo",
  })

  expect(
    await readEveryOutput(bridge, [...NAMES, "card 4242"]),
  ).not.toMatch(/4242/)

  await expectAgentNamesUnique(bridge)

  await page.unmount()
})

test("a read-only group offers no verbs", async () => {
  const page = await renderForAgent(<Plan isReadOnly />)

  expectAgentReadable(page.bridge(), {
    actions: [],
    kind: "singlePicker",
    label: "Plan",
  })

  await page.unmount()
})

test("hidden: the group is left out", async () => {
  const page = await renderForAgent(<Plan />, "hidden")

  const bridge = page.bridge()

  expect(readEntries(bridge)).toEqual([])

  expect(await readEveryOutput(bridge, NAMES)).not.toMatch(
    /Plan|Solo|Team/,
  )

  await page.unmount()
})

test("secret: the value and the choices are redacted", async () => {
  const page = await renderForAgent(<Plan />, "secret")

  const bridge = page.bridge()

  expect(readEntries(bridge)).toMatchObject([
    { isSecret: true, label: "Plan", value: "[redacted]" },
  ])

  expect(await readEveryOutput(bridge, NAMES)).not.toMatch(
    /Solo|Team|"choices"/,
  )

  await page.unmount()
})

test("read-denied: the group is left out", async () => {
  const page = await renderForAgent(<Plan />)

  const bridge = page.bridge({
    canRead: ({ label }) => label !== "Plan",
  })

  expect(readEntries(bridge)).toEqual([])

  expect(await readEveryOutput(bridge, NAMES)).not.toMatch(
    /Plan|Solo|Team/,
  )

  await page.unmount()
})
