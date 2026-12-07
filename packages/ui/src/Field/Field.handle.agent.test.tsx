/**
 * A stock `Field` around a custom child whose ref gets an imperative
 * handle, never its element: the child mounts, with a provider and
 * without, and its ref gets each handle, and its cleanup, unchanged.
 * Its own file, since its child is a component of its own.
 */

import type { ReactNode, Ref } from "react"
import { act, useImperativeHandle, useRef } from "react"
import { createRoot } from "react-dom/client"
import { expect, test } from "vitest"

import {
  readEntries,
  renderForAgent,
} from "../agentBridge.testHelpers.tsx"
import { Field } from "./Field.tsx"

/** Stands for the child's own input, as its handle. */
const OWN_ELEMENT = Symbol("own element")

/** A handle whose own `nodeType` throws when anything reads it. */
const THROWING_NODE_TYPE = {
  get nodeType(): number {
    throw new Error("A handle's own nodeType was read.")
  },
}

/** The handles a child gives in turn, one render each. */
const HANDLE_SCENARIOS = [
  { handles: [null], name: "a null handle" },
  {
    handles: [THROWING_NODE_TYPE],
    name: "a handle whose own nodeType throws",
  },
  {
    handles: [null, OWN_ELEMENT, null],
    name: "a handle that turns from null to the element and back",
  },
]

/** A value as the log names it, never read through its own properties. */
const nameValue = (value: unknown) =>
  value === null
    ? "null"
    : value instanceof HTMLInputElement
      ? "element"
      : value === THROWING_NODE_TYPE
        ? "throwing"
        : "other"

/** What React itself does with a ref, with no hook between. */
const expectLog = (
  kind: "callback" | "object",
  handles: readonly unknown[],
) => {
  const names = handles.map((handle) =>
    handle === OWN_ELEMENT ? "element" : nameValue(handle),
  )

  return kind === "callback"
    ? names.flatMap((name) => [
        ["set", name],
        ["cleanup", name],
      ])
    : names.flatMap((name) => [
        ["current", name],
        ["current", "null"],
      ])
}

/** A ref of `kind` that logs every value it gets, and every cleanup run. */
const createLoggingRef = (
  kind: "callback" | "object",
  log: string[][],
): Ref<unknown> =>
  kind === "callback"
    ? (value: unknown) => {
        log.push(["set", nameValue(value)])

        return () => {
          log.push(["cleanup", nameValue(value)])
        }
      }
    : ({
        get current() {
          return null
        },
        set current(value: unknown) {
          log.push(["current", nameValue(value)])
        },
      } as Ref<unknown>)

/**
 * A custom input whose ref gets `handle`: an imperative handle, or, for
 * `OWN_ELEMENT`, its own input.
 */
const HandleInput = ({
  handle,
  label,
  ref,
}: {
  handle: unknown
  label: string
  ref?: Ref<unknown>
}) => {
  const input = useRef<HTMLInputElement | null>(null)

  useImperativeHandle(
    ref,
    () => (handle === OWN_ELEMENT ? input.current : handle),
    [handle],
  )

  return <input aria-label={label} ref={input} />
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

test("in a stock field, a null handle, a handle whose own nodeType throws, and a handle that turns from null to the element and back reach the child's own ref, an object or a callback, exactly as React gives it, with each cleanup, with a provider and without", async () => {
  for (const { handles } of HANDLE_SCENARIOS) {
    for (const kind of ["callback", "object"] as const) {
      for (const hasProvider of [false, true]) {
        const log: string[][] = []

        // Kept for the page's life, so React attaches it once a handle.
        const childRef = createLoggingRef(kind, log)

        const show = (handle: unknown) => (
          <Field label="Code">
            <HandleInput
              handle={handle}
              label="Code"
              ref={childRef}
            />
          </Field>
        )

        const [first, ...rest] = handles

        const page = hasProvider
          ? await renderForAgent(show(first))
          : await renderPlain(show(first))

        for (const handle of rest) {
          await page.rerender(show(handle))
        }

        if (page.bridge) {
          // Around a custom child, a field registers nothing.
          expect(readEntries(page.bridge())).toEqual([])
        }

        await page.unmount()

        expect(log).toEqual(expectLog(kind, handles))
      }
    }
  }
})
