/**
 * The agent-only state `pickerAgent.ts` keeps is made inside a provider
 * only: importing the module makes no `WeakMap` in it. With no
 * provider, importing it is all a picker does with it: the seam never
 * calls the builder that reads a link, which `agentOptOut.test.tsx`
 * checks for both pickers, by render. So this file imports only the
 * module, fresh, and records the frame that constructs each `WeakMap`.
 * Its imports are stubs: what they allocate is not this module's, and
 * loading their whole graph fresh is slow.
 */

import { expect, test, vi } from "vitest"

const NativeWeakMap = globalThis.WeakMap

/** The frame that constructed each `WeakMap`, while recording. */
const constructors: string[] = []

/** A `WeakMap` that records who constructs it. `instanceof` still holds. */
const RecordingWeakMap = new Proxy(NativeWeakMap, {
  construct: (target, args, newTarget) => {
    const frames = (new Error().stack ?? "")
      .split("\n")
      .slice(1)

    constructors.push(
      frames.find(
        (frame) => !frame.includes("pickerAgentImport"),
      ) ?? "",
    )

    return Reflect.construct(
      target,
      args,
      newTarget,
    ) as object
  },
})

const readPickerAgentFrames = () =>
  constructors.filter((frame) =>
    frame.includes("pickerAgent.ts"),
  )

/** A stub for every import of `pickerAgent.ts`: nothing here calls them. */
const unused = () => {
  throw new Error("A stub was called.")
}

test("importing pickerAgent.ts fresh makes no WeakMap in it, and the first link a provider reads makes its one", async () => {
  vi.resetModules()

  vi.doMock("@charcuterie/logic", () => ({
    mergeRefs: unused,
  }))

  vi.doMock("@charcuterie/logic/agent/react", () => ({
    readAgentControlParts: unused,
    readAgentMark: unused,
  }))

  vi.doMock("./agentNames.ts", () => ({
    readElementName: unused,
    requireAgentPart: unused,
    toRenderedChoice: unused,
  }))

  globalThis.WeakMap = RecordingWeakMap

  try {
    const { readPickerAgentLink } = await import(
      "./pickerAgent.ts"
    )

    expect(readPickerAgentFrames()).toEqual([])

    // As a picker's builder reads it inside a provider: the first link
    // makes the map, and every later one reuses it.
    readPickerAgentLink({})

    readPickerAgentLink({})

    expect(readPickerAgentFrames()).toHaveLength(1)
  } finally {
    globalThis.WeakMap = NativeWeakMap

    vi.doUnmock("@charcuterie/logic")

    vi.doUnmock("@charcuterie/logic/agent/react")

    vi.doUnmock("./agentNames.ts")

    vi.resetModules()
  }
})
