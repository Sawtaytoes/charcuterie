/**
 * The opt-out path, measured through React's public API: `useEffect`
 * and `useLayoutEffect` are wrapped so that each run of an effect's
 * callback is counted. React runs a callback again only when its
 * dependencies change, so the count is the work a re-render costs.
 */

import type { ReactNode } from "react"
import { act, createElement } from "react"
import { createRoot } from "react-dom/client"
import { beforeEach, expect, test, vi } from "vitest"

import { createAgentRegistry } from "../createAgentRegistry.ts"
import type { AgentRegistry } from "../types.ts"
import {
  AgentRegistryProvider,
  useAgentEntry,
} from "./index.ts"

const effectRuns = vi.hoisted(() => ({ count: 0 }))

vi.mock("react", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("react")>()

  const count =
    (
      useAnyEffect: typeof actual.useEffect,
    ): typeof actual.useEffect =>
    (effect, dependencies) =>
      useAnyEffect(() => {
        effectRuns.count += 1

        return effect()
      }, dependencies)

  return {
    ...actual,
    useEffect: count(actual.useEffect),
    useLayoutEffect: count(actual.useLayoutEffect),
  }
})

;(
  globalThis as unknown as Record<string, boolean>
).IS_REACT_ACT_ENVIRONMENT = true

beforeEach(() => {
  effectRuns.count = 0
})

const Probe = ({ label }: { label: string }) => {
  useAgentEntry({
    component: "Fake",
    kind: "button",
    label,
    ownership: "dom",
  })

  return createElement("span", null, label)
}

/** Effect runs during a re-render that changes only the label. */
const countRerenderRuns = async (
  wrap: (child: ReactNode) => ReactNode,
) => {
  const container = document.createElement("div")

  document.body.append(container)

  const root = createRoot(container)

  await act(async () => {
    root.render(
      wrap(createElement(Probe, { label: "First" })),
    )
  })

  const before = effectRuns.count

  await act(async () => {
    root.render(
      wrap(createElement(Probe, { label: "Second" })),
    )
  })

  const runs = effectRuns.count - before

  await act(async () => {
    root.unmount()
  })

  container.remove()

  return runs
}

test("the wrapped hooks count the seam's effects", async () => {
  const container = document.createElement("div")

  document.body.append(container)

  const root = createRoot(container)

  await act(async () => {
    root.render(createElement(Probe, { label: "First" }))
  })

  // The first commit runs every effect once, provider or not.
  expect(effectRuns.count).toBeGreaterThan(0)

  await act(async () => {
    root.unmount()
  })

  container.remove()
})

test("without a provider, a re-render runs no effect for an entry", async () => {
  expect(await countRerenderRuns((child) => child)).toBe(0)
})

test("under a provider, the same re-render refreshes the descriptor", async () => {
  const registry: AgentRegistry = createAgentRegistry({
    generation: "test",
  })

  expect(
    await countRerenderRuns((child) =>
      createElement(
        AgentRegistryProvider,
        { registry },
        child,
      ),
    ),
  ).toBeGreaterThan(0)
})
