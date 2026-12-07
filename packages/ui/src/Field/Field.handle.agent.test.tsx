/**
 * A stock `Field` around a custom child whose ref gets an imperative
 * handle, never its element: the child mounts, with a provider and
 * without, and its ref gets each handle, and its cleanup, unchanged.
 * Its own file, since its child is a component of its own.
 */

import type { ReactNode, Ref } from "react"
import { act, useImperativeHandle } from "react"
import { createRoot } from "react-dom/client"
import { expect, test } from "vitest"

import {
  readEntries,
  renderForAgent,
} from "../agentBridge.testHelpers.tsx"
import { Field } from "./Field.tsx"

/** A custom input whose ref gets `handle`, an imperative handle, never its element. */
const HandleInput = ({
  handle,
  label,
  ref,
}: {
  handle: unknown
  label: string
  ref?: Ref<unknown>
}) => {
  useImperativeHandle(ref, () => handle, [handle])

  return <input aria-label={label} />
}

const OBJECT_HANDLES = [
  { focus: () => undefined },
  { focus: () => undefined },
]

/** Three stock fields, each around a custom input with a handle of its own shape. */
const renderHandleFields = ({
  callbackRef,
  objectRef,
  numberRef,
  round,
}: {
  callbackRef: Ref<unknown>
  numberRef: Ref<unknown>
  objectRef: Ref<unknown>
  round: 0 | 1
}) => (
  <>
    <Field label="Number">
      <HandleInput
        handle={7 + round}
        label="Number"
        ref={numberRef}
      />
    </Field>
    <Field label="Object">
      <HandleInput
        handle={OBJECT_HANDLES[round]}
        label="Object"
        ref={objectRef}
      />
    </Field>
    <Field label="Callback">
      <HandleInput
        handle={`handle ${round}`}
        label="Callback"
        ref={callbackRef}
      />
    </Field>
  </>
)

/** A page with no provider, as `renderForAgent` gives one with. */
const renderPlain = async (element: ReactNode) => {
  const container = document.createElement("div")

  document.body.append(container)

  const root = createRoot(container)

  const render = async (shown: ReactNode) => {
    await act(async () => {
      root.render(shown)
    })
  }

  await render(element)

  return {
    bridge: undefined,
    rerender: render,
    unmount: async () => {
      await act(async () => {
        root.unmount()
      })

      container.remove()
    },
  }
}

test("a custom child whose imperative handle is a number, an object, or a string mounts in a stock field, with a provider and without, and its ref keeps getting the handle, and its cleanup, unchanged", async () => {
  for (const hasProvider of [false, true]) {
    const numberRef = { current: null as unknown }

    const objectRef = { current: null as unknown }

    const calls: unknown[][] = []

    // Kept for the page's life, so React attaches it once a handle.
    const callbackRef = (value: unknown) => {
      calls.push(["set", value])

      return () => {
        calls.push(["cleanup", value])
      }
    }

    const show = (round: 0 | 1) =>
      renderHandleFields({
        callbackRef,
        numberRef,
        objectRef,
        round,
      })

    const page = hasProvider
      ? await renderForAgent(show(0))
      : await renderPlain(show(0))

    expect(numberRef.current).toBe(7)

    expect(objectRef.current).toBe(OBJECT_HANDLES[0])

    expect(calls).toEqual([["set", "handle 0"]])

    if (page.bridge) {
      // Around a custom child, a field registers nothing, as before.
      expect(readEntries(page.bridge())).toEqual([])
    }

    await page.rerender(show(1))

    expect(numberRef.current).toBe(8)

    expect(objectRef.current).toBe(OBJECT_HANDLES[1])

    expect(calls).toEqual([
      ["set", "handle 0"],
      ["cleanup", "handle 0"],
      ["set", "handle 1"],
    ])

    await page.unmount()

    expect(numberRef.current).toBeNull()

    expect(objectRef.current).toBeNull()

    expect(calls.at(-1)).toEqual(["cleanup", "handle 1"])
  }
})
