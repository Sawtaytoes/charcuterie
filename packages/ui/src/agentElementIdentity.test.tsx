/**
 * `Tabs` and `Accordion` hold each panel and header the bridge reads
 * by its ref, never by its id. An id another element repeats, or a
 * panel taken out of the page, must not stand in for the element: a
 * panel's marks decide what under it is hidden, and a header's name
 * is a section's choice.
 */

import { createAgentBridge } from "@charcuterie/logic/agent"
import {
  AgentCompositeScope,
  AgentRegistryProvider,
  createAgentRegistry,
} from "@charcuterie/logic/agent/react"
import { act } from "react"
import { createPortal } from "react-dom"
import { createRoot } from "react-dom/client"
import { afterEach, expect, test, vi } from "vitest"

import { Accordion } from "./Accordion/Accordion.tsx"
import { readEntries } from "./agentBridge.testHelpers.tsx"
import { RadioGroup } from "./RadioGroup/RadioGroup.tsx"
import { Tabs } from "./Tabs/Tabs.tsx"

;(
  globalThis as unknown as Record<string, boolean>
).IS_REACT_ACT_ENVIRONMENT = true

const cleanups: (() => Promise<void>)[] = []

afterEach(async () => {
  vi.restoreAllMocks()

  for (const cleanup of cleanups.splice(0)) {
    await cleanup()
  }

  document.body.replaceChildren()
})

/** Where a test renders: a document, a closed shadow root, or a frame. */
type Mount = {
  /** The tree the component renders into. */
  root: Document | ShadowRoot
  /** The element React renders into. */
  target: HTMLElement
}

const mountInDocument = (): Mount => {
  const target = document.createElement("div")

  document.body.append(target)

  return { root: document, target }
}

const mountInShadowRoot = (): Mount => {
  const host = document.createElement("div")

  document.body.append(host)

  const shadow = host.attachShadow({ mode: "closed" })

  const target = document.createElement("div")

  shadow.append(target)

  return { root: shadow, target }
}

const mountInFrame = (): Mount => {
  const frame = document.createElement("iframe")

  document.body.append(frame)

  const frameDocument = frame.contentDocument

  if (!frameDocument) {
    throw new Error("The frame has no document.")
  }

  const target = frameDocument.createElement("div")

  frameDocument.body.append(target)

  return { root: frameDocument, target }
}

/**
 * A `Tabs` bar whose panel holds a control portaled to the document's
 * body, so only the panel's marks can hide it.
 */
const renderPortalTabs = async ({
  root,
  target,
}: Mount) => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  const portalTarget = document.createElement("div")

  document.body.append(portalTarget)

  const reactRoot = createRoot(target)

  await act(async () => {
    reactRoot.render(
      <AgentRegistryProvider registry={registry}>
        <Tabs
          label="Bay 3"
          tabs={[
            {
              content: createPortal(
                <RadioGroup
                  items={[{ label: "Fast", value: "fast" }]}
                  label="Rip speed"
                />,
                portalTarget,
              ),
              key: "settings",
              label: "Settings",
            },
          ]}
        />
      </AgentRegistryProvider>,
    )
  })

  cleanups.push(async () => {
    await act(async () => {
      reactRoot.unmount()
    })
  })

  const panel = target.querySelector('[role="tabpanel"]')

  if (!panel) {
    throw new Error("The bar has no panel.")
  }

  // The page hides the panel: what it holds is hidden from agents.
  panel.setAttribute("data-agent-hidden", "")

  const readLabels = () =>
    readEntries(createAgentBridge(registry)).map(
      ({ label }) => label,
    )

  expect(readLabels()).toEqual(["Bay 3"])

  /** An unmarked element that repeats the panel's id, before it. */
  const prependImpostor = () => {
    const impostor = (
      "createElement" in root ? root : document
    ).createElement("div")

    impostor.id = panel.id

    const first =
      root instanceof ShadowRoot ? root : root.body

    first.prepend(impostor)
  }

  return { panel, prependImpostor, readLabels }
}

test("a hidden panel taken out of the page keeps what it holds hidden", async () => {
  const { panel, readLabels } = await renderPortalTabs(
    mountInDocument(),
  )

  panel.remove()

  expect(readLabels()).not.toContain("Rip speed")
})

test("an unmarked element outside the bar that repeats a hidden panel's id does not show what the panel holds", async () => {
  const { prependImpostor, readLabels } =
    await renderPortalTabs(mountInDocument())

  prependImpostor()

  expect(readLabels()).toEqual(["Bay 3"])
})

