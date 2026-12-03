/**
 * A page commit inside a read, in a real render. A composite's anchor,
 * or a later part's `getElement`, runs `flushSync`, which moves an
 * earlier part under a hidden or secret wrapper and gives it private
 * fields. Before the fix, the read paired that part's marks from
 * before the commit with its fields from after it, and emitted the
 * private fields. These tests failed against 6c87ef0.
 */

import { act, createElement, useRef, useState } from "react"
import { flushSync } from "react-dom"
import { createRoot } from "react-dom/client"
import { expect, test } from "vitest"

import {
  createAgentBridge,
  PAGE_CHANGED_ERROR,
} from "../createAgentBridge.ts"
import { createAgentRegistry } from "../createAgentRegistry.ts"
import type {
  AgentOutputEntry,
  AgentQueryResult,
} from "../types.ts"
import {
  AgentCompositeScope,
  AgentRegistryProvider,
  useAgentEntry,
} from "./index.ts"

;(
  globalThis as unknown as Record<string, boolean>
).IS_REACT_ACT_ENVIRONMENT = true

type Target = "hidden" | "public" | "secret"

/** A part whose fields turn private once it leaves the public wrapper. */
const Part = ({ target }: { target: Target }) => {
  const elementRef = useRef<HTMLSpanElement>(null)

  const isPublic = target === "public"

  useAgentEntry({
    component: "Listbox",
    getChoices: () => [
      isPublic
        ? { label: "Europe", value: "eu" }
        : {
            label: "Private choice",
            value: "private-choice",
          },
    ],
    getDescription: () =>
      isPublic ? "Pick a region" : "Private description",
    getElement: () => elementRef.current,
    getError: () =>
      isPublic ? undefined : "Private error",
    kind: "singlePicker",
    ownership: "dom",
    read: () => (isPublic ? "eu" : "private-choice"),
  })

  return createElement("span", { ref: elementRef }, "List")
}

/** A later part, the trigger's, whose `getElement` may commit. */
const Trigger = ({
  onGetElement,
}: {
  onGetElement: () => void
}) => {
  const elementRef = useRef<HTMLSpanElement>(null)

  useAgentEntry({
    component: "Button",
    getElement: () => {
      onGetElement()

      return elementRef.current
    },
    getIsDisabled: () => false,
    kind: "button",
    ownership: "dom",
  })

  return createElement("span", { ref: elementRef }, "Open")
}

type Fixture = {
  isMovingFromAnchor: boolean
  isMovingFromPart: boolean
  /** Moves on every read, not only the first. */
  isMovingEveryRead?: boolean
  target: Exclude<Target, "public">
}

const readDuringCommit = async ({
  isMovingEveryRead = false,
  isMovingFromAnchor,
  isMovingFromPart,
  target,
}: Fixture) => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  let setTarget: (next: Target) => void = () => {}

  let moves = 0

  const move = () => {
    if (moves > 0 && !isMovingEveryRead) {
      return
    }

    moves += 1

    flushSync(() => {
      setTarget(moves % 2 === 1 ? target : "public")
    })
  }

  const Picker = () => {
    const [current, setCurrent] = useState<Target>("public")

    setTarget = setCurrent

    const triggerRef = useRef<HTMLButtonElement>(null)

    return createElement(
      AgentCompositeScope,
      {
        descriptor: {
          component: "Picker",
          getElement: () => {
            if (isMovingFromAnchor) {
              move()
            }

            return triggerRef.current
          },
          kind: "singlePicker",
          label: "Region",
          ownership: "caller",
        },
      },
      createElement(
        "button",
        { ref: triggerRef, type: "button" },
        "Region",
      ),
      createElement(
        "div",
        current === "hidden"
          ? { "data-agent-hidden": "" }
          : current === "secret"
            ? { "data-agent-secret": "" }
            : {},
        createElement(Part, { target: current }),
      ),
      createElement(Trigger, {
        onGetElement: () => {
          if (isMovingFromPart) {
            move()
          }
        },
      }),
    )
  }

  const container = document.createElement("div")

  document.body.append(container)

  const root = createRoot(container)

  await act(async () => {
    root.render(
      createElement(
        AgentRegistryProvider,
        { registry },
        createElement(Picker),
      ),
    )
  })

  const bridge = createAgentBridge(registry)

  let snapshot: readonly AgentOutputEntry[] = []

  let query: AgentQueryResult = []

  await act(async () => {
    snapshot = bridge.snapshot()
  })

  await act(async () => {
    query = await bridge.query({ kind: "singlePicker" })
  })

  await act(async () => {
    root.unmount()
  })

  container.remove()

  return { query, snapshot }
}

test("a commit inside the anchor that hides a part leaves none of its private fields", async () => {
  const { snapshot } = await readDuringCommit({
    isMovingFromAnchor: true,
    isMovingFromPart: false,
    target: "hidden",
  })

  expect(snapshot).toMatchObject([
    { component: "Picker", label: "Region" },
  ])

  expect(JSON.stringify(snapshot)).not.toMatch(/private/i)
})

test("a commit inside the anchor that makes a part secret redacts the entry", async () => {
  const { snapshot } = await readDuringCommit({
    isMovingFromAnchor: true,
    isMovingFromPart: false,
    target: "secret",
  })

  expect(snapshot).toMatchObject([
    {
      isSecret: true,
      label: "Region",
      value: "[redacted]",
    },
  ])

  expect(JSON.stringify(snapshot)).not.toMatch(/private/i)
})

test("a commit inside a later part's getElement that hides an earlier part leaves none of its private fields", async () => {
  const { snapshot } = await readDuringCommit({
    isMovingFromAnchor: false,
    isMovingFromPart: true,
    target: "hidden",
  })

  expect(snapshot).toMatchObject([
    { component: "Picker", label: "Region" },
  ])

  expect(JSON.stringify(snapshot)).not.toMatch(/private/i)
})

test("a page that commits inside every read fails closed", async () => {
  const { query, snapshot } = await readDuringCommit({
    isMovingEveryRead: true,
    isMovingFromAnchor: true,
    isMovingFromPart: false,
    target: "secret",
  })

  expect(snapshot).toEqual([])

  expect(query).toEqual({ error: PAGE_CHANGED_ERROR })
})
