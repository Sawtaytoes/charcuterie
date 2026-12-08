/**
 * What an agent sees of `Board`'s cards under a provider: each card is
 * an agent row scope keyed by the item's `key` and named by its
 * `title`, so the card's controls carry `row`. A card that moves to
 * another lane is a new row in that lane, with new refs.
 */

import { expect, test } from "vitest"

import {
  readEntries,
  renderForAgent,
} from "../agentBridge.testHelpers.tsx"
import { Button } from "../Button/Button.tsx"
import { expectAgentNamesUnique } from "../testing/agent/index.ts"
import type { BoardProps } from "./Board.tsx"
import { Board } from "./Board.tsx"
import type { BoardItem } from "./BoardCard.tsx"

const toCard = (
  key: string,
  title: string,
  href?: string,
): BoardItem => ({
  ...(href === undefined ? {} : { href }),
  key,
  title,
  trailing: <Button>Assign</Button>,
})

// `rows` keeps every lane on screen at every width, so all four
// windows read the same cards.
const renderBoard = (lanes: BoardProps["lanes"]) => (
  <Board label="Work" laneLayout="rows" lanes={lanes} />
)

/** Each "Assign" entry's `row`, in mount order. */
const readAssignRows = (
  entries: ReturnType<typeof readEntries>,
) =>
  entries
    .filter((entry) => entry.label === "Assign")
    .map((entry) => entry.row)

test("each card is named by its title, and its controls carry the row", async () => {
  const page = await renderForAgent(
    renderBoard([
      {
        items: [
          toCard("t1", "Fix the login", "#t1"),
          toCard("t2", "Write the docs"),
        ],
        key: "todo",
        label: "Todo",
      },
      {
        items: [toCard("t3", "Ship it")],
        key: "done",
        label: "Done",
      },
    ]),
  )

  const bridge = page.bridge()

  const entries = readEntries(bridge)

  expect(readAssignRows(entries)).toEqual([
    "Fix the login",
    "Write the docs",
    "Ship it",
  ])

  // The card's title link sits in its own row too.
  expect(
    entries.find((entry) => entry.kind === "link"),
  ).toMatchObject({
    label: "Fix the login",
    row: "Fix the login",
  })

  await expectAgentNamesUnique(bridge)

  await page.unmount()
})

test("two cards with the same title are ambiguous", async () => {
  const page = await renderForAgent(
    renderBoard([
      {
        items: [
          toCard("t1", "Fix the login"),
          toCard("t2", "Fix the login"),
        ],
        key: "todo",
        label: "Todo",
      },
    ]),
  )

  const bridge = page.bridge()

  const assigns = readEntries(bridge).filter(
    (entry) => entry.label === "Assign",
  )

  expect(assigns.map((entry) => entry.row)).toEqual([
    "Fix the login",
    "Fix the login",
  ])

  expect(
    new Set(assigns.map((entry) => entry.ref)).size,
  ).toBe(2)

  await expect(
    expectAgentNamesUnique(bridge),
  ).rejects.toThrow(
    /in row "Fix the login" is not the only fit for "Assign"/,
  )

  await page.unmount()
})

test("a card keeps its refs while its lane re-renders, and a card with a new key is a new row", async () => {
  const page = await renderForAgent(
    renderBoard([
      {
        items: [
          toCard("t1", "Fix the login"),
          toCard("t2", "Write the docs"),
        ],
        key: "todo",
        label: "Todo",
      },
    ]),
  )

  const bridge = page.bridge()

  const [firstBefore, secondBefore] = readEntries(
    bridge,
  ).filter((entry) => entry.label === "Assign")

  await page.rerender(
    renderBoard([
      {
        items: [
          toCard("t1", "Fix the login page"),
          toCard("t2-new", "Write the docs"),
        ],
        key: "todo",
        label: "Todo",
      },
    ]),
  )

  const [firstAfter, secondAfter] = readEntries(
    bridge,
  ).filter((entry) => entry.label === "Assign")

  expect(firstAfter).toMatchObject({
    ref: firstBefore?.ref,
    row: "Fix the login page",
  })

  expect(secondAfter?.row).toBe("Write the docs")

  expect(secondAfter?.ref).not.toBe(secondBefore?.ref)

  await page.unmount()
})
