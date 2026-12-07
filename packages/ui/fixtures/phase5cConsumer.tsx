/**
 * A strict consumer of what phase 5c of the agent bridge adds: the
 * seam's `readAgentMark`, `renderButtonElement` at `Button`'s source
 * path, the optional props `CatalogPicker`'s panel and option take for
 * the picker's one agent entry, and the context the assembled `Picker`
 * gives its `Listbox`. These exist only at this head, so
 * `publishedTypes.test.ts` compiles this file against the head alone.
 * Each type is pinned exactly, so a change to one is a decision, not
 * an accident, once it publishes.
 */

import { readAgentMark } from "@charcuterie/logic/agent/react"
import type {
  ButtonProps,
  renderButtonElement,
} from "@charcuterie/ui/src/Button/Button.tsx"
import type { CatalogPickerOptionProps } from "@charcuterie/ui/src/CatalogPicker/CatalogPickerOption.tsx"
import type { CatalogPickerPanelProps } from "@charcuterie/ui/src/CatalogPicker/CatalogPickerPanel.tsx"
import type {
  ListboxPickerContext,
  ListboxPickerState,
} from "@charcuterie/ui/src/Listbox/ListboxPickerContext.ts"
import type { PickerAgentLink } from "@charcuterie/ui/src/pickerAgent.ts"
import type { Context, ReactNode, Ref } from "react"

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
    typeof renderButtonElement,
    (props: ButtonProps) => ReactNode
  >,
  IsExact<
    CatalogPickerPanelProps["trackChoice"],
    | ((
        value: string,
      ) => (element: Element | null) => undefined)
    | undefined
  >,
  IsExact<
    CatalogPickerOptionProps["ref"],
    Ref<HTMLButtonElement> | undefined
  >,
  IsExact<
    ListboxPickerState,
    {
      link: PickerAgentLink | null
      value: string | undefined
    }
  >,
  IsExact<
    typeof ListboxPickerContext,
    Context<ListboxPickerState | null>
  >,
] = [true, true, true, true, true, true]

/** Outside a bridge, nothing is known, so every element counts as marked. */
export const isMarked: boolean = readAgentMark(
  document.body,
  "[data-agent-hidden]",
)
