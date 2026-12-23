import { useVisibility } from "@charcuterie/logic"
import { useCallback, useRef, useState } from "react"

import {
  type CommandPaletteHotkeysOptions,
  useCommandPaletteHotkeys,
} from "./useCommandPaletteHotkeys.ts"

export type UseCommandPaletteOptions = Pick<
  CommandPaletteHotkeysOptions,
  "isOpenedByTyping"
> & {
  /** Register the global keys (`useCommandPaletteHotkeys`). Default `true`. */
  hasHotkeys?: boolean
}

export type UseCommandPaletteResult = {
  close: () => void
  isVisible: boolean
  /**
   * Open it, optionally with text already in the field. A further
   * call before it closes appends to that opening text, so keys
   * that arrive before the first paint are kept. An empty call
   * does not clear what is already there.
   */
  open: (initialQuery?: string) => void
  /** Spread onto `CommandPalette`. */
  paletteProps: {
    defaultQuery: string
    isVisible: boolean
    onClose: () => void
  }
}

/**
 * The open state for one `CommandPalette`, and its global keys.
 *
 * ```tsx
 * const palette = useCommandPalette()
 *
 * <Button onClick={() => palette.open()}>Search</Button>
 * <CommandPalette {...palette.paletteProps} items={items} />
 * ```
 *
 * The keys are off while it is open, so a second `Ctrl K` does not
 * reset what has been typed. Keys that arrive before the first
 * paint still reach `open`, and those are appended rather than
 * replaced. Keys that arrive after the field has mounted, and
 * before it is focused, are appended by the palette.
 */
export const useCommandPalette = ({
  hasHotkeys = true,
  isOpenedByTyping,
}: UseCommandPaletteOptions = {}): UseCommandPaletteResult => {
  const { hide, isVisible, show } = useVisibility()

  const [initialQuery, setInitialQuery] = useState("")

  const hasOpenedRef = useRef(false)

  const open = useCallback(
    (nextInitialQuery = "") => {
      if (hasOpenedRef.current) {
        if (nextInitialQuery !== "") {
          setInitialQuery(
            (current) => current + nextInitialQuery,
          )
        }
      } else {
        hasOpenedRef.current = true
        setInitialQuery(nextInitialQuery)
      }

      show()
    },
    [show],
  )

  const close = useCallback(() => {
    hasOpenedRef.current = false
    hide()
  }, [hide])

  useCommandPaletteHotkeys({
    isEnabled: hasHotkeys && !isVisible,
    isOpenedByTyping,
    onOpen: open,
  })

  return {
    close,
    isVisible,
    open,
    paletteProps: {
      defaultQuery: initialQuery,
      isVisible,
      onClose: close,
    },
  }
}
