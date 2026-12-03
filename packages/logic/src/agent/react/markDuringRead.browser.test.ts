/**
 * A DOM privacy mark added during a read, with no registry change. A
 * composite part's `getError` calls `checkValidity()`, and the native
 * `invalid` handler marks the part's wrapper secret or hidden and sets
 * the message. The read had sampled the marks before, so it emitted
 * the message and the value. These tests failed against a2f5b3a.
 */

import { act, createElement, useRef } from "react"
import { createRoot } from "react-dom/client"
import { expect, test } from "vitest"

import { createAgentBridge } from "../createAgentBridge.ts"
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

type Mark = "data-agent-hidden" | "data-agent-secret"

const readWithValidityMark = async (mark: Mark) => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  const PinField = () => {
    const inputRef = useRef<HTMLInputElement>(null)

    const messageRef = useRef<string | undefined>(undefined)

    useAgentEntry({
      component: "Field",
      getElement: () => inputRef.current,
      getError: () => {
        // Ordinary validation code; the page's handler does the rest.
        inputRef.current?.checkValidity()

        return messageRef.current
      },
      kind: "text",
      ownership: "dom",
      read: () => inputRef.current?.value ?? "",
    })

    return createElement(
      "div",
      { className: "wrapper" },
      createElement("input", {
        defaultValue: "123",
        onInvalid: (event: {
          currentTarget: HTMLElement
        }) => {
          event.currentTarget
            .closest(".wrapper")
            ?.setAttribute(mark, "")

          messageRef.current = "Rejected PIN: 123"
        },
        pattern: "[0-9]{4}",
        ref: inputRef,
      }),
    )
  }

  const Pin = () => {
    const triggerRef = useRef<HTMLButtonElement>(null)

    return createElement(
      AgentCompositeScope,
      {
        descriptor: {
          component: "PinPicker",
          getElement: () => triggerRef.current,
          kind: "text",
          label: "PIN",
          ownership: "caller",
        },
      },
      createElement(
        "button",
        { ref: triggerRef, type: "button" },
        "PIN",
      ),
      createElement(PinField),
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
        createElement(Pin),
      ),
    )
  })

  const read = async (
    readOnce: (
      bridge: ReturnType<typeof createAgentBridge>,
    ) =>
      | Promise<AgentQueryResult>
      | readonly AgentOutputEntry[],
  ) => {
    // A fresh page each time: the mark stays once the handler adds it.
    for (const wrapper of container.querySelectorAll(
      ".wrapper",
    )) {
      wrapper.removeAttribute(mark)
    }

    return readOnce(createAgentBridge(registry))
  }

  const snapshot = await read((bridge) => bridge.snapshot())

  const query = await read((bridge) =>
    bridge.query({ kind: "text" }),
  )

  await act(async () => {
    root.unmount()
  })

  container.remove()

  return { query, snapshot }
}

test("a part marked secret during the read is read again, and redacted", async () => {
  const { query, snapshot } = await readWithValidityMark(
    "data-agent-secret",
  )

  for (const output of [snapshot, query]) {
    expect(output).toMatchObject([
      { isSecret: true, label: "PIN", value: "[redacted]" },
    ])

    expect(JSON.stringify(output)).not.toMatch(
      /Rejected|123/,
    )
  }
})

test("a part hidden during the read is read again, and gives nothing", async () => {
  const { query, snapshot } = await readWithValidityMark(
    "data-agent-hidden",
  )

  for (const output of [snapshot, query]) {
    expect(output).toMatchObject([{ label: "PIN" }])

    expect(JSON.stringify(output)).not.toMatch(
      /Rejected|123/,
    )
  }
})
