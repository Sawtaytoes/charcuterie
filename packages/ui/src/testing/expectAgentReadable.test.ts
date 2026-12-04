import type {
  AgentChoice,
  AgentEntryDescriptor,
} from "@charcuterie/logic/agent"
import {
  createAgentBridge,
  createAgentRegistry,
} from "@charcuterie/logic/agent"
import { describe, expect, test } from "vitest"

import {
  expectAgentNamesUnique,
  expectAgentReadable,
} from "./expectAgentReadable.ts"

const button = (label: string): AgentEntryDescriptor => ({
  component: "Button",
  kind: "button",
  label,
  ownership: "dom",
})

/** A real bridge over `labels`, each a button, with optional places and rows. */
const createPage = (
  entries: readonly (
    | string
    | { label: string; place?: string; row?: string }
  )[],
) => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  for (const entry of entries) {
    const { label, place, row } =
      typeof entry === "string" ? { label: entry } : entry

    const placeNode = place
      ? registry.registerPlace({ label: place }).node
      : null

    const rowNode = row
      ? registry.registerRow(
          { rowKey: row, rowLabel: row },
          { parent: placeNode },
        ).node
      : null

    registry.register(button(label), {
      parent: rowNode ?? placeNode,
    })
  }

  return createAgentBridge(registry)
}

/** A real bridge over one picker named "View", with these choices. */
const createPicker = (choices: readonly AgentChoice[]) => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  registry.register({
    component: "SegmentedControl",
    getChoices: () => choices,
    kind: "singlePicker",
    label: "View",
    ownership: "component",
    read: () => "list",
  })

  return createAgentBridge(registry)
}

describe("expectAgentReadable", () => {
  test("returns the one entry with that label, kind, and actions", () => {
    expect(
      expectAgentReadable(createPage(["Save", "Cancel"]), {
        actions: ["press"],
        kind: "button",
        label: "Save",
      }),
    ).toMatchObject({ kind: "button", label: "Save" })
  })

  test("names what the page has when no entry fits", () => {
    expect(() =>
      expectAgentReadable(createPage(["Cancel"]), {
        kind: "button",
        label: "Save",
      }),
    ).toThrow(
      /No agent entry is named "Save"\. The page has: testc1 button "Cancel"/,
    )
  })

  test("fails when two entries have the label", () => {
    expect(() =>
      expectAgentReadable(createPage(["Save", "Save"]), {
        kind: "button",
        label: "Save",
      }),
    ).toThrow(/2 agent entries are named "Save"/)
  })

  test("fails on another kind or other actions", () => {
    const bridge = createPage(["Save"])

    expect(() =>
      expectAgentReadable(bridge, {
        kind: "link",
        label: "Save",
      }),
    ).toThrow(/is a button, not a link/)

    expect(() =>
      expectAgentReadable(bridge, {
        actions: ["press", "open"],
        kind: "button",
        label: "Save",
      }),
    ).toThrow(/offers \[press\], not \[open, press\]/)
  })
})

describe("expectAgentNamesUnique", () => {
  test("passes when every name reaches its own entry", async () => {
    await expect(
      expectAgentNamesUnique(
        createPage(["Save", "Cancel", "Display name"]),
      ),
    ).resolves.toBeUndefined()
  })

  test("a name that another name contains needs a ref", async () => {
    // "Tip" fits "Custom tip" too; "Custom tip" is fine on its own.
    await expect(
      expectAgentNamesUnique(
        createPage(["Tip", "Custom tip"]),
      ),
    ).rejects.toThrow(
      /testc1 button "Tip" is not the only fit for "Tip"/,
    )
  })

  test("a place that tells them apart is enough", async () => {
    await expect(
      expectAgentNamesUnique(
        createPage([
          { label: "Save", place: "Email" },
          { label: "Save", place: "Billing" },
        ]),
      ),
    ).resolves.toBeUndefined()
  })

  test("so are different rows", async () => {
    await expect(
      expectAgentNamesUnique(
        createPage([
          { label: "Remove", row: "Sam Rivera" },
          { label: "Remove", row: "Ada Park" },
        ]),
      ),
    ).resolves.toBeUndefined()
  })

  test("a row does not tell apart two names that fit in it", async () => {
    // Naming the row leaves both, and "Tip" fits "Custom tip" too.
    await expect(
      expectAgentNamesUnique(
        createPage([
          { label: "Tip", row: "Sam Rivera" },
          { label: "Custom tip", row: "Sam Rivera" },
        ]),
      ),
    ).rejects.toThrow(
      /testc1 button "Tip" in row "Sam Rivera" is not the only fit for "Tip"/,
    )
  })

  test("a row tells apart names that fit in other rows only", async () => {
    await expect(
      expectAgentNamesUnique(
        createPage([
          { label: "Tip", row: "Sam Rivera" },
          { label: "Custom tip", row: "Ada Park" },
        ]),
      ),
    ).resolves.toBeUndefined()
  })

  test("an entry with no name fails", async () => {
    await expect(
      expectAgentNamesUnique(createPage([""])),
    ).rejects.toThrow(/has no name/)
  })

  test("a choice with no name fails, and says it is unnamed", async () => {
    await expect(
      expectAgentNamesUnique(
        createPicker([
          { label: "List", value: "list" },
          { label: "", value: "grid" },
        ]),
      ),
    ).rejects.toThrow(
      /testc1 singlePicker "View" has a choice with no name/,
    )
  })

  test("two choices with one name fail", async () => {
    await expect(
      expectAgentNamesUnique(
        createPicker([
          { label: "Board", value: "board" },
          { label: "board ", value: "kanban" },
        ]),
      ),
    ).rejects.toThrow(/has 2 choices named "board"/)
  })

  test("a hidden choice is not the author's to name", async () => {
    await expect(
      expectAgentNamesUnique(
        createPicker([
          { label: "List", value: "list" },
          { isHidden: true, label: "", value: "private" },
        ]),
      ),
    ).resolves.toBeUndefined()
  })
})
