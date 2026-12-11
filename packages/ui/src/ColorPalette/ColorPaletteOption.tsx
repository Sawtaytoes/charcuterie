import type { ReactNode } from "react"
import { useEffect } from "react"

import {
  DISABLED_CLASS,
  FOCUS_RING_CLASS,
} from "../intentStyles.ts"
import type { SwatchSize } from "../Swatch/Swatch.tsx"
import { Swatch } from "../Swatch/Swatch.tsx"
import { toClassName } from "../toClassName.ts"

export type ColorPaletteOptionItem = {
  color: string
  name: string
  value: string
}

export type ColorPaletteOptionProps = {
  isChecked: boolean
  isDisabled: boolean
  item: ColorPaletteOptionItem
  onChoose: (value: string) => void
  registerFocus: (value: string) => () => void
  swatchSize: SwatchSize
  tabIndex: number
  trackElement: (
    value: string,
    element: HTMLButtonElement | null,
  ) => void
}

/**
 * One interactive color swatch inside `ColorPalette`.
 *
 * Rendered as a real `<button role="radio">` so keyboard arrow keys,
 * Space, Enter, disabled state, and screen-reader announcements follow
 * the APG radiogroup pattern. The inner `Swatch` is hidden from
 * assistive technology because the button carries `aria-label`.
 */
export const ColorPaletteOption = ({
  isChecked,
  isDisabled,
  item,
  onChoose,
  registerFocus,
  swatchSize,
  tabIndex,
  trackElement,
}: ColorPaletteOptionProps): ReactNode => {
  useEffect(() => {
    if (isDisabled) return

    return registerFocus(item.value)
  }, [isDisabled, item.value, registerFocus])

  return (
    // biome-ignore lint/a11y/useSemanticElements: `<input type="radio">` owns checked state and native arrow-key roving, which conflicts with the controlled color value and 2D grid roving focus. APG's radio-group pattern on `<button role="radio">` matches `SegmentedOption`.
    <button
      aria-checked={isChecked}
      aria-label={item.name}
      className={toClassName(
        "inline-flex shrink-0 cursor-pointer items-center justify-center rounded-full border border-border-default bg-surface-raised p-0.5 transition-transform duration-(--duration-fast) ease-standard hover:scale-110 active:scale-95",
        FOCUS_RING_CLASS,
        DISABLED_CLASS,
        isChecked &&
          "border-intent-accent-solid ring-2 ring-intent-accent-solid ring-offset-2 ring-offset-surface-raised",
      )}
      disabled={isDisabled}
      onClick={() => {
        onChoose(item.value)
      }}
      ref={(element) => {
        trackElement(item.value, element)
      }}
      role="radio"
      tabIndex={isDisabled ? -1 : tabIndex}
      title={`${item.name} (${item.color})`}
      type="button"
    >
      <span aria-hidden="true" className="inline-flex">
        <Swatch
          color={item.color}
          label={item.name}
          size={swatchSize}
        />
      </span>
    </button>
  )
}
