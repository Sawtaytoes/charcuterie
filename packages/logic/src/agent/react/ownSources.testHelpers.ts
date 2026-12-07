/**
 * Pages for the DOM-owned controls' review tests: a seam `Field`, parts
 * on a button, composites named by their own elements, and a control
 * named by what it points at.
 */

import type { ReactNode } from "react"
import { act, createElement, useRef } from "react"
import { createRoot } from "react-dom/client"

import { createAgentBridge } from "../createAgentBridge.ts"
import { createAgentRegistry } from "../createAgentRegistry.ts"
import type {
  AgentRegistry,
  AgentSnapshotEntry,
} from "../types.ts"
import {
  AgentOwnedPlaceScope,
  AgentRegistryProvider,
  readAgentName,
  trackAgentControlPart,
  useAgentControl,
  useAgentEntry,
  useAgentEntryNode,
} from "./index.ts"

;(
  globalThis as unknown as Record<string, boolean>
).IS_REACT_ACT_ENVIRONMENT = true

export const mount = async (element: ReactNode) => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  const container = document.createElement("div")

  document.body.append(container)

  const root = createRoot(container)

  await act(async () => {
    root.render(
      createElement(
        AgentRegistryProvider,
        { registry },
        element,
      ),
    )
  })

  return {
    container,
    registry,
    unmount: async () => {
      await act(async () => {
        root.unmount()
      })

      container.remove()
    },
  }
}

export const listEntries = (registry: AgentRegistry) =>
  createAgentBridge(registry)
    .snapshot()
    .filter(
      (entry): entry is AgentSnapshotEntry =>
        entry.ref !== "more" && "component" in entry,
    )

export const findEntry = (
  registry: AgentRegistry,
  label: string,
) =>
  listEntries(registry).find(
    (entry) => entry.label === label,
  )

/** Every output a page gives for `names`, as one string. */
export const readOutputs = async (
  registry: AgentRegistry,
  names: readonly string[],
) => {
  const bridge = createAgentBridge(registry)

  return JSON.stringify([
    bridge.snapshot(),
    ...(await Promise.all(
      names.flatMap((name) => [
        bridge.query({ text: name }),
        bridge.query({ within: name }),
      ]),
    )),
  ])
}

/** A text input with an `aria-label`, and tracked text parts. */
export const Field = ({
  description,
  descriptionProps,
  error,
  errorProps,
  id,
  label,
  type = "text",
  value = "typed",
}: {
  description?: ReactNode
  descriptionProps?: Record<string, string>
  error?: ReactNode
  errorProps?: Record<string, string>
  id: string
  label: string
  type?: string
  value?: string
}) => {
  const ref = useAgentControl<HTMLInputElement>(
    undefined,
    "Field",
    "text",
  )

  return createElement(
    "div",
    null,
    createElement("input", {
      "aria-label": label,
      defaultValue: value,
      id,
      ref,
      type,
    }),
    description === undefined
      ? null
      : createElement(
          "p",
          {
            ...descriptionProps,
            id: `${id}-description`,
            ref: trackAgentControlPart(ref, "description"),
          },
          description,
        ),
    error === undefined
      ? null
      : createElement(
          "p",
          {
            ...errorProps,
            id: `${id}-error`,
            ref: trackAgentControlPart(ref, "error"),
          },
          error,
        ),
  )
}

/** A button and its tracked description and error parts. */
export const PartButton = ({
  description,
  descriptionProps,
  error,
  errorProps,
  label,
}: {
  description: ReactNode
  descriptionProps?: Record<string, string>
  error: ReactNode
  errorProps?: Record<string, string>
  label: string
}) => {
  const ref = useAgentControl<HTMLButtonElement>(
    undefined,
    "Button",
    "button",
  )

  return createElement(
    "div",
    null,
    createElement("button", { ref, type: "button" }, label),
    createElement(
      "p",
      {
        ...descriptionProps,
        ref: trackAgentControlPart(ref, "description"),
      },
      description,
    ),
    createElement(
      "p",
      {
        ...errorProps,
        ref: trackAgentControlPart(ref, "error"),
      },
      error,
    ),
  )
}

/** A button whose tracked parts are marked child spans of its own. */
export const InnerPartButton = ({
  label,
}: {
  label: string
}) => {
  const ref = useAgentControl<HTMLButtonElement>(
    undefined,
    "Button",
    "button",
  )

  return createElement(
    "button",
    { ref, type: "button" },
    label,
    createElement(
      "span",
      {
        "data-agent-secret": "",
        ref: trackAgentControlPart(ref, "description"),
      },
      " Child 7171",
    ),
    createElement(
      "span",
      {
        "data-agent-secret": "",
        ref: trackAgentControlPart(ref, "error"),
      },
      " Child 7272",
    ),
  )
}

/** A picker whose choices are named by its own tab elements. */
export const NamedTabs = ({
  label,
  tabs,
}: {
  label: string
  tabs: readonly string[]
}) => {
  const group = useRef<HTMLDivElement>(null)

  useAgentEntry({
    component: "Tabs",
    getChoices: () =>
      [...(group.current?.children ?? [])].map(
        (tab, index) => ({
          label: readAgentName(tab).text,
          value: `tab-${index}`,
        }),
      ),
    getElement: () => group.current,
    kind: "singlePicker",
    label,
    ownership: "component",
    read: () => "tab-0",
  })

  return createElement(
    "div",
    { ref: group, role: "tablist" },
    tabs.map((text) =>
      createElement(
        "button",
        { key: text, role: "tab", type: "button" },
        text,
      ),
    ),
  )
}

/** An owner whose one place is named by its own tab's text. */
export const NamedPlace = ({
  children,
  tab,
}: {
  children?: ReactNode
  tab: string
}) => {
  const tabElement = useRef<HTMLButtonElement>(null)

  const panel = useRef<HTMLDivElement>(null)

  const owner = useAgentEntryNode({
    component: "Tabs",
    getChoices: () => [{ label: "Only", value: "only" }],
    kind: "singlePicker",
    label: "Placed tabs",
    ownership: "component",
    read: () => "only",
  })

  return createElement(
    "div",
    null,
    createElement(
      "button",
      { ref: tabElement, role: "tab", type: "button" },
      tab,
    ),
    createElement(
      AgentOwnedPlaceScope,
      {
        getElement: () => panel.current,
        getLabel: () =>
          tabElement.current
            ? readAgentName(tabElement.current).text
            : "",
        owner,
      },
      createElement("div", { ref: panel }, children),
    ),
  )
}

/** A text input named only by what `labelledBy` points at. */
export const Pointing = ({
  id,
  labelledBy,
}: {
  id: string
  labelledBy: string
}) => {
  const ref = useAgentControl<HTMLInputElement>(
    undefined,
    "Pointing",
    "text",
  )

  return createElement("input", {
    "aria-labelledby": labelledBy,
    defaultValue: "",
    id,
    ref,
  })
}
