import { mergeRefs } from "@charcuterie/logic"
import type {
  AgentChoice,
  AgentEntryDescriptor,
} from "@charcuterie/logic/agent/react"
import { readAgentMark } from "@charcuterie/logic/agent/react"
import type { Ref } from "react"

import {
  readElementName,
  requireAgentPart,
  toRenderedChoice,
} from "./agentNames.ts"

/**
 * The elements of one `Picker` or `CatalogPicker`, held by ref, for its
 * one agent entry. Made only inside a provider: outside one, a picker
 * makes no link, so it passes no ref callback and writes nothing.
 *
 * `track(key)` holds one element: the trigger (`"trigger"`), the text
 * on the trigger that shows the chosen choice (`"value"`), and the
 * portaled panel (`"panel"`). `trackChoice(value)` holds a rendered
 * member of the open panel by its value. Each callback is made once a
 * key and kept, so React attaches it once, and each returns no cleanup.
 * An element is held by its ref, never found by its id or its role.
 */
export type PickerAgentLink = {
  choices: Map<string, Element>
  elements: Map<string, Element>
  track: (
    key: "panel" | "trigger" | "value",
  ) => (element: Element | null) => undefined
  trackChoice: (
    value: string,
  ) => (element: Element | null) => undefined
}

/**
 * A callback that holds the element it is given under `key`, until
 * React detaches it. Its own attachment only: a detach after another
 * element took the key leaves that element.
 */
const createTracker = (
  map: Map<string, Element>,
  key: string,
) => {
  let attached: Element | undefined

  return (element: Element | null): undefined => {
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

/** One link for each picker, by an identity its own state keeps. */
const links = new WeakMap<object, PickerAgentLink>()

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
  const kept = links.get(owner)

  if (kept) {
    return kept
  }

  const callbacks = new Map<
    string,
    (element: Element | null) => undefined
  >()

  const link: PickerAgentLink = {
    choices: new Map(),
    elements: new Map(),
    track: (key) => {
      const callback =
        callbacks.get(key) ??
        createTracker(link.elements, key)

      callbacks.set(key, callback)

      return callback
    },
    trackChoice: (value) => {
      const key = `choice:${value}`

      const callback =
        callbacks.get(key) ??
        createTracker(link.choices, value)

      callbacks.set(key, callback)

      return callback
    },
  }

  links.set(owner, link)

  return link
}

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

const getIsInert = (element: Element) =>
  readAgentMark(element, "[inert]")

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
 *   hidden is a hidden choice, and the value is withheld.
 * - **The panel anchors its own part.** It is portaled, so its DOM marks
 *   are not the trigger's. A panel under `data-agent-hidden` gives no
 *   members, and one under `data-agent-secret` makes the whole entry
 *   secret, as a composite's part does.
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
  chosen: PickerAgentMember | undefined
  component: string
  /** The panel is open and not leaving. */
  isOpen: boolean
  label: string
  link: PickerAgentLink
  /** Every member the panel can render, in order. */
  members: readonly PickerAgentMember[]
  value: string | undefined
}): AgentEntryDescriptor => {
  const requireTrigger = () =>
    requireAgentPart(link.elements.get("trigger"))

  /** The open panel, or `undefined` while it is closed. */
  const readPanel = () =>
    isOpen
      ? requireAgentPart(link.elements.get("panel"))
      : undefined

  return {
    component,
    getChoices: () => {
      const panel = readPanel()

      const isPanelShown =
        panel !== undefined &&
        !readAgentMark(panel, "[data-agent-hidden]")

      const choices: AgentChoice[] = []

      for (const {
        isDisabled,
        value: member,
      } of isPanelShown ? members : []) {
        const element = link.choices.get(member)

        if (element) {
          choices.push(
            toRenderedChoice({
              isDisabled,
              name: readElementName(element),
              value: member,
            }),
          )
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
            name: readElementName(
              link.elements.get("value"),
            ),
            value,
          }),
        )
      }

      return choices
    },
    getElement: requireTrigger,
    getIsDisabled: () => {
      const trigger = requireTrigger()

      return (
        trigger.matches(":disabled") ||
        trigger.getAttribute("aria-disabled") === "true" ||
        getIsInert(trigger)
      )
    },
    get isSecret() {
      const panel = readPanel()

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
