import { mergeRefs } from "@charcuterie/logic"
import type {
  AgentChoice,
  AgentComposite,
  AgentControlParts,
  AgentEntryDescriptor,
} from "@charcuterie/logic/agent/react"
import {
  readAgentControlParts,
  readAgentMark,
  readAgentNameExcluding,
} from "@charcuterie/logic/agent/react"
import type { Ref } from "react"

import {
  readElementName,
  requireAgentPart,
  toRenderedChoice,
} from "./agentNames.ts"

/**
 * A rendered member's name, without `check`, its selected option's
 * check mark, when there is one. A member with no element throws, as
 * `readElementName` does.
 */
const readMemberName = (
  element: Element | null | undefined,
  check: Element | undefined,
) =>
  check
    ? readAgentNameExcluding(
        requireAgentPart(element),
        check,
      )
    : readElementName(element)

/**
 * **Internal** to `Picker` and `CatalogPicker`: not part of the public
 * API. The package ships every source file, and its `exports` refuses
 * this one.
 *
 * The elements of one picker, held by ref, for its one agent entry.
 * Made only inside a provider: outside one, a picker makes no link, so
 * it passes no ref callback and writes nothing.
 *
 * - `track.trigger`, `track.value`, `track.panel`, and `track.check`
 *   hold the trigger, the text on it that shows the chosen choice, the
 *   portaled panel, and the selected option's check mark, which an
 *   option's name leaves out, as Chromium does. Each is made with the link and kept, so React attaches it
 *   once, and each returns no cleanup.
 * - `choices` holds each rendered member's element by its value, while
 *   it is mounted: `Listbox`'s own map of its options, which it keeps
 *   to move focus, and `CatalogPicker`'s rows, through
 *   `trackPickerChoice`. A member that unmounts leaves nothing behind.
 *
 * An element is held by its ref, never found by its id or its role.
 */
export type PickerAgentLink = {
  readonly choices: Map<string, HTMLElement>
  readonly elements: Map<PickerAgentPart, Element>
  readonly track: Readonly<
    Record<
      PickerAgentPart,
      (element: Element | null) => undefined
    >
  >
}

type PickerAgentPart =
  | "check"
  | "panel"
  | "trigger"
  | "value"

/**
 * A callback that holds the element it is given under `key`, until
 * React detaches it. Its own attachment only: a detach after another
 * element took the key leaves that element.
 */
const createTracker = <Key, Value extends Element>(
  map: Map<Key, Value>,
  key: Key,
) => {
  let attached: Value | undefined

  return (element: Value | null): undefined => {
    if (
      attached !== undefined &&
      map.get(key) === attached
    ) {
      map.delete(key)
    }

    attached = element ?? undefined

    if (element) {
      map.set(key, element)
    }

    return undefined
  }
}

/**
 * One link for each picker, by an identity its own state keeps. Made
 * by the first read of a link, inside a provider, so a page with no
 * provider never makes it.
 */
let links: WeakMap<object, PickerAgentLink> | undefined

/**
 * The link for the picker whose identity is `owner`: its visibility
 * core's `getState`, which the core makes once for its whole life. So
 * a picker keeps one link with no hook of its own, and two pickers
 * never share one, even inside one composite, where both register as
 * parts of one entry.
 */
export const readPickerAgentLink = (
  owner: object,
): PickerAgentLink => {
  links ??= new WeakMap()

  const kept = links.get(owner)

  if (kept) {
    return kept
  }

  const elements = new Map<PickerAgentPart, Element>()

  const link: PickerAgentLink = {
    choices: new Map(),
    elements,
    track: {
      check: createTracker(elements, "check"),
      panel: createTracker(elements, "panel"),
      trigger: createTracker(elements, "trigger"),
      value: createTracker(elements, "value"),
    },
  }

  links.set(owner, link)

  return link
}

/**
 * A `CatalogPicker` row's ref: holds the row's element in `choices`
 * under its value while it is mounted. A new callback each render, as
 * `Listbox` gives each option, so no callback outlives its row.
 */
export const trackPickerChoice = (
  link: PickerAgentLink,
  value: string,
) => createTracker(link.choices, value)

/**
 * `ref` and a link's `tracker` on one element, or the tracker alone.
 * Both are kept for an element's life, so the merge is too: React
 * attaches it once while `ref` stays the same.
 */
