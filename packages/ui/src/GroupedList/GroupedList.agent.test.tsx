/**
 * What an agent sees of `GroupedList`'s rows under a provider: each
 * row is an agent row scope keyed by the item's `key` and named by its
 * `label`, so the controls in its `actions` and `content` carry `row`.
 */

import { expect, test } from "vitest"

import {
  readEntries,
  readEveryOutput,
  renderForAgent,
} from "../agentBridge.testHelpers.tsx"
import { Button } from "../Button/Button.tsx"
import { expectAgentNamesUnique } from "../testing/agent/index.ts"
import type { GroupedListItem } from "./GroupedList.tsx"
import { GroupedList } from "./GroupedList.tsx"

const toItem = (
  key: string,
  label: string,
): GroupedListItem => ({
  actions: <Button>Open</Button>,
  key,
  label,
})

const renderList = (
  groups: readonly {
    items: readonly GroupedListItem[]
    key: string
  }[],
) => (
  <GroupedList
    groups={groups.map(({ items, key }) => ({
      heading: `Group ${key}`,
      items,
      key,
    }))}
  />
)

/** Each "Open" entry's `row`, in mount order. */
const readOpenRows = (
  entries: ReturnType<typeof readEntries>,
) =>
  entries
    .filter((entry) => entry.label === "Open")
    .map((entry) => entry.row)

test("each row is named by its label, in every group, and its actions carry the row", async () => {
  const page = await renderForAgent(
    renderList([
      {
        items: [
          toItem("lobby", "Lobby"),
          toItem("kitchen", "Kitchen"),
        ],
        key: "one",
      },
      // The same item key in another group is another row.
      { items: [toItem("lobby", "Hallway")], key: "two" },
    ]),
  )

  const bridge = page.bridge()

  expect(readOpenRows(readEntries(bridge))).toEqual([
    "Lobby",
    "Kitchen",
    "Hallway",
  ])

  await expectAgentNamesUnique(bridge)

  await page.unmount()
})

test("two rows with the same label are ambiguous, and each keeps its own entry", async () => {
  const page = await renderForAgent(
    renderList([
      {
        items: [
          toItem("first", "Lobby"),
          toItem("second", "Lobby"),
        ],
        key: "one",
      },
    ]),
  )

  const bridge = page.bridge()

  const opens = readEntries(bridge).filter(
    (entry) => entry.label === "Open",
  )

  expect(opens.map((entry) => entry.row)).toEqual([
    "Lobby",
    "Lobby",
  ])

  expect(
    new Set(opens.map((entry) => entry.ref)).size,
  ).toBe(2)

  await expect(
    expectAgentNamesUnique(bridge),
  ).rejects.toThrow(
    /in row "Lobby" is not the only fit for "Open"/,
  )

  await page.unmount()
})

test("a row whose key changes is a different row, with new refs", async () => {
  const page = await renderForAgent(
    renderList([
      {
        items: [
          toItem("lobby", "Lobby"),
          toItem("kitchen", "Kitchen"),
        ],
        key: "one",
      },
    ]),
  )

  const bridge = page.bridge()

  const [lobbyBefore, kitchenBefore] = readEntries(
    bridge,
  ).filter((entry) => entry.label === "Open")

  await page.rerender(
    renderList([
      {
        items: [
          toItem("lobby", "Main lobby"),
          toItem("kitchen-2", "Kitchen"),
        ],
        key: "one",
      },
    ]),
  )

  // The old "kitchen" row may still be leaving, inert, with its motion.
  const opens = readEntries(bridge).filter(
    (entry) => entry.label === "Open",
  )

  expect(
    opens.find((entry) => entry.ref === lobbyBefore?.ref)
      ?.row,
  ).toBe("Main lobby")

  const newKitchen = opens.find(
    (entry) =>
      entry.row === "Kitchen" &&
      entry.ref !== kitchenBefore?.ref,
  )

  expect(newKitchen).toBeDefined()

  await page.unmount()
})

test("a hidden list gives no row, and a visible control beside it still reads", async () => {
  const page = await renderForAgent(
    <>
      <Button>Visible</Button>
      <div data-agent-hidden>
        {renderList([
          { items: [toItem("vault", "Vault")], key: "one" },
        ])}
      </div>
    </>,
  )

  const bridge = page.bridge()

  expect(
    readEntries(bridge).map((entry) => entry.label),
  ).toEqual(["Visible"])

  expect(
    await readEveryOutput(bridge, ["Open", "Vault"]),
  ).not.toMatch(/Vault/)

  await page.unmount()
})
