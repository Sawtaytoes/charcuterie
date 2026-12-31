import type { CSSProperties, ReactNode } from "react"
import { useEffect } from "react"

import {
  DISABLED_CLASS,
  FOCUS_RING_CLASS,
} from "../intentStyles.ts"
import { toClassName } from "../toClassName.ts"

export type DisplayMapOptionProps = {
  children: ReactNode
  className: string
  displayId: string
  isChecked: boolean
  isDisabled: boolean
  onChoose: (displayId: string) => void
  registerFocus: (displayId: string) => () => void
  style: CSSProperties
  tabIndex: number
  title: string
  trackElement: (
    displayId: string,
    element: HTMLButtonElement | null,
  ) => void
}

/** One monitor a person can choose. Its own file because it registers from an effect. */
export const DisplayMapOption = ({
  children,
  className,
  displayId,
  isChecked,
  isDisabled,
  onChoose,
  registerFocus,
  style,
  tabIndex,
  title,
  trackElement,
}: DisplayMapOptionProps): ReactNode => {
  useEffect(() => {
    if (isDisabled) {
      return
    }

    return registerFocus(displayId)
  }, [displayId, isDisabled, registerFocus])

  return (
    // biome-ignore lint/a11y/useSemanticElements: `<input type="radio">` owns checked state and native arrow-key roving, which conflicts with the caller-owned choice here. APG's radio-group pattern on `<button role="radio">` matches `ColorPaletteOption`.
    <button
      aria-checked={isChecked}
      className={toClassName(
        className,
        "cursor-pointer transition-colors duration-(--duration-fast) ease-standard",
        FOCUS_RING_CLASS,
        DISABLED_CLASS,
        // The chosen monitor changes its edge's width as well as its
        // color, so it reads without color.
        isChecked
          ? "z-1 border-2 border-intent-accent-solid bg-surface-overlay"
          : "border-border-default hover:border-border-strong",
      )}
      disabled={isDisabled}
      onClick={() => {
        onChoose(displayId)
      }}
      ref={(element) => {
        trackElement(displayId, element)
      }}
      role="radio"
      style={style}
      tabIndex={isDisabled ? -1 : tabIndex}
      title={title}
      type="button"
    >
      {children}
    </button>
  )
}
