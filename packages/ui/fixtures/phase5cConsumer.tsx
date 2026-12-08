/**
 * A strict consumer of what phase 5c of the agent bridge adds: the
 * seam's `readAgentMark`, `readAgentControlParts`, and
 * `readAgentNameExcluding`, beside `readAgentName`, whose 2.17.0
 * signature is unchanged; `useBuiltAgentEntryInComposite` and
 * `useBuiltAgentEntryNodeInComposite`, with their `AgentComposite` and
 * `AgentEntryBuilder`, beside `useBuiltAgentEntry` and
 * `useBuiltAgentEntryNode`, whose 2.17.0 builder takes no argument;
 * `renderButtonElement` at `Button`'s source path, and the props that
 * `Listbox.tsx`'s `PickerListbox` and `CatalogPicker`'s panel and option
 * take for the picker's one agent entry. These exist only at this head,
 * so `publishedTypes.test.ts` compiles this file against the head
 * alone. Each type is pinned exactly, so a change to one is a decision,
 * not an accident, once it publishes. `Listbox`'s own type is pinned
 * too: it is unchanged. `pickerAgent.ts`, the pickers' internal link,
 * is refused by the package's `exports`, so its type is named here
 * only through the props that take it.
 */

import type {
  AgentComposite,
  AgentControlParts,
  AgentEntryBuilder,
  AgentEntryDescriptor,
  AgentKind,
  AgentName,
  AgentNode,
} from "@charcuterie/logic/agent/react"
import {
  readAgentControlParts,
  readAgentMark,
  type readAgentName,
  type readAgentNameExcluding,
  useBuiltAgentEntry,
  type useBuiltAgentEntryInComposite,
  type useBuiltAgentEntryNode,
  type useBuiltAgentEntryNodeInComposite,
} from "@charcuterie/logic/agent/react"
import type {
  ButtonProps,
  renderButtonElement,
} from "@charcuterie/ui/src/Button/Button.tsx"
import type { CatalogPickerOptionProps } from "@charcuterie/ui/src/CatalogPicker/CatalogPickerOption.tsx"
import type { CatalogPickerPanelProps } from "@charcuterie/ui/src/CatalogPicker/CatalogPickerPanel.tsx"
import type {
  Listbox,
  ListboxProps,
  PickerListbox,
} from "@charcuterie/ui/src/Listbox/Listbox.tsx"
import type { ReactNode, Ref } from "react"

/** The pickers' internal link, as `PickerListbox` takes it. */
type AgentLink = Parameters<
  typeof PickerListbox
>[0]["agentLink"]

export type Refused =
  // @ts-expect-error: the package's `exports` refuses this path.
  typeof import("@charcuterie/ui/src/pickerAgent.ts")

/** `true` only when `Actual` and `Expected` are exactly one type. */
type IsExact<Actual, Expected> =
  (<Probe>() => Probe extends Actual ? 1 : 2) extends <
    Probe,
  >() => Probe extends Expected ? 1 : 2
    ? true
    : false

export const arePhase5cTypesExact: [
  IsExact<
    typeof readAgentMark,
    (element: Element, selectors: string) => boolean
  >,
  IsExact<
    typeof readAgentControlParts,
    (element: Element) => AgentControlParts
  >,
  IsExact<
    typeof readAgentName,
    (element: Element) => AgentName
  >,
  IsExact<
    typeof readAgentNameExcluding,
    (element: Element, excluding: Element) => AgentName
  >,
  IsExact<
    AgentControlParts,
    {
      getDescription: () => string | undefined
      getError: () => string | undefined
      getHasError: () => boolean
    }
  >,
  IsExact<
    typeof renderButtonElement,
    (props: ButtonProps) => ReactNode
  >,
  IsExact<CatalogPickerPanelProps["agentLink"], AgentLink>,
  IsExact<
    CatalogPickerOptionProps["ref"],
    Ref<HTMLButtonElement> | undefined
  >,
  IsExact<
    typeof PickerListbox,
    (
      props: ListboxProps & {
        acceptedValue?: string | null
        agentLink?: AgentLink
      },
    ) => ReactNode
  >,
  IsExact<
    typeof Listbox,
    (props: ListboxProps) => ReactNode
  >,
  IsExact<
    typeof useBuiltAgentEntry,
    (build: () => AgentEntryDescriptor) => void
  >,
  IsExact<
    typeof useBuiltAgentEntryNode,
    (build: () => AgentEntryDescriptor) => AgentNode | null
  >,
  IsExact<
    typeof useBuiltAgentEntryInComposite,
    (build: AgentEntryBuilder) => void
  >,
  IsExact<
    typeof useBuiltAgentEntryNodeInComposite,
    (build: AgentEntryBuilder) => AgentNode | null
  >,
  IsExact<
    AgentEntryBuilder,
    (
      composite: AgentComposite | null,
    ) => AgentEntryDescriptor
  >,
  IsExact<
    AgentComposite,
    {
      getKind: () => AgentKind | undefined
      outer: AgentComposite | null
    }
  >,
] = [
  true,
  true,
  true,
  true,
  true,
  true,
  true,
  true,
  true,
  true,
  true,
  true,
  true,
  true,
  true,
  true,
]

/** Outside a bridge, nothing is known, so every element counts as marked. */
export const isMarked: boolean = readAgentMark(
  document.body,
  "[data-agent-hidden]",
)

/** For an entry's `getElement`, which runs only inside a provider. */
export const readParts = (trigger: Element): boolean =>
  readAgentControlParts(trigger).getHasError()

/**
 * A 2.17.0 builder that reads `arguments`, which still compiles, and
 * which `useBuiltAgentEntry` still calls with none.
 */
export const useArgumentsBuilder = (label: string) => {
  useBuiltAgentEntry(function build() {
    return {
      component: "Probe",
      kind: "button",
      // biome-ignore lint/complexity/noArguments: a 2.17.0 builder may read them.
      label: `${label} ${arguments.length}`,
      ownership: "dom",
    }
  })
}