export const withAgentRef = <Instance extends Element>(
  ref: Ref<Instance> | undefined,
  tracker: (element: Element | null) => undefined,
): ((
  element: Instance | null,
) => (() => void) | undefined) =>
  ref
    ? mergeRefs(
        ref as MergeableRef,
        tracker as MergeableRef,
      )
    : tracker

type MergeableRef = Parameters<typeof mergeRefs>[0]

/** A member a picker may render: its value, and whether it is disabled. */
export type PickerAgentMember = {
  isDisabled?: boolean
  value: string
}

/**
 * The member the trigger shows. `isTextAbsent` says the trigger renders
 * no text for it, on purpose, as `Picker` does for a label that renders
 * nothing: there is no element to read, so its choice, while no
 * rendered option names it, has no text.
 */
export type PickerAgentChosen = PickerAgentMember & {
  isTextAbsent?: boolean
}

/**
 * A picker's one agent entry, a `singlePicker` its caller owns. Built
 * in render, inside a provider only.
 *
 * - **Its anchor is the trigger,** which stays mounted while the panel
 *   opens and closes. The whole entry takes its marks from it, and its
 *   disabled state is the trigger's.
 * - **Its name is `label`,** the author's prop. The trigger's own name,
 *   `"<label>: <chosen>"`, says the chosen value, so it never names the
 *   entry: only the value and the choices say it, under choice policy.
 * - **Its value is the caller's `value`**, the prop from the latest
 *   render, which is what the trigger shows and what the app will save.
 *   A value no member shows, which the trigger does not show either, is
 *   `null`.
 * - **Its choices are rendered members.** While the panel is open, each
 *   member it renders is a choice, named by its own element's name. The
 *   trigger's text repeats the chosen member's label, so while the
 *   panel is closed, or does not render the chosen member, the chosen
 *   choice is named by that text, from the trigger's own content, as a
 *   choice and never as a name: a chosen member whose text is all
 *   hidden is a hidden choice, and the value is withheld. A chosen
 *   member the trigger shows no text for, on purpose, is named with no
 *   text. Every rendered member is read from its own element, without
 *   the selected option's check mark: one whose content gives no text
 *   is named with none, as Chromium names it.
 * - **The panel anchors its own part.** It is portaled, so its DOM marks
 *   are not the trigger's. As a composite's part, a panel under
 *   `data-agent-hidden` gives nothing, its secret mark included, and a
 *   shown one under `data-agent-secret` makes the whole entry secret.
 *   Its choices come in the order the page renders them.
 * - **A `Field` around it lends its parts.** The description and the
 *   error a `Field` tracks for the trigger are the entry's, read as a
 *   `Field`'s own text control reads them: see `readAgentControlParts`.
 *
 * An element a callback needs and cannot find throws, so the read
 * withholds what depends on it.
 */
