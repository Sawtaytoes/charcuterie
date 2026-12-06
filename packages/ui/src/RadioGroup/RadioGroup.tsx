import {
  selectTabIndex,
  useRovingFocus,
  useSinglePicker,
} from "@charcuterie/logic"
import { useBuiltAgentEntry } from "@charcuterie/logic/agent/react"
import type { ControlSize } from "@charcuterie/tokens"
import type { CSSProperties, ReactNode } from "react"
import { useCallback, useEffect, useRef } from "react"

import {
  readRenderedName,
  toRenderedChoice,
  toRenderedValue,
} from "../agentNames.ts"
import {
  TILE_COLUMNS_CLASS,
  TILE_GAP_CLASS,
  TILE_MIN_INLINE_SIZE_PROPERTY,
} from "../tileStyles.ts"
import { toClassName } from "../toClassName.ts"
import { RadioGroupOption } from "./RadioGroupOption.tsx"

/**
 * Which shape the options are drawn in. The control is the same
 * `radiogroup` either way — this is layout, and it is a prop rather
 * than a second component because nothing about the semantics, the
 * keyboard model or the element changes with it.
 *
 *  - `row` — the default. Each option is a line of prose beside its
 *    radio, stacked down the page. The form-length list.
 *  - `tile` — each option is a bordered card carrying a name, an
 *    optional line of help and a selected surface, and the group is
 *    a grid that gains columns with the CONTAINER's width.
 */
export type RadioItemShape = "row" | "tile"

export type RadioItem = {
  /**
   * A line of help under the label. Drawn one step down the type
   * ramp in `content-muted`, inside the option's accessible name —
   * a hint a screen reader never reads is a hint half the audience
   * does not have.
   */
  hint?: ReactNode
  /**
   * Leading content, before the name. A `Badge`, an app's own icon,
   * a count. `tile` only: a row already leads with its radio, and a
   * second leading mark either side of it has nowhere to sit.
   */
  icon?: ReactNode
  /**
   * A disabled option is simply **not registered** with the roving
   * group, so the arrow keys skip it without any command in
   * `RovingFocus` having to know what "disabled" means. It stays
   * registered with the picker: it is still one of the options.
   */
  isDisabled?: boolean
  label: ReactNode
  value: string
}

export type RadioGroupProps = {
  className?: string
  /**
   * Draws each option as a card in a grid instead of a row in a
   * stack. Defaults to `row`.
   */
  itemShape?: RadioItemShape
  items: readonly RadioItem[]
  /**
   * Shows which option is chosen at full contrast but refuses to move
   * the choice — the arrow keys and clicks no longer select, and the
   * group announces `aria-readonly`. Focus can still travel the
   * options so a keyboard user can read them.
   */
  isReadOnly?: boolean
  /** The group's accessible name. Required. */
  label: string
  /**
   * The narrowest a tile track may be, in CSS px. `tile` only.
   *
   * It is the grid's floor and not the tile's width: tracks below it
   * are not created, and the ones that are share the row evenly.
   */
  minTileInlineSize?: number
  onChange?: (selectedValue: string | null) => void
  /** **Initial** only. Charcuterie owns it from then on. */
  selectedValue?: string
  size?: ControlSize
}

const GAP_CLASS: Record<ControlSize, string> = {
  sm: "gap-1",
  md: "gap-1.5",
  lg: "gap-2",
}

/**
 * One choice out of many, each on its own row with a label the size
 * of prose — the stacked sibling of `SegmentedControl`.
 *
 * The two are the *same* composition — `SinglePicker` + `RovingFocus`,
 * a `radiogroup` of `radio`s where selection follows focus — and a
 * different shape. `SegmentedControl` is a compact strip for a
 * handful of short options that share a control row; `RadioGroup` is
 * the form-length list where each option carries a real sentence and
 * an in-line strip would wrap. Picking between them is layout, not
 * behaviour, which is why the keyboard model here is identical and
 * lives in the same two hooks.
 *
 * ### `radiogroup`, not a stack of checkboxes
 *
 * A column of `<input type="checkbox">` is the **independent
 * toggles** pattern: nothing says the options are mutually
 * exclusive, and a screen reader never announces "1 of 4". A single
 * choice from a named set is a radio group, and its arrow keys both
 * move focus and check — APG's one activation mode, the same reason
 * `SegmentedControl` has no `manual` prop.
 *
 * ### `itemShape="tile"` is the choice tile
 *
 * A bordered card carrying a name, a line of help and a selected
 * surface, in a grid that gains columns with its container. It is a
 * prop and not a third component because **only the box changes**:
 * the element, the role, the roving tabindex, selection-follows-focus
 * and `isReadOnly` are the ones already tested here. `SegmentedControl`
 * earns its own file by being a different control — one connected
 * strip, no radio affordance; a tile is this control with a border.
 *
 * ### A tile that ACTS is `ActionTiles`
 *
 * Same box, read from `tileStyles.ts`, and nothing else in common:
 * no `radio` role, no roving tabindex, no selection to follow focus,
 * no read-only. Ask what a press does. It records a value something
 * below reads — this. It goes somewhere or starts something, and
 * nothing stays selected — `ActionTiles`. Inverting every clause of
 * the paragraph above is what earned that one its own file
 * (`docs/decisions/2026-09-01-a-tile-that-acts-is-its-own-component-and-shares-only-the-box.md`).
 *
 * ### What an agent sees
 *
 * Under `AgentRegistryProvider`, the group is one `singlePicker`
 * entry, owned by the component: its value is the checked option's
 * `value`, read from the core, each choice is named by the text its
 * option shows, hint included, and `isReadOnly` offers no verbs.
 * Outside a provider, none of this runs.
 */
