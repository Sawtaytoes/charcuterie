import type {
  AgentBridge,
  AgentBridgeOptions,
  AgentOutputEntry,
  AgentRegistry,
  AgentSnapshotEntry,
} from "@charcuterie/logic/agent"
import { createAgentBridge } from "@charcuterie/logic/agent"
import {
  AgentRegion,
  AgentRegistryProvider,
  createAgentRegistry,
} from "@charcuterie/logic/agent/react"
import type { ReactNode } from "react"
import { act } from "react"
import { createRoot } from "react-dom/client"
import { within } from "storybook/test"
import { expect } from "vitest"

;(
  globalThis as unknown as Record<string, boolean>
).IS_REACT_ACT_ENVIRONMENT = true

/** How a test page marks the component it holds. */
export type AgentPrivacy = "hidden" | "plain" | "secret"

export type AgentPage = {
  bridge: (options?: AgentBridgeOptions) => AgentBridge
  canvas: ReturnType<typeof within>
  container: HTMLElement
  registry: AgentRegistry
  /** Renders `element` in place of the first, without a remount. */
  rerender: (element: ReactNode) => Promise<void>
  unmount: () => Promise<void>
}

/**
 * Renders `element` under an agent registry, in an `AgentRegion` that
 * marks it hidden or secret when asked. The DOM tests mount stories;
 * these render the component directly, because a story carries no
 * registry and stories carry no test wiring.
 */
export const renderForAgent = async (
  element: ReactNode,
  privacy: AgentPrivacy = "plain",
): Promise<AgentPage> => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  const container = document.createElement("div")

  document.body.append(container)

  const root = createRoot(container)

  const render = async (shown: ReactNode) => {
    await act(async () => {
      root.render(
        <AgentRegistryProvider registry={registry}>
          {privacy === "plain" ? (
            shown
          ) : (
            <AgentRegion
              isHidden={privacy === "hidden"}
              isSecret={privacy === "secret"}
            >
              {shown}
            </AgentRegion>
          )}
        </AgentRegistryProvider>,
      )
    })
  }

  await render(element)

  return {
    bridge: (options) =>
      createAgentBridge(registry, options),
    canvas: within(container),
    container,
    registry,
    rerender: render,
    unmount: async () => {
      await act(async () => {
        root.unmount()
      })

      container.remove()
    },
  }
}

/** The snapshot's entries, without the "more" marker. */
export const readEntries = (bridge: AgentBridge) =>
  bridge
    .snapshot()
    .filter(
      (
        entry: AgentOutputEntry,
      ): entry is AgentSnapshotEntry =>
        entry.ref !== "more",
    )

/** One entry, by its exact label. */
export const findEntry = (
  bridge: AgentBridge,
  label: string,
) => {
  const entry = readEntries(bridge).find(
    (one) => one.label === label,
  )

  if (!entry) {
    throw new Error(`No agent entry is named "${label}"`)
  }

  return entry
}

/**
 * Every output an agent could get for these names: the snapshot, and
 * a `query` for each name, by `within` and by `text`.
 */
export const readEveryOutput = async (
  bridge: AgentBridge,
  names: readonly string[],
) =>
  JSON.stringify([
    bridge.snapshot(),
    ...(await Promise.all(
      names.flatMap((name) => [
        bridge.query({ within: name }),
        bridge.query({ text: name }),
      ]),
    )),
  ])

/**
 * A privacy test's baseline, checked before the mark or the policy
 * that removes it: the entry is there, and `pattern` reaches an
 * output. Without it, a test that expects nothing would pass on a
 * component that registers nothing.
 */
export const expectExposed = async (
  bridge: AgentBridge,
  label: string,
  names: readonly string[],
  pattern: RegExp,
) => {
  findEntry(bridge, label)

  expect(await readEveryOutput(bridge, names)).toMatch(
    pattern,
  )
}

/** `expectExposed` on a fresh, unmarked render of `element`. */
export const expectExposedUnmarked = async (
  element: ReactNode,
  label: string,
  names: readonly string[],
  pattern: RegExp,
) => {
  const page = await renderForAgent(element)

  try {
    await expectExposed(
      page.bridge(),
      label,
      names,
      pattern,
    )
  } finally {
    await page.unmount()
  }
}

/** Everything an agent could get about these names, for a leak check. */
export const HIDDEN_KEY_NAMES = [
  "private",
  "record",
  "private-record",
] as const

/**
 * A choice named only by hidden text, as `toRenderedChoice` treats it:
 * left out of the choices, and, when it is the value, the value is
 * withheld. Checked through `snapshot` and `query`, by name and by
 * text, because its value is a key built from the hidden text.
 */
export const expectHiddenChoiceWithheld = async (
  bridge: AgentBridge,
  {
    isSelected,
    label,
    names,
    shown,
  }: {
    isSelected: boolean
    label: string
    names: readonly string[]
    shown: { label: string; value: string }
  },
) => {
  const entry = findEntry(bridge, label)

  expect(entry.choices).toEqual([shown])

  expect(entry).toMatchObject(
    isSelected
      ? { isValueWithheld: true }
      : { value: shown.value },
  )

  expect("value" in entry).toBe(!isSelected)

  expect(
    await readEveryOutput(bridge, [
      ...names,
      ...HIDDEN_KEY_NAMES,
    ]),
  ).not.toMatch(/private|record/i)
}

/**
 * `items` with every field behind a getter that counts its reads, so a
 * test can check what one agent read reads. A getter read twice in one
 * read could answer twice differently.
 */
export const countFieldReads = <Item extends object>(
  items: readonly Item[],
) => {
  const counts = new Map<string, number>()

  const toCounted = (item: Item, index: number) => {
    const counted = {}

    for (const [field, value] of Object.entries(item)) {
      Object.defineProperty(counted, field, {
        enumerable: true,
        get: () => {
          const name = `${index}.${field}`

          counts.set(name, (counts.get(name) ?? 0) + 1)

          return value
        },
      })
    }

    return counted as Item
  }

  return {
    getCounts: () => Object.fromEntries(counts),
    items: items.map(toCounted),
    reset: () => {
      counts.clear()
    },
  }
}

/**
 * One snapshot reads each of `fields`, on every item that has it,
 * exactly once, and no other field: a component shares what it read
 * across its callbacks within a read.
 */
export const expectFieldsReadOnce = <Item extends object>(
  page: AgentPage,
  counted: ReturnType<typeof countFieldReads<Item>>,
  items: readonly Item[],
  fields: readonly string[],
) => {
  counted.reset()

  page.bridge().snapshot()

  const expected = Object.fromEntries(
    items.flatMap((item, index) =>
      fields
        .filter((field) => Object.hasOwn(item, field))
        .map((field) => [`${index}.${field}`, 1]),
    ),
  )

  expect(counted.getCounts()).toEqual(expected)
}
