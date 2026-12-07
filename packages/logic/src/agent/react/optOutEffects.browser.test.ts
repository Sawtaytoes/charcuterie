/**
 * The opt-out path, measured through React's public API. Every hook
 * call is recorded by name, and `useEffect` and `useLayoutEffect`
 * also count each run of an effect's callback. React runs a callback
 * again only when its dependencies change, so the runs are the work a
 * re-render costs, and the hook list shows any hook, with its state or
 * allocation, that the seam adds.
 */

import type { ComponentType, ReactNode } from "react"
import * as React from "react"
import { act, createElement } from "react"
import { createRoot } from "react-dom/client"
import {
  afterAll,
  beforeAll,
  beforeEach,
  expect,
  test,
} from "vitest"

import { createAgentRegistry } from "../createAgentRegistry.ts"
import type { AgentRegistry } from "../types.ts"
import {
  AgentCompositeScope,
  AgentRegistryProvider,
  useAgentControl,
  useAgentEntry,
  useAgentEntryNode,
  useBuiltAgentControl,
  useNativeAgentControl,
} from "./index.ts"

const recorded = {
  effectRuns: 0,
  hooks: [] as string[],
}

/**
 * How the hooks are recorded: through the dispatcher React itself
 * calls, with no module mock.
 *
 * Every public hook (`useContext`, `useRef`, ...) forwards to the
 * dispatcher in `H` on React's shared internals, and react-dom sets
 * that field before it renders each component. An accessor on `H`
 * hands React a wrapper of whatever dispatcher it sets, so each hook
 * call from any module is seen by name, whichever specifier the
 * module used to reach React.
 *
 * A `vi.mock("react")` is not the same. It replaces one module id,
 * and on a cold Vite dependency cache the seam's own `react` import
 * sometimes resolved to a different one, so the mock never applied
 * and the run recorded nothing.
 */
const recordedHookNames = [
  "useCallback",
  "useContext",
  "useEffect",
  "useId",
  "useLayoutEffect",
  "useMemo",
  "useReducer",
  "useRef",
  "useState",
  "useSyncExternalStore",
] as const

type Dispatcher = Record<string, unknown>

type Internals = { H: Dispatcher | null }

const internals = (
  React as unknown as Record<string, Internals>
)
  .__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE

const wrappers = new WeakMap<Dispatcher, Dispatcher>()

const wrapped = new WeakSet<Dispatcher>()

const wrapDispatcher = (dispatcher: Dispatcher) => {
  if (wrapped.has(dispatcher)) {
    return dispatcher
  }

  const existing = wrappers.get(dispatcher)

  if (existing) {
    return existing
  }

  const wrapper: Dispatcher = { ...dispatcher }

  for (const name of recordedHookNames) {
    const hook = dispatcher[name] as
      | ((...args: unknown[]) => unknown)
      | undefined

    if (!hook) {
      continue
    }

    const isEffect =
      name === "useEffect" || name === "useLayoutEffect"

    wrapper[name] = (...args: unknown[]) => {
      recorded.hooks.push(name)

      if (!isEffect) {
        return hook(...args)
      }

      // React runs a callback again only when its dependencies change,
      // so counting each run counts the work a re-render costs.
      const [effect, dependencies] = args as [
        () => unknown,
        unknown,
      ]

      return hook(() => {
        recorded.effectRuns += 1

        return effect()
      }, dependencies)
    }
  }

  wrappers.set(dispatcher, wrapper)

  wrapped.add(wrapper)

  return wrapper
}

const originalDescriptor = Object.getOwnPropertyDescriptor(
  internals,
  "H",
)

beforeAll(() => {
  let current = internals.H

  Object.defineProperty(internals, "H", {
    configurable: true,
    enumerable: true,
    get: () => current,
    set: (dispatcher: Dispatcher | null) => {
      current = dispatcher && wrapDispatcher(dispatcher)
    },
  })
})

afterAll(() => {
  if (originalDescriptor) {
    Object.defineProperty(
      internals,
      "H",
      originalDescriptor,
    )
  }
})

;(
  globalThis as unknown as Record<string, boolean>
).IS_REACT_ACT_ENVIRONMENT = true

