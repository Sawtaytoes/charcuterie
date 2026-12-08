/**
 * A stock list's row name is held to a place label's rules. Each of
 * `DataTable`, `GroupedList`, `Board`, and `ReorderList` checks its
 * rows' names: a name that spells private text a control's name left
 * out in the same read is left out of `row`, and the row's entries say
 * `isRowWithheld: true`, as a place with the same label says
 * `isPlaceWithheld: true`. An app's own
 * `AgentRowScope` without `isLabelChecked` keeps 3.0.0's behavior.
 */

import {
  AgentPlaceScope,
  AgentRowScope,
} from "@charcuterie/logic/agent/react"
import type { ReactNode } from "react"
import { expect, test } from "vitest"

import {
  findEntry,
  readEntries,
  readEveryOutput,
  renderForAgent,
} from "./agentBridge.testHelpers.tsx"
import { Board } from "./Board/Board.tsx"
import { Button } from "./Button/Button.tsx"
import { DataTable } from "./DataTable/DataTable.tsx"
import { GroupedList } from "./GroupedList/GroupedList.tsx"
import { ReorderList } from "./ReorderList/ReorderList.tsx"

/** The button whose name hides who it removes. */
const removeButton = (
  <Button>
    Remove <span data-agent-secret>Sam Rivera</span>
  </Button>
)

type Member = { id: string; name: string }

const MEMBERS: readonly Member[] = [
  { id: "sam", name: "Sam Rivera" },
]

const LISTS: readonly {
  list: ReactNode
  name: string
}[] = [
  {
    list: (
      <GroupedList
        groups={[
          {
            heading: "Members",
            items: [
              {
                actions: removeButton,
                key: "sam",
                label: "Sam Rivera",
              },
            ],
            key: "members",
          },
        ]}
      />
    ),
    name: "GroupedList",
  },
  {
    list: (
      <DataTable
        columns={[
          {
            header: "Actions",
            key: "actions",
            renderCell: () => removeButton,
          },
        ]}
        getRowKey={(member) => member.id}
        getRowLabel={(member) => member.name}
        label="Members"
        rows={MEMBERS}
      />
    ),
    name: "DataTable",
  },
  {
    list: (
      <Board
        label="Members"
        laneLayout="rows"
        lanes={[
          {
            items: [
              {
                key: "sam",
                title: "Sam Rivera",
                trailing: removeButton,
              },
            ],
            key: "members",
            label: "Members",
          },
        ]}
      />
    ),
    name: "Board",
  },
  {
    list: (
      <ReorderList
        items={[{ key: "sam", label: "Sam Rivera" }]}
        label="Members"
        onReorder={() => undefined}
        renderItem={() => removeButton}
      />
    ),
    name: "ReorderList",
  },
]

test.each(LISTS)(
  "$name withholds a row name that spells text a control's name left out as private, as a place label is withheld",
  async ({ list }) => {
    const page = await renderForAgent(
      <AgentPlaceScope label="Sam Rivera">
        {list}
      </AgentPlaceScope>,
    )

    const bridge = page.bridge()

    const remove = findEntry(bridge, "Remove")

    expect(remove).toMatchObject({ isRowWithheld: true })

    expect(remove).not.toHaveProperty("row")

    // The place and the row are named by the same private text, and
    // each says it is withheld.
    const asked = JSON.stringify(
      await bridge.query({ within: "Remove" }),
    )

    expect(asked).toMatch(/"isPlaceWithheld":true/)

    expect(asked).toMatch(/"isRowWithheld":true/)

    expect(
      await readEveryOutput(bridge, ["Remove", "Members"]),
    ).not.toMatch(/Sam Rivera/)

    await page.unmount()
  },
)

test("the reviewer's repro: a GroupedList row beside a place of the same name gives neither name", async () => {
  const page = await renderForAgent(
    <>
      <AgentPlaceScope label="Sam Rivera">
        <Button>Edit</Button>
      </AgentPlaceScope>
      {LISTS[0]?.list}
    </>,
  )

  const bridge = page.bridge()

  expect(
    JSON.stringify(await bridge.query({ within: "Edit" })),
  ).toMatch(/"isPlaceWithheld":true/)

  const remove = findEntry(bridge, "Remove")

  expect(remove).toMatchObject({ isRowWithheld: true })

  expect(remove).not.toHaveProperty("row")

  expect(
    await readEveryOutput(bridge, ["Remove", "Edit"]),
  ).not.toMatch(/Sam Rivera/)

  await page.unmount()
})

test("a DataTable named by selection.getRowLabel withholds the row name too; the checkbox keeps its own label", async () => {
  const page = await renderForAgent(
    <DataTable
      columns={[
        {
          header: "Actions",
          key: "actions",
          renderCell: () => removeButton,
        },
      ]}
      getRowKey={(member) => member.id}
      label="Members"
      rows={MEMBERS}
      selection={{
        getRowLabel: (member) => member.name,
        onSelectionChange: () => undefined,
        selectedRowKeys: [],
      }}
    />,
  )

  const bridge = page.bridge()

  const remove = findEntry(bridge, "Remove")

  expect(remove).toMatchObject({ isRowWithheld: true })

  expect(remove).not.toHaveProperty("row")

  // The row's checkbox is named by its own visible `<label>`, an
  // entry name the page shows, as before this change. Only `row` is
  // withheld.
  expect(findEntry(bridge, "Sam Rivera")).toMatchObject({
    component: "Checkbox",
    isRowWithheld: true,
  })

  await page.unmount()
})

test("a row name the page does not hide is shown as before", async () => {
  const page = await renderForAgent(
    <GroupedList
      groups={[
        {
          heading: "Members",
          items: [
            {
              actions: <Button>Remove</Button>,
              key: "sam",
              label: "Sam Rivera",
            },
          ],
          key: "members",
        },
      ]}
    />,
  )

  const remove = findEntry(page.bridge(), "Remove")

  expect(remove).toMatchObject({ row: "Sam Rivera" })

  expect(remove).not.toHaveProperty("isRowWithheld")

  await page.unmount()
})

test("an app's own AgentRowScope without isLabelChecked keeps 3.0.0's behavior", async () => {
  const page = await renderForAgent(
    <AgentRowScope rowKey="sam" rowLabel="Sam Rivera">
      {removeButton}
    </AgentRowScope>,
  )

  const entries = readEntries(page.bridge())

  // The gap the next major closes: the author's name is trusted.
  expect(
    entries.find((entry) => entry.label === "Remove"),
  ).toMatchObject({ row: "Sam Rivera" })

  expect(
    entries.find((entry) => entry.label === "Remove"),
  ).not.toHaveProperty("isRowWithheld")

  await page.unmount()
})