export const RadioGroup = ({
  className,
  itemShape = "row",
  items,
  isReadOnly = false,
  label,
  minTileInlineSize = 200,
  onChange,
  selectedValue,
  size = "md",
}: RadioGroupProps): ReactNode => {
  const groupRef = useRef<HTMLDivElement>(null)

  const optionElements = useRef(
    new Map<string, HTMLButtonElement>(),
  )

  const isTile = itemShape === "tile"

  const initialValue =
    selectedValue ??
    items.find((one) => !one.isDisabled)?.value ??
    null

  const selection = useSinglePicker<string>({
    onChange,
    selectedValue: initialValue,
  })

  const focus = useRovingFocus<string>({
    activeValue: initialValue,
  })

  const { select } = selection

  const { activeValue, setActiveValue } = focus

  /**
   * Selected **or** pending. Members register from an effect, so on
   * the first paint `selectedValue` is still null and the intent
   * lives in `pendingValue` — reading only the former renders a
   * group with nothing checked, then corrects itself a frame later.
   */
  const checkedValue =
    selection.selectedValue ?? selection.pendingValue

  // Built only inside a provider: outside one, the group makes no
  // descriptor and no callback.
  useBuiltAgentEntry(() => ({
    component: "RadioGroup",
    // Each item's fields once a read: a getter read twice could
    // answer twice differently.
    getChoices: () =>
      items.map(({ isDisabled, value }) =>
        toRenderedChoice({
          isDisabled,
          name: readRenderedName(
            optionElements.current,
            value,
          ),
          value,
        }),
      ),
    getElement: () => groupRef.current,
    getIsReadOnly: () => isReadOnly,
    kind: "singlePicker",
    label,
    ownership: "component",
    // The pending fallback renders; only a value a rendered option
    // still shows is published.
    read: () => {
      const state = selection.getState()

      return toRenderedValue(
        optionElements.current,
        state.selectedValue ?? state.pendingValue,
      )
    },
  }))

  const chooseOption = useCallback(
    (value: string) => {
      // Focus may still land on the option so it can be read; only the
      // choice is frozen when read-only.
      setActiveValue(value)

      if (!isReadOnly) {
        select(value)
      }
    },
    [isReadOnly, select, setActiveValue],
  )

  useEffect(() => {
    // Selection follows focus — the radio-group rule, and the one
    // line a `manual` mode this component deliberately lacks would
    // remove. Read-only severs exactly this link: focus still travels
    // for reading, but moving it no longer moves the choice.
    if (activeValue !== null && !isReadOnly) {
      select(activeValue)
    }
  }, [activeValue, isReadOnly, select])

  useEffect(() => {
    const group = groupRef.current

    if (
      !group ||
      activeValue === null ||
      !group.contains(document.activeElement)
    ) {
      return
    }

    optionElements.current.get(activeValue)?.focus()
  }, [activeValue])

  return (
    <div
      aria-label={label}
      aria-readonly={isReadOnly || undefined}
      className={toClassName(
        isTile
          ? toClassName("grid", TILE_COLUMNS_CLASS)
          : "flex flex-col",
        isTile ? TILE_GAP_CLASS[size] : GAP_CLASS[size],
        className,
      )}
      onKeyDown={(keyEvent) => {
        const commands: Record<string, () => void> = {
          ArrowDown: focus.next,
          ArrowLeft: focus.previous,
          ArrowRight: focus.next,
          ArrowUp: focus.previous,
          End: focus.last,
          Home: focus.first,
        }

        const command = commands[keyEvent.key]

        if (command) {
          // Arrow keys scroll the page by default, and a control
          // that scrolls the window while it moves focus is the
          // hand-rolled version of this component.
          keyEvent.preventDefault()

          command()

          return
        }

        // Space checks the focused option. Selection already follows
        // focus, so this is almost always a no-op — one idempotent
        // command, not a second code path — and read-only skips it.
        if (
          keyEvent.key === " " &&
          activeValue !== null &&
          !isReadOnly
        ) {
          keyEvent.preventDefault()

          select(activeValue)
        }
      }}
      ref={groupRef}
      style={
        isTile
          ? ({
              [TILE_MIN_INLINE_SIZE_PROPERTY]: `${minTileInlineSize}px`,
            } as CSSProperties)
          : undefined
      }
      role="radiogroup"
    >
      {items.map((item) => (
        <RadioGroupOption
          isChecked={checkedValue === item.value}
          isReadOnly={isReadOnly}
          item={item}
          itemShape={itemShape}
          key={item.value}
          onChoose={chooseOption}
          registerFocus={focus.register}
          registerSelection={selection.register}
          size={size}
          // The roving-tabindex rule read from the core rather than
          // restated here: exactly one option is in the tab order, so
          // Tab enters and leaves the group once.
          tabIndex={selectTabIndex(focus, item.value)}
          trackElement={(value, element) => {
            if (element) {
              optionElements.current.set(value, element)
            } else {
              optionElements.current.delete(value)
            }
          }}
        />
      ))}
    </div>
  )
}