beforeEach(() => {
  recorded.effectRuns = 0

  recorded.hooks = []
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

const NodeProbe = ({ label }: { label: string }) => {
  useAgentEntryNode({
    component: "Fake",
    kind: "button",
    label,
    ownership: "dom",
  })

  return createElement("span", null, label)
}

/** The refs the control probes returned, in render order. */
const controlRefs: unknown[] = []

const callerRef = { current: null }

const ControlProbe = ({ label }: { label: string }) => {
  const ref = useAgentControl(callerRef, "Fake", "button")

  controlRefs.push(ref)

  return createElement(
    "button",
    { ref, type: "button" },
    label,
  )
}

const BuiltControlProbe = ({
  label,
}: {
  label: string
}) => {
  const ref = useBuiltAgentControl(callerRef, () => {
    throw new Error("A builder ran without a provider.")
  })

  controlRefs.push(ref)

  return createElement("input", {
    "aria-label": label,
    ref,
  })
}

/** A value that throws when anything reads it. */
const untouchable = new Proxy(
  {},
  {
    get: () => {
      throw new Error(
        "The seam read a value without a provider.",
      )
    },
    has: () => {
      throw new Error(
        "The seam read a value without a provider.",
      )
    },
  },
)

const NativeControlProbe = ({
  label,
}: {
  label: string
}) => {
  const ref = useNativeAgentControl(
    callerRef,
    "Fake",
    untouchable,
    untouchable,
  )

  controlRefs.push(ref)

  return createElement("input", {
    "aria-label": label,
    ref,
  })
}

const NullKindProbe = ({ label }: { label: string }) => {
  const ref = useAgentControl(callerRef, "Fake", null)

  controlRefs.push(ref)

  return createElement(
    "button",
    { ref, type: "button" },
    label,
  )
}

const CompositeProbe = ({ label }: { label: string }) =>
  createElement(AgentCompositeScope, {
    descriptor: {
      component: "Picker",
      getElement: () => null,
      kind: "singlePicker",
      label,
      ownership: "caller",
    },
  })

/** The effect runs and hook calls of a re-render that changes only the label. */
const recordRerender = async (
  wrap: (child: ReactNode) => ReactNode,
  Subject: ComponentType<{ label: string }> = Probe,
) => {
  const container = document.createElement("div")

  document.body.append(container)

  const root = createRoot(container)

  await act(async () => {
    root.render(
      wrap(createElement(Subject, { label: "First" })),
    )
  })

  const before = recorded.effectRuns

  recorded.hooks = []

  await act(async () => {
    root.render(
      wrap(createElement(Subject, { label: "Second" })),
    )
  })

  const result = {
    hooks: recorded.hooks,
    runs: recorded.effectRuns - before,
  }

  await act(async () => {
    root.unmount()
  })

  container.remove()

  return result
}

test("the wrapped hooks count the seam's effects", async () => {
  const container = document.createElement("div")

  document.body.append(container)

  const root = createRoot(container)

  await act(async () => {
    root.render(createElement(Probe, { label: "First" }))
  })

  // The first commit runs every effect once, provider or not.
  expect(recorded.effectRuns).toBeGreaterThan(0)

  await act(async () => {
    root.unmount()
  })

  container.remove()
})

test("without a provider, a re-render runs no effect for an entry", async () => {
  expect(
    (await recordRerender((child) => child)).runs,
  ).toBe(0)
})

test("under a provider, the same re-render refreshes the descriptor", async () => {
  const registry: AgentRegistry = createAgentRegistry({
    generation: "test",
  })

  expect(
    (
      await recordRerender((child) =>
        createElement(
          AgentRegistryProvider,
          { registry },
          child,
        ),
      )
    ).runs,
  ).toBeGreaterThan(0)
})

// The whole cost of an entry with no provider: one context read, one
// ref, and two effects that never run again. A new hook fails this.
test("without a provider, an entry calls only the hooks it needs", async () => {
  expect(
    (await recordRerender((child) => child)).hooks,
  ).toEqual([
    "useContext",
    "useRef",
    "useLayoutEffect",
    "useLayoutEffect",
  ])
})

// An entry that owns places keeps its node on the latest-ref, so
// without a provider it calls the same hooks as any entry, and runs no
// effect on a re-render.
test("without a provider, an entry with a node calls only the hooks an entry does", async () => {
  const recordedNode = await recordRerender(
    (child) => child,
    NodeProbe,
  )

  expect(recordedNode.runs).toBe(0)

  expect(recordedNode.hooks).toEqual([
    "useContext",
    "useRef",
    "useLayoutEffect",
    "useLayoutEffect",
  ])
})

test("without a provider, a composite calls only the hooks it needs, and runs no effect", async () => {
  const recordedComposite = await recordRerender(
    (child) => child,
    CompositeProbe,
  )

  expect(recordedComposite.runs).toBe(0)

  expect(recordedComposite.hooks).toEqual([
    "useContext",
    "useRef",
    "useLayoutEffect",
    "useState",
    "useLayoutEffect",
    "useMemo",
  ])
})

test.each([
  { name: "useAgentControl", Subject: ControlProbe },
  {
    name: "useBuiltAgentControl",
    Subject: BuiltControlProbe,
  },
  {
    name: "useNativeAgentControl",
    Subject: NativeControlProbe,
  },
  {
    name: "useAgentControl with no kind",
    Subject: NullKindProbe,
  },
])(
  "without a provider, $name calls only the hooks an entry does, runs no effect, builds nothing, and returns the caller's ref",
  async ({ Subject }) => {
    controlRefs.length = 0

    const recordedControl = await recordRerender(
      (child) => child,
      Subject,
    )

    expect(recordedControl.runs).toBe(0)

    expect(recordedControl.hooks).toEqual([
      "useContext",
      "useRef",
      "useLayoutEffect",
      "useLayoutEffect",
    ])

    expect(controlRefs.length).toBeGreaterThan(0)

    for (const ref of controlRefs) {
      expect(ref).toBe(callerRef)
    }
  },
)
