import { createContext } from "react"

import type { PickerAgentLink } from "../pickerAgent.ts"

/**
 * What the assembled `Picker` tells the `Listbox` it renders. A
 * standalone `Listbox` reads `null`, and keeps its own behavior: its
 * `selectedValue` is a seed, and the live selection is its own after
 * that.
 */
export type ListboxPickerState = {
  /**
   * Inside an agent provider only: where the list holds its panel and
   * its options for the picker's one agent entry.
   */
  link: PickerAgentLink | null
  /**
   * The value the picker's caller accepted, from its latest render.
   * The list shows it as the selected option, and opens on it, so a
   * choice the caller ignores is never shown as chosen: not on the
   * trigger, and not in the reopened list.
   */
  value: string | undefined
}

export const ListboxPickerContext =
  createContext<ListboxPickerState | null>(null)
