import type { ComponentProps } from "react"
import { act, createElement } from "react"
import { createRoot } from "react-dom/client"
import { afterEach, expect, test, vi } from "vitest"

import { Accordion } from "./Accordion/Accordion.tsx"
import { Tabs } from "./Tabs/Tabs.tsx"

;(
  globalThis as unknown as Record<string, boolean>
).IS_REACT_ACT_ENVIRONMENT = true

/** How many times a place wrapper rendered. */
const places = vi.hoisted(() => ({ renders: 0 }))

// The real wrapper, counted: a page with no provider renders none.
vi.mock(
  "@charcuterie/logic/agent/react",
  async (importOriginal) => {
    const original =
      await importOriginal<
        typeof import("@charcuterie/logic/agent/react")
      >()

    return {
      ...original,
      AgentOwnedPlaceScope: (
        props: ComponentProps<
          typeof original.AgentOwnedPlaceScope
        >,
      ) => {
        places.renders += 1

        return createElement(
          original.AgentOwnedPlaceScope,
          props,
        )
      },
    }
  },
)

afterEach(() => {
  vi.restoreAllMocks()
})

/**
 * The elements a render wrote into a map or removed from one, other
 * than tabs: a tab list tracks its tabs to move focus, as it did
 * before the agent bridge.
 */
const watchElementMaps = () => {
  const elements: Element[] = []

  const { delete: remove, get, set } = Map.prototype

  const note = (value: unknown) => {
    if (
      value instanceof Element &&
      value.getAttribute("role") !== "tab"
    ) {
      elements.push(value)
    }
  }

  vi.spyOn(Map.prototype, "set").mockImplementation(
    function (
      this: Map<unknown, unknown>,
      key: unknown,
      value: unknown,
    ) {
      note(value)

      return set.call(this, key, value)
    },
  )

  vi.spyOn(Map.prototype, "delete").mockImplementation(
    function (this: Map<unknown, unknown>, key: unknown) {
      note(get.call(this, key))

      return remove.call(this, key)
    },
  )

  return elements
}

/** Renders with no provider, then renders again, as an app does. */
const renderTwice = async (
  render: (
    count: number,
  ) => ReturnType<typeof createElement>,
) => {
  const container = document.createElement("div")

  document.body.append(container)

  const root = createRoot(container)

  places.renders = 0

  const elements = watchElementMaps()

  await act(async () => {
    root.render(render(1))
  })

  await act(async () => {
    root.render(render(2))
  })

  vi.restoreAllMocks()

  const placeRenders = places.renders

  await act(async () => {
    root.unmount()
  })

  container.remove()

  return { elements, placeRenders }
}

test("without a provider, tabs write no panel into a map and render no place", async () => {
  const { elements, placeRenders } = await renderTwice(
    (count) => (
      <Tabs
        label="Bay 3"
        tabs={[
          {
            content: <p>Settings {count}</p>,
            key: "settings",
            label: "Settings",
          },
          {
            content: <p>Log {count}</p>,
            key: "log",
            label: "Log",
          },
        ]}
      />
    ),
  )

  expect(placeRenders).toBe(0)

  expect(elements).toEqual([])
})

test("without a provider, an accordion writes no header into a map and renders no place", async () => {
  const { elements, placeRenders } = await renderTwice(
    (count) => (
      <Accordion
        expandedKeys={["disc"]}
        items={[
          {
            content: <p>Disc {count}</p>,
            key: "disc",
            label: "Disc",
          },
          {
            content: <p>Audio {count}</p>,
            key: "audio",
            label: "Audio",
          },
        ]}
        label="Job steps"
      />
    ),
  )

  expect(placeRenders).toBe(0)

  expect(elements).toEqual([])
})
