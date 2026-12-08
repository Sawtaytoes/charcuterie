import { useVisibility } from "@charcuterie/logic"
import { useBuiltAgentEntryInComposite } from "@charcuterie/logic/agent/react"
import type {
  ControlSize,
  IntentName,
} from "@charcuterie/tokens"
import type { Placement } from "@floating-ui/react"
import type {
  ComponentPropsWithRef,
  ReactNode,
} from "react"

import type { ButtonProps } from "../Button/Button.tsx"
import { renderButtonElement } from "../Button/Button.tsx"
import type { IntentAppearance } from "../intentStyles.ts"
import type { ListboxItem } from "../Listbox/Listbox.tsx"
import { PickerListbox } from "../Listbox/Listbox.tsx"
import type { PickerAgentLink } from "../pickerAgent.ts"
import {
  describePicker,
  readPickerAgentLink,
  toPickerPart,
  withAgentRef,
} from "../pickerAgent.ts"
import { toClassName } from "../toClassName.ts"

export type PickerOption = ListboxItem

/**
 * A constant element rather than a component, for the same reason
 * `Select` inlines its own: a second component in this file trips the
 * house rule, and this never varies.
 */
const CHEVRON_DOWN = (
  <svg
    aria-hidden="true"
    className="size-4"
    fill="none"
    focusable={false}
    stroke="currentColor"
    strokeLinecap="round"
    strokeLinejoin="round"
    strokeWidth={1.75}
    viewBox="0 0 24 24"
    xmlns="http://www.w3.org/2000/svg"
  >
    <path d="m6 9 6 6 6-6" />
  </svg>
)

export type PickerProps = Omit<
  ComponentPropsWithRef<"button">,
  "disabled" | "onChange" | "value"
> & {
  appearance?: IntentAppearance
  className?: string
  intent?: IntentName
  isDisabled?: boolean
  /**
   * What the control is FOR — "Language", "Quantifier", "Rule type".
   * Not the current value; that is read off `options`.
   */
  label: string
  /**
   * Defaults to a chevron. Pass `null` to drop it — a picker rendered
   * inside a denser control row may not want the affordance, and a
   * refactor moving an existing hand-rolled trigger onto `Picker`
   * stays pixel-identical by passing `null` rather than re-baselining
   * every screenshot that contains it.
   */
  iconEnd?: ReactNode
  onChange: (value: string) => void
  options: readonly PickerOption[]
  placement?: Placement
  /** Read by the trigger when `value` matches no option. */
  placeholder?: string
  size?: ControlSize
  value?: string
}

/**
 * The trigger: `Button`'s element, registered as nothing. Its name says
 * the chosen value, which only the Picker itself reports to an agent,
 * under its choice policy, as its one entry. A person sees and hears
 * the same button.
 */
const TriggerButton = (props: ButtonProps): ReactNode =>
  renderButtonElement(props)

/**
 * A `Listbox` with the trigger already attached — the shape every app
 * reaches for when it wants "a select, but ours".
 *
 * ### Four repos wrote this, and the fourth is this package
 *
 * `Listbox` is deliberately trigger-agnostic: it takes a `trigger`
 * element and owns none of the open state, which is what lets it hang
 * off a button, a tile, a table header. The cost is that the *common*
 * case — a button showing the current value — is about thirty lines,
 * and the fleet wrote them four times: queuepilot's `SelectListbox`,
 * board-games' `SelectMenu` (on `useState` rather than
 * `useVisibility`), mux-magic's `ListboxPicker`, and — the tell —
 * **twice inside this package**, in `QueryBuilderCombinator` and in
 * `QueryBuilder`'s own story. Each also hand-rolled the same chevron.
 *
 * `Listbox` stays exactly as it is. This is the assembled default.
 *
 * ### Why it is not called `SinglePicker`
 *
 * The state layer has `useSinglePicker` and `useMultiplePicker`, so a
 * name near "picker" invites the question of whether this is their
 * component. It is not, and no component is: `useSinglePicker` is a
 * state kind that `Listbox`, `Combobox` and `Tabs` all compose. This
 * component owns a `useVisibility` and delegates selection to
 * `Listbox`, which is where the picker state actually lives. The name
 * is the owner's, chosen over `SelectListbox` and `ListboxButton`.
 *
 * ### The accessible name carries the current value
 *
 * `"Language: English"`, not `"Language"`. The trigger's visible text
 * IS the current value, and WCAG 2.5.3 requires the visible text to be
 * contained in the accessible name — so a bare `aria-label={label}`
 * fails it, which is a latent defect in one of the hand-rolled
 * versions this replaces. It also makes each control uniquely findable
 * when a form has several, which is the property `expectAgentDrivable`
 * exists to protect.
 *
 * Query it as `getByRole("button", { name: /^Language: / })`.
 *
 * ### The list shows the accepted value
 *
 * The trigger renders `value`, and so does the list: its selected
 * option, and the option it opens on, are the caller's `value`, never a
 * choice the caller did not accept. A caller that ignores `onChange`
 * keeps the old value on every surface. A `value` that matches no
 * option selects none, and the list opens on its first option.
 *
 * ### What an agent sees
 *
 * Under `AgentRegistryProvider`, a picker is one `singlePicker` entry,
 * owned by its caller and anchored on the trigger: named by `label`,
 * its value the caller's `value`, and its choices the options the open
 * list renders, each named by its own element. While the list is
 * closed, its one choice is the chosen option, named by the text the
 * trigger shows. The trigger's own name, which says the value, never
 * names the entry. Inside a `Field`, the field's description and error
 * are the entry's. Outside a provider, none of this runs: the picker
 * calls the seam's hook once a render in place of its trigger, and
 * `ref` reaches the trigger unchanged.
 *
 * ### `id` survives — it did not always
 *
 * `useAnchoredOverlay` used to overwrite the trigger's `id` with a
 * generated one so the portalled listbox could point `aria-labelledby`
 * across at it. That silently broke `Field`, which renders
 * `<label htmlFor>` against an id it clones onto its child: the label
 * pointed at nothing for every overlay control in a `Field`. The hook
 * now prefers the trigger's own id and mints one only when absent, so
 * both the label and the panel name the same element.
 *
 * `data-testid` remains the sturdier e2e handle — queuepilot and
 * mux-magic both moved to it while `id` was still being replaced — but
 * `id` is no longer a trap. Everything else on the button (`data-*`,
 * `onClick`, `form`, …) passes straight through.
 *
 * ### A stretched trigger reads like a select, not a button
 *
 * `Button` centers its content, which is right for an action and wrong
 * for a value. Inside a `Field` (a `flex-col`, so the child stretches)
 * or under `w-full`, the trigger used to become a bar with the value
 * floating in the middle and the chevron beside it. The value now sits
 * at the inline start, in a span that grows into the spare width and
 * ends in an ellipsis when there is too little, and the chevron sits at
 * the inline end. `justify-between` is passed through `className`, which
 * `toClassName` merges over `Button`'s `justify-center` rather than
 * leaving the two to stylesheet order — and the growing span makes the
 * result correct even if a caller's `className` overrides it. A trigger
 * at its content width has no spare width to distribute, so it renders
 * exactly as it did before.
 */