export const describePicker = ({
  chosen,
  component,
  isOpen,
  label,
  link,
  members,
  value,
}: {
  /** The member the trigger shows, or `undefined` when it shows none. */
  chosen: PickerAgentChosen | undefined
  component: string
  /** The panel is open and not leaving. */
  isOpen: boolean
  label: string
  link: PickerAgentLink
  /** Every member the panel can render. */
  members: readonly PickerAgentMember[]
  value: string | undefined
}): AgentEntryDescriptor => {
  const requireTrigger = () =>
    requireAgentPart(link.elements.get("trigger"))

  /**
   * The open panel, when it is not hidden, or `undefined`. A hidden
   * part gives nothing, as in a composite: it is ignored before its
   * secret mark is asked, so it never makes the entry secret.
   */
  const readShownPanel = () => {
    const panel = isOpen
      ? requireAgentPart(link.elements.get("panel"))
      : undefined

    return panel && !readAgentMark(panel, HIDDEN)
      ? panel
      : undefined
  }

  /**
   * The field's parts, read with the trigger, once a read. The engine
   * calls `getElement` before any other field, so a read that cannot
   * find the trigger fails before it needs them.
   */
  let parts = undefined as unknown as AgentControlParts

  return {
    component,
    getChoices: () => {
      const choices: AgentChoice[] = []

      if (readShownPanel()) {
        const byValue = new Map(
          members.map((member) => [member.value, member]),
        )

        // In the order the panel renders them, which is the page's.
        const rendered = [...link.choices].sort(
          ([, one], [, other]) =>
            one.compareDocumentPosition(other) &
            Node.DOCUMENT_POSITION_FOLLOWING
              ? -1
              : 1,
        )

        for (const [member, element] of rendered) {
          const item = byValue.get(member)

          if (item) {
            choices.push(
              toRenderedChoice({
                isDisabled: item.isDisabled,
                // Without the check mark: `aria-hidden`, so Chromium
                // leaves it out, and no hidden text of the option's.
                name: readMemberName(
                  element,
                  link.elements.get("check"),
                ),
                value: member,
              }),
            )
          }
        }
      }

      if (
        chosen !== undefined &&
        value !== undefined &&
        !choices.some((choice) => choice.value === value)
      ) {
        choices.push(
          toRenderedChoice({
            isDisabled: chosen.isDisabled,
            // No text on the trigger, on purpose: nothing to read, so
            // no text. Any other missing text fails closed.
            name: chosen.isTextAbsent
              ? EMPTY_NAME
              : readElementName(link.elements.get("value")),
            value,
          }),
        )
      }

      return choices
    },
    getDescription: () => parts.getDescription(),
    getElement: () => {
      const trigger = requireTrigger()

      parts = readAgentControlParts(trigger)

      return trigger
    },
    getError: () => parts.getError(),
    getHasError: () => parts.getHasError(),
    getIsDisabled: () => {
      const trigger = requireTrigger()

      return (
        trigger.matches(":disabled") ||
        trigger.getAttribute("aria-disabled") === "true" ||
        readAgentMark(trigger, "[inert]")
      )
    },
    get isSecret() {
      const panel = readShownPanel()

      return (
        panel !== undefined &&
        readAgentMark(panel, "[data-agent-secret]")
      )
    },
    kind: "singlePicker",
    label,
    ownership: "caller",
    read: () =>
      chosen === undefined || value === undefined
        ? null
        : value,
  }
}

/**
 * Whether a picker's fields may reach the entry its composites
 * register: only when `composite`, and every composite it is nested
 * in, has its own kind `singlePicker`, the one kind a picker's value
 * fits. A composite that leaves its kind to its parts does not count.
 *
 * Only the outermost composite registers an entry. A nested one gives
 * its merged fields to the composite around it, so a check of the
 * nearest composite alone would let a picker's value through a
 * `singlePicker` composite into a `link` or `button` one around it.
 * Every kind is read when the engine reads, once a pass.
 */
const getIsPickerComposite = (
  composite: AgentComposite,
) => {
  for (
    let level: AgentComposite | null = composite;
    level !== null;
    level = level.outer
  ) {
    if (level.getKind() !== "singlePicker") {
      return false
    }
  }

  return true
}

/**
 * What a picker gives the composite it is a part of, from the
 * descriptor `describePicker` builds. This is the one place that
 * decides it.
 *
 * Before 5.0.0, a picker registered nothing, so it gave a composite
 * nothing: a `button`, `link`, or `text` composite around one took its
 * value, choices, and the rest from its other parts. To keep those
 * composites as they were, a picker gives its fields only where
 * `getIsPickerComposite` says they reach a `singlePicker` entry.
 * Anywhere else, it gives only its marks: its trigger, so a hidden,
 * read-denied, or unreadable trigger drops it, and a private one makes
 * the composite private, and `isSecret`, for a private open panel. The
 * merge itself is 2.17.0's, so every other part's fields merge as they
 * did.
 *
 * Outside a composite, the descriptor is the picker's own entry, whole.
 */
export const toPickerPart = (
  descriptor: AgentEntryDescriptor,
  composite: AgentComposite | null,
): AgentEntryDescriptor => {
  if (composite === null) {
    return descriptor
  }

  const part = {}

  for (const key of Object.keys(descriptor)) {
    Object.defineProperty(part, key, {
      enumerable: true,
      get: () =>
        MARK_FIELDS.has(key) ||
        getIsPickerComposite(composite)
          ? descriptor[key as keyof AgentEntryDescriptor]
          : undefined,
    })
  }

  return part as AgentEntryDescriptor
}

/** The fields that carry a picker's marks, which any composite takes. */
const MARK_FIELDS: ReadonlySet<string> = new Set([
  "getElement",
  "isSecret",
])

const HIDDEN = "[data-agent-hidden]"

const EMPTY_NAME = { hasHiddenText: false, text: "" }
