/**
 * What an agent sees of `ReorderList`'s rows under a provider: each
 * row is an agent row scope keyed by the item's `key` and named by its
 * `label`, so the controls `renderItem` draws carry `row`. A row keeps
 * its refs when it moves.
 */

import { expect, test } from "vitest"

import {
  readEntries,
  renderForAgent,
} from "../agentBridge.testHelpers.tsx"
import { Button } from "../Button/Button.tsx"
import { expectAgentNamesUnique } from "../testing/agent/index.ts"
import type { ReorderListItem } from "./ReorderList.tsx"
import { ReorderList } from "./ReorderList.tsx"

const renderList = (
  items: readonly ReorderListItem[],
  onReorder: (
    fromIndex: number,
    toIndex: number,
  ) => void = () => undefined,
) => (
  <ReorderList
    items={items}
    label="Queue"
    onReorder={onReorder}
    renderItem={({ isFirst, item, moveBy }) => (
      <>
        <span>{item.label}</span>
        <Button
          isDisabled={isFirst}
          onClick={() => {
            moveBy(-1)
          }}
        >
          Earlier
        </Button>
      </>
    )}
  />
)

/** Each "Earlier" entry's `row` and `ref`, in mount order. */
const readEarlier = (
  entries: ReturnType<typeof readEntries>,
) =>
  entries
    .filter((entry) => entry.label === "Earlier")
    .map(({ ref, row }) => ({ ref, row }))

test("each row is named by its label, and the controls it renders carry the row", async () => {
  const page = await renderForAgent(
    renderList([
      { key: "a", label: "Alpha" },
      { key: "b", label: "Beta" },
    ]),
  )

  const bridge = page.bridge()

  expect(
    readEarlier(readEntries(bridge)).map(({ row }) => row),
  ).toEqual(["Alpha", "Beta"])

  await expectAgentNamesUnique(bridge)

  await page.unmount()
})

test("a row that moves keeps its refs and its row", async () => {
  let items: readonly ReorderListItem[] = [
    { key: "a", label: "Alpha" },
    { key: "b", label: "Beta" },
  ]

  const page = await renderForAgent(renderList(items))

  const bridge = page.bridge()

  const before = readEarlier(readEntries(bridge))

  items = [items[1], items[0]].filter(
    (item): item is ReorderListItem => item !== undefined,
  )

  await page.rerender(renderList(items))

  const after = readEarlier(readEntries(bridge))

  // The move happened: Beta is first now, so its "Earlier" is
  // disabled. The snapshot keeps mount order, not page order.
  expect(
    readEntries(bridge)
      .filter((entry) => entry.label === "Earlier")
      .map(({ isDisabled, row }) => ({ isDisabled, row })),
  ).toEqual([
    { isDisabled: undefined, row: "Alpha" },
    { isDisabled: true, row: "Beta" },
  ])

  expect(
    new Map(after.map(({ ref, row }) => [row, ref])),
  ).toEqual(
    new Map(before.map(({ ref, row }) => [row, ref])),
  )

  await page.unmount()
})

test("two rows with the same label are ambiguous", async () => {
  const page = await renderForAgent(
    renderList([
      { key: "a", label: "Alpha" },
      { key: "b", label: "Alpha" },
    ]),
  )

  const bridge = page.bridge()

  const earlier = readEarlier(readEntries(bridge))

  expect(earlier.map(({ row }) => row)).toEqual([
    "Alpha",
    "Alpha",
  ])

  expect(new Set(earlier.map(({ ref }) => ref)).size).toBe(
    2,
  )

  await expect(
    expectAgentNamesUnique(bridge),
  ).rejects.toThrow(
    /in row "Alpha" is not the only fit for "Earlier"/,
  )

  await page.unmount()
})
