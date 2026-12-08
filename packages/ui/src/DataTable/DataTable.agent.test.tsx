/**
 * What an agent sees of `DataTable`'s rows under a provider: each row
 * is an agent row scope keyed by `getRowKey`, so every control in it
 * carries `row`, the row's name, from `getRowLabel`, or else from
 * `selection.getRowLabel`. A row with neither has a key and no name.
 */

import type { AgentReadContext } from "@charcuterie/logic/agent"
import { expect, test, vi } from "vitest"

import {
  findEntry,
  readEntries,
  readEveryOutput,
  renderForAgent,
} from "../agentBridge.testHelpers.tsx"
import { Button } from "../Button/Button.tsx"
import { Field } from "../Field/Field.tsx"
import { GroupedList } from "../GroupedList/GroupedList.tsx"
import { expectAgentNamesUnique } from "../testing/agent/index.ts"
import type {
  DataTableColumn,
  DataTableProps,
} from "./DataTable.tsx"
import { DataTable } from "./DataTable.tsx"

type Member = { id: string; name: string }

const MEMBERS: readonly Member[] = [
  { id: "sam", name: "Sam Rivera" },
  { id: "ada", name: "Ada Park" },
]

const COLUMNS: readonly DataTableColumn<Member>[] = [
  {
    header: "Name",
    key: "name",
    renderCell: (member) => member.name,
  },
  {
    header: "Actions",
    key: "actions",
    renderCell: () => <Button>Remove</Button>,
  },
]

const renderMembers = (
  props: Partial<DataTableProps<Member>> = {},
) => (
  <DataTable
    columns={COLUMNS}
    getRowKey={(member) => member.id}
    label="Project members"
    rows={MEMBERS}
    {...props}
  />
)

/** Each "Remove" entry's `row`, in mount order, `undefined` for none. */
const readRemoveRows = (
  entries: ReturnType<typeof readEntries>,
) =>
  entries
    .filter((entry) => entry.label === "Remove")
    .map((entry) => entry.row)

/** A `canRead` that allows everything and keeps what it was asked. */
const recordReads = () => {
  const contexts: AgentReadContext[] = []

  return {
    canRead: (context: AgentReadContext) => {
      contexts.push(context)

      return true
    },
    contexts,
  }
}

test("getRowLabel names each row, and every control in it carries the row", async () => {
  const page = await renderForAgent(
    renderMembers({
      getRowLabel: (member) => member.name,
    }),
  )

  const reads = recordReads()

  const bridge = page.bridge({ canRead: reads.canRead })

  expect(readRemoveRows(readEntries(bridge))).toEqual([
    "Sam Rivera",
    "Ada Park",
  ])

  // The policy sees the row's key as well as its name.
  expect(
    reads.contexts
      .filter((context) => context.label === "Remove")
      .map(({ row, rowKey }) => ({ row, rowKey })),
  ).toEqual([
    { row: "Sam Rivera", rowKey: "sam" },
    { row: "Ada Park", rowKey: "ada" },
  ])

  // Two "Remove" buttons in two named rows can each be named.
  await expectAgentNamesUnique(bridge)

  await page.unmount()
})

test("with only selection.getRowLabel, the rows take their names from it, checkboxes included", async () => {
  const page = await renderForAgent(
    renderMembers({
      selection: {
        getRowLabel: (member) => member.name,
        onSelectionChange: () => undefined,
        selectedRowKeys: ["ada"],
      },
    }),
  )

  const bridge = page.bridge()

  expect(readRemoveRows(readEntries(bridge))).toEqual([
    "Sam Rivera",
    "Ada Park",
  ])

  // Each row's checkbox is named by the same text and sits in its row.
  expect(
    readEntries(bridge)
      .filter((entry) => entry.component === "Checkbox")
      .map(({ label, row, value }) => ({
        label,
        row,
        value,
      })),
  ).toEqual([
    {
      label: "Select all rows",
      row: undefined,
      value: false,
    },
    {
      label: "Sam Rivera",
      row: "Sam Rivera",
      value: false,
    },
    { label: "Ada Park", row: "Ada Park", value: true },
  ])

  await page.unmount()
})

test("a top-level getRowLabel wins over selection.getRowLabel", async () => {
  const page = await renderForAgent(
    renderMembers({
      getRowLabel: (member) => member.name,
      selection: {
        getRowLabel: (member) => `Select ${member.name}`,
        onSelectionChange: () => undefined,
        selectedRowKeys: [],
      },
    }),
  )

  const bridge = page.bridge()

  expect(readRemoveRows(readEntries(bridge))).toEqual([
    "Sam Rivera",
    "Ada Park",
  ])

  expect(findEntry(bridge, "Select Sam Rivera").row).toBe(
    "Sam Rivera",
  )

  await page.unmount()
})

test("with no label source, a row has a key and no row name", async () => {
  const page = await renderForAgent(renderMembers())

  const reads = recordReads()

  const bridge = page.bridge({ canRead: reads.canRead })

  const removes = readEntries(bridge).filter(
    (entry) => entry.label === "Remove",
  )

  expect(removes).toHaveLength(2)

  for (const entry of removes) {
    expect(entry).not.toHaveProperty("row")
  }

  // The key still binds each entry to its row for a policy.
  expect(
    reads.contexts
      .filter((context) => context.label === "Remove")
      .map(({ row, rowKey }) => ({ row, rowKey })),
  ).toEqual([
    { row: undefined, rowKey: "sam" },
    { row: undefined, rowKey: "ada" },
  ])

  // With no row name, an agent can tell the two apart only by ref.
  await expect(
    expectAgentNamesUnique(bridge),
  ).rejects.toThrow(/"Remove"/)

  await page.unmount()
})

