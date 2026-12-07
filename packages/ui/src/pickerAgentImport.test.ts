/**
 * The agent-only state `pickerAgent.ts` keeps is made inside a provider
 * only: importing `Picker` and rendering it with no provider makes no
 * `WeakMap` in that module. Each `WeakMap` constructed while the module
 * is imported fresh, and the picker renders, is recorded with the
 * frame that constructed it.
 */

import { createElement } from "react"
import { renderToString } from "react-dom/server"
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

test("importing a Picker fresh and rendering it with no provider makes no WeakMap in pickerAgent.ts, and the first link a provider reads makes its one", async () => {
  vi.resetModules()

  globalThis.WeakMap = RecordingWeakMap

  try {
    const { Picker } = await import("./Picker/Picker.tsx")

    const html = renderToString(
      createElement(Picker, {
        label: "Size",
        onChange: () => undefined,
        options: [{ label: "Large", value: "large" }],
        value: "large",
      }),
    )

    expect(html).toContain("Size: Large")

    expect(readPickerAgentFrames()).toEqual([])

    // A positive control: the same fresh module, read as a provider
    // reads it, makes its map then, and once.
    const { readPickerAgentLink } = await import(
      "./pickerAgent.ts"
    )

    readPickerAgentLink({})

    readPickerAgentLink({})

    expect(readPickerAgentFrames()).toHaveLength(1)
  } finally {
    globalThis.WeakMap = NativeWeakMap
  }
})
