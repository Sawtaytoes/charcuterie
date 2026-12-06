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
    ).rejects.toThrow(
      /has 2 choices with one name: "Board", "board"/,
    )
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

  // CI took 3,822 ms on master, 6,001 ms on #470, and 5,989 ms on #472 (default limit 5,000 ms).
  test("a name that fits past the snapshot's limit is still seen", async () => {
    // 100 fields, then two buttons: the snapshot shows 100 entries.
    const registry = createAgentRegistry({
      generation: "test",
    })

    for (let index = 0; index < 100; index += 1) {
      registry.register({
        component: "Field",
        kind: "text",
        label: `Field ${index}`,
        ownership: "dom",
        read: () => "",
      })
    }

    registry.register(button("Tip"))

    registry.register(button("Custom tip"))

    const bridge = createAgentBridge(registry)

    expect(
      bridge
        .snapshot()
        .some((entry) => entry.ref === "more"),
    ).toBe(true)

    await expect(
      expectAgentNamesUnique(bridge),
    ).rejects.toThrow(/"Tip" is not the only fit for "Tip"/)
  }, 20_000)

  test("a page it cannot read whole fails, and says so", async () => {
    const registry = createAgentRegistry({
      generation: "test",
    })

    for (let index = 0; index < 101; index += 1) {
      registry.register(button(`Action ${index}`))
    }

    await expect(
      expectAgentNamesUnique(createAgentBridge(registry)),
    ).rejects.toThrow(
      /more button entries than one answer shows/,
    )
  })

  test("every choice is read, past the ones a snapshot shows", async () => {
    const choices = Array.from(
      { length: 10 },
      (_, index) => ({
        label: `View ${index}`,
        value: `view-${index}`,
      }),
    )

    await expect(
      expectAgentNamesUnique(
        createPicker([
          ...choices,
          { label: "", value: "eleventh" },
        ]),
      ),
    ).rejects.toThrow(/has a choice with no name/)

    // Past one page of choices too.
    const many = Array.from({ length: 60 }, (_, index) => ({
      label: `Layout ${index}`,
      value: `layout-${index}`,
    }))

    await expect(
      expectAgentNamesUnique(
        createPicker([
          ...many,
          { label: "Layout 3", value: "copy" },
        ]),
      ),
    ).rejects.toThrow(
      /has 2 choices with one name: "Layout 3", "Layout 3"/,
    )
  })

  test("a ref that page text spells in another row is not a fit", async () => {
    const registry = createAgentRegistry({
      generation: "test",
    })

    const own = registry.registerRow({
      rowKey: "sam",
      rowLabel: "Sam Rivera",
    }).node

    const other = registry.registerRow({
      rowKey: "ada",
      rowLabel: "Ada Park",
    }).node

    registry.register(button("Tip"), { parent: own })

    registry.register(button("Total"), { parent: own })

    let spelled = ""

    // A name in another row that spells the ref of "Total".
    registry.register(
      {
        component: "Button",
        getLabel: () => `Custom tip ${spelled}`,
        kind: "button",
        ownership: "dom",
      },
      { parent: other },
    )

    const bridge = createAgentBridge(registry)

    spelled =
      bridge
        .snapshot()
        .find(
          (entry) =>
            "label" in entry && entry.label === "Total",
        )?.ref ?? ""

    expect(spelled).not.toBe("")

    await expect(
      expectAgentNamesUnique(bridge),
    ).resolves.toBeUndefined()
  })

  test("choices are compared as the bridge folds names: ß is ss", async () => {
    await expect(
      expectAgentNamesUnique(
        createPicker([
          { label: "Straße", value: "street" },
          { label: "Strasse", value: "strasse" },
        ]),
      ),
    ).rejects.toThrow(
      /has 2 choices with one name: "Straße", "Strasse"/,
    )
  })

  test("a name inside a longer one is not the same name", async () => {
    await expect(
      expectAgentNamesUnique(
        createPicker([
          { label: "Small", value: "small" },
          { label: "Extra small", value: "extra-small" },
        ]),
      ),
    ).resolves.toBeUndefined()
  })

  /** A picker past one page of choices, whose later pages answer `answer`. */
  const createPagedPicker = (
    answer: (query: {
      from?: number
      within?: string
    }) => unknown,
  ) => {
    const bridge = createPicker(
      Array.from({ length: 60 }, (_, index) => ({
        label: `Layout ${index}`,
        value: `layout-${index}`,
      })),
    )

    return {
      query: async (query: {
        from?: number
        text?: string
        within?: string
      }) =>
        query.within !== undefined && (query.from ?? 0) > 0
          ? answer(query)
          : bridge.query(query),
      snapshot: () => bridge.snapshot(),
    }
  }

  test("a first page that counts other than the snapshot fails the check", async () => {
    const bridge = createPagedPicker(() => [])

    const [picker] = bridge.snapshot()

    const ref = picker?.ref

    expect(ref).toBeDefined()

    const [emptyPage] = (await createPicker([]).query({
      within: "View",
    })) as unknown[]

    await expect(
      expectAgentNamesUnique({
        // Only the first unfiltered page of the picker's choices
        // differs: it counts none, against the snapshot's 60.
        query: async (query) =>
          query.within === ref &&
          (query.from ?? 0) === 0 &&
          query.text === undefined
            ? [
                {
                  ...(emptyPage as object),
                  choiceCount: 0,
                  choices: [],
                  ref,
                },
              ]
            : bridge.query(query),
        snapshot: bridge.snapshot,
      }),
    ).rejects.toThrow(
      /the snapshot counts 60 choices and the first page 0/,
    )
  })

  test("a later page of choices that fails, fails the check", async () => {
    await expect(
      expectAgentNamesUnique(
        createPagedPicker(() => ({ error: "Try again." })),
      ),
    ).rejects.toThrow(
      /could not read testc1 singlePicker "View"'s choices: the bridge answered "Try again."/,
    )
  })

  test("a later page that answers for another entry, or adds nothing, fails the check", async () => {
    const other = createPicker([
      { label: "Other", value: "other" },
    ])

    await expect(
      expectAgentNamesUnique(
        createPagedPicker(() => [
          { ...other.snapshot()[0], ref: "testc9" },
        ]),
      ),
    ).rejects.toThrow(/a page answered for testc9/)

    await expect(
      expectAgentNamesUnique(
        createPagedPicker(async (query) => {
          const [page] = (await createPicker([]).query({
            within: "View",
          })) as unknown[]

          return [
            {
              ...(page as object),
              choiceCount: 60,
              choices: [],
              ref: query.within,
            },
          ]
        }),
      ),
    ).rejects.toThrow(/read 50 of 60 choices/)
  })
})
