import {
  selectTabIndex,
  useRovingFocus,
  useVisibility,
} from "@charcuterie/logic"
import { useBuiltAgentEntry } from "@charcuterie/logic/agent/react"
import type { ControlSize } from "@charcuterie/tokens"
import type { Placement } from "@floating-ui/react"
import type { CSSProperties, ReactNode } from "react"
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react"

import {
  readRenderedName,
  toRenderedChoice,
  toRenderedValue,
} from "../agentNames.ts"
import { Button } from "../Button/Button.tsx"
import type { ColorPreset } from "../ColorPicker/ColorPicker.tsx"
import { ColorPickerCustomPanel } from "../ColorPicker/ColorPickerCustomPanel.tsx"
import { parseHexColor } from "../ColorPicker/parseHexColor.ts"
import { Popover } from "../Popover/Popover.tsx"
import type { SwatchSize } from "../Swatch/Swatch.tsx"
import { toClassName } from "../toClassName.ts"
import type { ColorPaletteOptionItem } from "./ColorPaletteOption.tsx"
import { ColorPaletteOption } from "./ColorPaletteOption.tsx"

export type ColorPaletteProps = {
  /**
   * Optional companion controls rendered beside the custom color trigger
   * — for example, a canvas eyedropper toggle in a drawing toolbar.
   */
  actions?: ReactNode
  className?: string
  /**
   * Fixes the swatch grid to an exact number of columns. Omit to let
   * the swatches wrap naturally inside their container.
   */
  columns?: number
  /**
   * Optional additional `#RRGGBB` custom colors rendered after `presets`.
   * Duplicates already present in `presets` are skipped.
   */
  customColors?: readonly string[]
  /** Optional icon placed at the start of the custom color trigger. */
  customIcon?: ReactNode
  /** Where the custom color popover opens relative to its trigger. */
  customPanelPlacement?: Placement
  /** Visible text on the custom color trigger button. */
  customTriggerLabel?: string
  /** Initial color (`#RRGGBB`) for uncontrolled usage when `value` is omitted. */
  defaultValue?: string
  /** App-specific rule applied to custom hex drafts. */
  getColorError?: (hex: string) => null | string
  /** Adds a button that opens the custom color wheel and hex popover. */
  isCustomAllowed?: boolean
  isDisabled?: boolean
  /** Accessible name for the swatch radiogroup. Required. */
  label: string
  /**
   * Called with the chosen preset's `value` or an uppercase `#RRGGBB`
   * hex code from `customColors` or the custom color panel.
   */
  onChange?: (hex: string) => void
  presets: readonly ColorPreset[]
  /** Control size for the custom trigger and custom color panel. */
  size?: ControlSize
  /** Visual size of each circular swatch button. */
  swatchSize?: SwatchSize
  /** Currently active color (`#RRGGBB`, compared case-insensitively). */
  value?: string
}

const EMPTY_CUSTOM_COLORS: readonly string[] = []

const normalizeColor = (color: string): string =>
  parseHexColor(color) ?? color.trim().toUpperCase()

/**
 * An always-visible interactive color swatch grid — the one-click
 * sibling of `ColorPicker` (dropdown `Combobox`) and `Swatch`
 * (display-only graphic).
 *
 * ### When to use it
 *
 * Use `ColorPalette` when switching colors is a primary, frequent
 * action — a drawing toolbar, a highlight palette, or a quick tag
 * bar — where opening a dropdown on every stroke adds friction. Use
 * `ColorPicker` in settings forms where searching a long list of named
 * colors fits better.
 *
 * ### Keyboard and accessibility
 *
 * The swatch grid is a `role="radiogroup"` with roving focus: `Tab`
 * enters the group once, arrow keys (`ArrowLeft`, `ArrowRight`,
 * `ArrowUp`, `ArrowDown`), `Home`, and `End` move focus and select the
 * focused swatch, and `Space` selects it. When `isCustomAllowed` is
 * true, a **Custom** button opens `ColorPickerCustomPanel` inside a
 * `Popover` so custom color validation and wheel picking stay shared.
 */