export const Picker = ({
  appearance = "outline",
  className,
  iconEnd = CHEVRON_DOWN,
  intent = "neutral",
  isDisabled = false,
  label,
  onChange,
  options,
  placement,
  placeholder,
  size,
  ref,
  value,
  ...buttonProps
}: PickerProps): ReactNode => {
  const { getState, hide, isVisible, toggle } =
    useVisibility()

  const currentOption = options.find(
    (option) => option.value === value,
  )

  const currentText =
    currentOption === undefined
      ? placeholder
      : (currentOption.textValue ??
        (typeof currentOption.label === "string"
          ? currentOption.label
          : undefined))

  const triggerText = currentText ?? placeholder ?? ""

  const triggerContent =
    currentOption === undefined
      ? placeholder
      : currentOption.label

  // No content, no span: an empty flex item would still earn a `gap`
  // before the chevron and widen a content-width trigger.
  const hasTriggerContent =
    triggerContent !== undefined &&
    triggerContent !== null &&
    triggerContent !== ""

  const isOpen = isVisible && !isDisabled

  // Made only inside a provider, where the seam calls the builder.
  let agentLink: PickerAgentLink | null = null

  useBuiltAgentEntryInComposite((composite) => {
    agentLink = readPickerAgentLink(getState)

    return toPickerPart(
      describePicker({
        chosen: currentOption && {
          isDisabled: currentOption.isDisabled,
          isTextAbsent: !hasTriggerContent,
          value: currentOption.value,
        },
        component: "Picker",
        isOpen,
        label,
        link: agentLink,
        members: options,
        value,
      }),
      composite,
    )
  })

  const link = agentLink as PickerAgentLink | null

  const triggerRef = link
    ? withAgentRef(ref, link.track.trigger)
    : ref

  return (
    <PickerListbox
      // The chosen option's value, or `null` when `value` matches none,
      // so the list opens on its first option, as it did before.
      acceptedValue={currentOption?.value ?? null}
      agentLink={link}
      // A disabled control must not open, and hiding the panel is a
      // truer way to say that than trusting the trigger's click alone —
      // Escape and outside-press both route through `onDismiss`.
      isVisible={isOpen}
      onDismiss={hide}
      onSelect={onChange}
      options={options}
      placement={placement}
      selectedValue={value}
      trigger={
        <TriggerButton
          {...buttonProps}
          appearance={appearance}
          aria-label={`${label}: ${triggerText}`}
          className={toClassName(
            "justify-between",
            className,
          )}
          iconEnd={iconEnd}
          intent={intent}
          isDisabled={isDisabled}
          onClick={(clickEvent) => {
            buttonProps.onClick?.(clickEvent)

            toggle()
          }}
          ref={triggerRef}
          size={size}
          type="button"
        >
          {hasTriggerContent ? (
            // Not `truncate`. Its `overflow: hidden` clips the
            // anti-aliased edge pixels of glyphs and a rich label's
            // badge, so a content-width trigger stopped rendering
            // pixel-identically to the unwrapped one. `overflow-x-clip`
            // leaves the block axis alone, and `-mx-1 px-1` moves the
            // inline clip edge 4px outward without moving the text.
            <span
              className="-mx-1 min-w-0 grow overflow-x-clip px-1 text-start text-ellipsis whitespace-nowrap"
              ref={link?.track.value}
            >
              {triggerContent}
            </span>
          ) : null}
        </TriggerButton>
      }
    />
  )
}