test("a blank label gives no row name", async () => {
  const page = await renderForAgent(
    renderMembers({ getRowLabel: () => "   " }),
  )

  for (const entry of readEntries(page.bridge())) {
    expect(entry).not.toHaveProperty("row")
  }

  await page.unmount()
})

test("two rows with the same name are ambiguous, and each keeps its own entries and refs", async () => {
  const page = await renderForAgent(
    renderMembers({
      getRowLabel: () => "Sam Rivera",
    }),
  )

  const bridge = page.bridge()

  const removes = readEntries(bridge).filter(
    (entry) => entry.label === "Remove",
  )

  expect(removes.map((entry) => entry.row)).toEqual([
    "Sam Rivera",
    "Sam Rivera",
  ])

  expect(
    new Set(removes.map((entry) => entry.ref)).size,
  ).toBe(2)

  // The whole row name is the same, so naming the row tells nothing.
  await expect(
    expectAgentNamesUnique(bridge),
  ).rejects.toThrow(
    /in row "Sam Rivera" is not the only fit for "Remove"/,
  )

  await page.unmount()
})

test("a row whose key changes is a different row, with new refs; a new name on the same key keeps them", async () => {
  const getRowLabel = (member: Member) => member.name

  const page = await renderForAgent(
    renderMembers({ getRowLabel }),
  )

  const bridge = page.bridge()

  const [samBefore, adaBefore] = readEntries(bridge).filter(
    (entry) => entry.label === "Remove",
  )

  // Ada's key changes; Sam keeps his key under a new name.
  await page.rerender(
    renderMembers({
      getRowLabel,
      rows: [
        { id: "sam", name: "Sam R. Rivera" },
        { id: "ada-2", name: "Ada Park" },
      ],
    }),
  )

  const [samAfter, adaAfter] = readEntries(bridge).filter(
    (entry) => entry.label === "Remove",
  )

  expect(samAfter).toMatchObject({
    ref: samBefore?.ref,
    row: "Sam R. Rivera",
  })

  expect(adaAfter?.row).toBe("Ada Park")

  expect(adaAfter?.ref).not.toBe(adaBefore?.ref)

  await page.unmount()
})

test("a row name is author text: a policy can deny by row, and a hidden table gives nothing", async () => {
  const denied = await renderForAgent(
    renderMembers({
      getRowLabel: (member) => member.name,
    }),
  )

  const bridge = denied.bridge({
    canRead: ({ row }) => row !== "Ada Park",
  })

  expect(readRemoveRows(readEntries(bridge))).toEqual([
    "Sam Rivera",
  ])

  expect(
    await readEveryOutput(bridge, ["Remove", "Ada Park"]),
  ).not.toMatch(/Ada/)

  await denied.unmount()

  const hidden = await renderForAgent(
    <>
      <Button>Visible</Button>
      {renderMembers({
        getRowLabel: (member) => member.name,
      })}
    </>,
  )

  // A positive control: the visible table shows its rows.
  expect(
    readRemoveRows(readEntries(hidden.bridge())),
  ).toEqual(["Sam Rivera", "Ada Park"])

  await hidden.rerender(
    <>
      <Button>Visible</Button>
      <div data-agent-hidden>
        {renderMembers({
          getRowLabel: (member) => member.name,
        })}
      </div>
    </>,
  )

  const hiddenBridge = hidden.bridge()

  expect(
    readEntries(hiddenBridge).map((one) => one.label),
  ).toEqual(["Visible"])

  expect(
    await readEveryOutput(hiddenBridge, [
      "Remove",
      "Sam Rivera",
      "Ada Park",
    ]),
  ).not.toMatch(/Sam|Ada/)

  await hidden.unmount()
})

test("a row name that spells a secret value the page holds is scrubbed", async () => {
  const page = await renderForAgent(
    <>
      <Field label="Password">
        <input defaultValue="hunter22" type="password" />
      </Field>
      {renderMembers({
        getRowLabel: (member) =>
          member.id === "sam" ? "hunter22" : member.name,
      })}
    </>,
  )

  const bridge = page.bridge()

  expect(readRemoveRows(readEntries(bridge))).toEqual([
    "[redacted]",
    "Ada Park",
  ])

  expect(
    await readEveryOutput(bridge, ["Remove", "Password"]),
  ).not.toMatch(/hunter22/)

  await page.unmount()
})

test("a table inside another row: its controls carry the nearest row", async () => {
  const page = await renderForAgent(
    <GroupedList
      groups={[
        {
          heading: "Teams",
          items: [
            {
              actions: <Button>Archive</Button>,
              content: renderMembers({
                getRowLabel: (member) => member.name,
              }),
              key: "core",
              label: "Core team",
            },
          ],
          key: "teams",
        },
      ]}
    />,
  )

  const bridge = page.bridge()

  expect(findEntry(bridge, "Archive").row).toBe("Core team")

  expect(readRemoveRows(readEntries(bridge))).toEqual([
    "Sam Rivera",
    "Ada Park",
  ])

  await page.unmount()
})

test("inside a provider, getRowLabel is called with each row", async () => {
  const getRowLabel = vi.fn((member: Member) => member.name)

  const page = await renderForAgent(
    renderMembers({ getRowLabel }),
  )

  expect(
    getRowLabel.mock.calls.map(([member]) => member.id),
  ).toEqual(expect.arrayContaining(["sam", "ada"]))

  await page.unmount()
})