export const ColorPalette = ({
  actions,
  className,
  columns,
  customColors,
  customIcon,
  customPanelPlacement = "top-start",
  customTriggerLabel = "Custom",
  defaultValue,
  getColorError,
  isCustomAllowed = false,
  isDisabled = false,
  label,
  onChange,
  presets,
  size = "sm",
  swatchSize = "md",
  value,
}: ColorPaletteProps): ReactNode => {
  const [uncontrolledValue, setUncontrolledValue] =
    useState<string | undefined>(defaultValue)
  const [
    uncontrolledCustomColors,
    setUncontrolledCustomColors,
  ] = useState<readonly string[]>(EMPTY_CUSTOM_COLORS)
  const resolvedValue =
    value !== undefined ? value : uncontrolledValue
  const resolvedCustomColors =
    customColors ?? uncontrolledCustomColors
  const groupRef = useRef<HTMLDivElement>(null)
  const customTriggerRef = useRef<HTMLButtonElement>(null)
  const optionElements = useRef(
    new Map<string, HTMLButtonElement>(),
  )

  const {
    hide: hideCustomPanel,
    isVisible: isCustomVisible,
    toggle: toggleCustomPanel,
  } = useVisibility()

  const items = useMemo<
    readonly ColorPaletteOptionItem[]
  >(() => {
    const seen = new Set<string>()
    const result: ColorPaletteOptionItem[] = []

    for (const preset of presets) {
      const key = normalizeColor(preset.value)

      if (seen.has(key)) continue
      seen.add(key)

      result.push({
        color: preset.value,
        name: preset.name,
        value: preset.value,
      })
    }

    for (const rawCustom of resolvedCustomColors) {
      const normalized = parseHexColor(rawCustom)

      if (normalized === null || seen.has(normalized)) {
        continue
      }

      seen.add(normalized)
      result.push({
        color: normalized,
        name: `Custom ${normalized}`,
        value: normalized,
      })
    }

    return result
  }, [presets, resolvedCustomColors])

  const normalizedValue =
    resolvedValue === undefined
      ? null
      : normalizeColor(resolvedValue)

  const selectedItem =
    normalizedValue === null
      ? undefined
      : items.find(
          (item) =>
            normalizeColor(item.value) === normalizedValue,
        )

  const checkedValue = selectedItem?.value ?? null

  const focus = useRovingFocus<string>({
    activeValue: checkedValue ?? items[0]?.value ?? null,
  })

  const { activeValue, setActiveValue } = focus

  useEffect(() => {
    if (checkedValue !== null) {
      setActiveValue(checkedValue)
    }
  }, [checkedValue, setActiveValue])

  useBuiltAgentEntry(() => ({
    component: "ColorPalette",
    getChoices: () =>
      items.map((item) =>
        toRenderedChoice({
          isDisabled,
          name: readRenderedName(
            optionElements.current,
            item.value,
          ),
          value: item.value,
        }),
      ),
    getElement: () => groupRef.current,
    kind: "singlePicker",
    label,
    ownership: "component",
    read: () =>
      toRenderedValue(optionElements.current, checkedValue),
  }))

  const chooseOption = useCallback(
    (nextValue: string) => {
      if (isDisabled) return

      if (value === undefined) {
        setUncontrolledValue(nextValue)
      }
      setActiveValue(nextValue)
      onChange?.(nextValue)
    },
    [isDisabled, onChange, setActiveValue, value],
  )

  const moveFocusTo = useCallback(
    (nextIndex: number) => {
      if (items.length === 0) return

      const wrappedIndex =
        ((nextIndex % items.length) + items.length) %
        items.length
      const nextItem = items[wrappedIndex]

      if (!nextItem) return

      chooseOption(nextItem.value)
      optionElements.current.get(nextItem.value)?.focus()
    },
    [chooseOption, items],
  )

  const moveVertical = useCallback(
    (currentIndex: number, direction: -1 | 1) => {
      if (items.length === 0) return

      if (columns === undefined || columns <= 0) {
        moveFocusTo(currentIndex + direction)
        return
      }

      const col = currentIndex % columns
      let nextIndex = currentIndex + direction * columns

      if (direction === 1 && nextIndex >= items.length) {
        nextIndex = col < items.length ? col : 0
      } else if (direction === -1 && nextIndex < 0) {
        const lastRowStart =
          Math.floor((items.length - 1) / columns) * columns
        nextIndex = lastRowStart + col
        if (nextIndex >= items.length) {
          nextIndex -= columns
        }
      }

      moveFocusTo(nextIndex)
    },
    [columns, items.length, moveFocusTo],
  )

  const gridStyle: CSSProperties | undefined =
    columns !== undefined && columns > 0
      ? {
          gridTemplateColumns: `repeat(${columns}, max-content)`,
        }
      : undefined

  const customSeed =
    (resolvedValue !== undefined
      ? parseHexColor(resolvedValue)
      : null) ??
    (items[0] ? parseHexColor(items[0].value) : null) ??
    ""

  const hasToolsRow =
    isCustomAllowed || actions !== undefined

  return (
    <div
      className={toClassName(
        "inline-flex min-w-0 flex-wrap items-center gap-2.5",
        className,
      )}
    >
      <div
        aria-disabled={isDisabled || undefined}
        aria-label={label}
        className={toClassName(
          columns !== undefined && columns > 0
            ? "grid items-center justify-items-center gap-1.5"
            : "flex flex-wrap items-center gap-1.5",
        )}
        onKeyDown={(keyEvent) => {
          if (isDisabled || items.length === 0) return

          const currentIndex = Math.max(
            0,
            items.findIndex(
              (item) => item.value === activeValue,
            ),
          )

          switch (keyEvent.key) {
            case "ArrowRight": {
              keyEvent.preventDefault()
              moveFocusTo(currentIndex + 1)
              return
            }
            case "ArrowLeft": {
              keyEvent.preventDefault()
              moveFocusTo(currentIndex - 1)
              return
            }
            case "ArrowDown": {
              keyEvent.preventDefault()
              moveVertical(currentIndex, 1)
              return
            }
            case "ArrowUp": {
              keyEvent.preventDefault()
              moveVertical(currentIndex, -1)
              return
            }
            case "Home": {
              keyEvent.preventDefault()
              moveFocusTo(0)
              return
            }
            case "End": {
              keyEvent.preventDefault()
              moveFocusTo(items.length - 1)
              return
            }
            case " ": {
              if (activeValue !== null) {
                keyEvent.preventDefault()
                chooseOption(activeValue)
              }
              return
            }
            default:
              return
          }
        }}
        ref={groupRef}
        role="radiogroup"
        style={gridStyle}
      >
        {items.map((item) => (
          <ColorPaletteOption
            isChecked={checkedValue === item.value}
            isDisabled={isDisabled}
            item={item}
            key={item.value}
            onChoose={chooseOption}
            registerFocus={focus.register}
            swatchSize={swatchSize}
            tabIndex={selectTabIndex(focus, item.value)}
            trackElement={(optionValue, element) => {
              if (element) {
                optionElements.current.set(
                  optionValue,
                  element,
                )
              } else {
                optionElements.current.delete(optionValue)
              }
            }}
          />
        ))}
      </div>

      {hasToolsRow ? (
        <div className="flex flex-wrap items-center gap-1.5">
          {isCustomAllowed ? (
            <Popover
              className="max-w-sm p-0"
              heading={`${label}: custom color`}
              isVisible={isCustomVisible && !isDisabled}
              onDismiss={hideCustomPanel}
              placement={customPanelPlacement}
              trigger={
                <Button
                  appearance="outline"
                  iconStart={customIcon}
                  intent="neutral"
                  isDisabled={isDisabled}
                  onClick={toggleCustomPanel}
                  ref={customTriggerRef}
                  size={size}
                  type="button"
                >
                  {customTriggerLabel}
                </Button>
              }
            >
              <ColorPickerCustomPanel
                getColorError={getColorError}
                initialColor={customSeed}
                isDisabled={isDisabled}
                key={`palette-custom-${customSeed}`}
                label={label}
                onApply={(hex) => {
                  if (value === undefined) {
                    setUncontrolledValue(hex)
                  }
                  if (customColors === undefined) {
                    const normalized = normalizeColor(hex)
                    setUncontrolledCustomColors((prev) =>
                      prev.some(
                        (existing) =>
                          normalizeColor(existing) ===
                          normalized,
                      )
                        ? prev
                        : [...prev, normalized],
                    )
                  }
                  onChange?.(hex)
                  hideCustomPanel()
                  customTriggerRef.current?.focus()
                }}
                onCancel={() => {
                  hideCustomPanel()
                  customTriggerRef.current?.focus()
                }}
                size={size}
              />
            </Popover>
          ) : null}

          {actions}
        </div>
      ) : null}
    </div>
  )
}
