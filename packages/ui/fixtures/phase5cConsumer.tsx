/**
 * A strict consumer of what phase 5c of the agent bridge adds: the
 * seam's `readAgentMark`, `readAgentControlParts`, and
 * `readAgentNameExcluding`, beside `readAgentName`, whose 2.17.0
 * signature is unchanged,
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
  AgentControlParts,
  AgentName,
} from "@charcuterie/logic/agent/react"
import {
  readAgentControlParts,
  readAgentMark,
  type readAgentName,
  type readAgentNameExcluding,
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
]

/** Outside a bridge, nothing is known, so every element counts as marked. */
export const isMarked: boolean = readAgentMark(
  document.body,
  "[data-agent-hidden]",
)

/** For an entry's `getElement`, which runs only inside a provider. */
export const readParts = (trigger: Element): boolean =>
  readAgentControlParts(trigger).getHasError()