test("in a closed shadow root, an element that repeats a hidden panel's id does not show what the panel holds", async () => {
  const { prependImpostor, readLabels } =
    await renderPortalTabs(mountInShadowRoot())

  prependImpostor()

  expect(readLabels()).toEqual(["Bay 3"])
})

test("in a frame, an element that repeats a hidden panel's id does not show what the panel holds", async () => {
  const { prependImpostor, readLabels } =
    await renderPortalTabs(mountInFrame())

  prependImpostor()

  expect(readLabels()).toEqual(["Bay 3"])
})

test("a button that repeats a section header's id never names the section", async () => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  const { target } = mountInDocument()

  const reactRoot = createRoot(target)

  await act(async () => {
    reactRoot.render(
      <AgentRegistryProvider registry={registry}>
        <Accordion
          expandedKeys={["disc"]}
          items={[
            { content: null, key: "disc", label: "Disc" },
            { content: null, key: "audio", label: "Audio" },
          ]}
          label="Job steps"
        />
      </AgentRegistryProvider>,
    )
  })

  cleanups.push(async () => {
    await act(async () => {
      reactRoot.unmount()
    })
  })

  const header = target.querySelector("button")

  if (!header) {
    throw new Error("The accordion has no header.")
  }

  const impostor = document.createElement("button")

  impostor.id = header.id

  impostor.textContent = "Impostor"

  document.body.prepend(impostor)

  const accordion = readEntries(
    createAgentBridge(registry),
  ).find(({ label }) => label === "Job steps")

  expect(accordion).toMatchObject({
    choices: [
      { label: "Disc", value: "Disc" },
      { label: "Audio", value: "Audio" },
    ],
    value: "Disc",
  })
})

/**
 * Every map that holds an element of `within`, or a record holding one
 * as its `element`, with the map and key that hold it, from here on:
 * `count` says how many are still held.
 */
const watchElementMaps = (within: Element) => {
  const { get, set } = Map.prototype

  const elementMaps = new Set<Map<unknown, unknown>>()

  const holders: {
    holder: Map<unknown, unknown>
    key: unknown
    value: Map<unknown, unknown>
  }[] = []

  vi.spyOn(Map.prototype, "set").mockImplementation(
    function (
      this: Map<unknown, unknown>,
      key: unknown,
      value: unknown,
    ) {
      // An element, or the record a tracking keeps it in.
      const element =
        value instanceof Element
          ? value
          : (value as { element?: unknown } | null)?.element

      if (
        element instanceof Element &&
        within.contains(element)
      ) {
        elementMaps.add(this)
      }

      if (value instanceof Map) {
        holders.push({ holder: this, key, value })
      }

      return set.call(this, key, value)
    },
  )

  return {
    count: () =>
      new Set(
        holders
          .filter(
            ({ holder, key, value }) =>
              elementMaps.has(value) &&
              get.call(holder, key) === value,
          )
          .map(({ value }) => value),
      ).size,
  }
}

test("instances that are gone leave no element map under a long-lived composite's node", async () => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  const { target } = mountInDocument()

  const anchor = document.createElement("div")

  document.body.append(anchor)

  const reactRoot = createRoot(target)

  cleanups.push(async () => {
    await act(async () => {
      reactRoot.unmount()
    })
  })

  const maps = watchElementMaps(target)

  const bridge = createAgentBridge(registry)

  // One composite stays mounted; a keyed bar and accordion inside it
  // mount and unmount, one pair at a time.
  const render = async (index: number | null) => {
    await act(async () => {
      reactRoot.render(
        <AgentRegistryProvider registry={registry}>
          <AgentCompositeScope
            descriptor={{
              component: "Picker",
              getElement: () => anchor,
              kind: "singlePicker",
              label: "Picker",
              ownership: "caller",
            }}
          >
            {index === null ? null : (
              <>
                <Tabs
                  key={`tabs-${index}`}
                  label="Bay 3"
                  tabs={[
                    {
                      content: null,
                      key: "settings",
                      label: "Settings",
                    },
                  ]}
                />
                <Accordion
                  items={[
                    {
                      content: null,
                      key: "disc",
                      label: "Disc",
                    },
                  ]}
                  key={`accordion-${index}`}
                />
              </>
            )}
          </AgentCompositeScope>
        </AgentRegistryProvider>,
      )
    })

    // A read finds only what is mounted, and makes no map.
    bridge.snapshot()
  }

  for (let index = 0; index < 16; index += 1) {
    await render(index)

    // The mounted pair's maps, and no others.
    expect(maps.count()).toBe(2)
  }

  await render(null)

  expect(maps.count()).toBe(0)
})
