import type {
  AgentChoice,
  AgentName,
} from "@charcuterie/logic/agent/react"
import { readAgentName } from "@charcuterie/logic/agent/react"

/**
 * The name of an element a component rendered, such as a tab, a radio,
 * or an accordion header: the text it shows, with hidden text removed,
 * and whether hidden text was left out. Called from a descriptor
 * callback, so it runs inside an agent read, which checks every source
 * of the name again at its end.
 *
 * A member with no element throws: the read records a failure and
 * withholds what depends on it, rather than guessing a name.
 */
export const readElementName = (
  element: Element | null | undefined,
): AgentName => {
  if (!element) {
    throw new Error("A member has no element to name it.")
  }

  return readAgentName(element)
}

/**
 * The element with `id` in the tree `near` sits in, its document or
 * its shadow root, found when an agent reads: a component keeps no map
 * of its elements for the bridge, so a page with no provider does no
 * bookkeeping for it.
 */
export const findAgentElement = (
  near: Element | null,
  id: string,
): Element | null =>
  (
    near?.getRootNode() as
      | { getElementById?: (id: string) => Element | null }
      | undefined
  )?.getElementById?.(id) ?? null

/** `readElementName` for a member a component tracks by key. */
export const readRenderedName = (
  elements: ReadonlyMap<string, Element>,
  key: string,
) => readElementName(elements.get(key))

/**
 * A member as a choice, named by what it renders.
 *
 * **A choice whose name is all hidden text is a hidden choice.** Its
 * value is often a key the app built from the same text, such as a tab
 * keyed `private-record` whose label is hidden. As a hidden choice, it
 * is left out of the choices, and when it is the value, the value is
 * withheld. A choice with no text at all stays, unnamed, so the
 * author's checks can report it.
 */
export const toRenderedChoice = ({
  isDisabled,
  name,
  value,
}: {
  isDisabled?: boolean
  name: AgentName
  value: string
}): AgentChoice => ({
  label: name.text,
  value,
  ...(isDisabled ? { isDisabled: true } : {}),
  ...(name.text === "" && name.hasHiddenText
    ? { isHidden: true }
    : {}),
})

/**
 * The value a picker publishes: only one a rendered member still shows,
 * otherwise `null`. A core keeps a pending value for rendering after
 * its member is gone, such as a selected tab removed without a
 * remount. That value may be a hidden choice's key, which no choice
 * list can mark hidden any more, so it is never published.
 */
export const toRenderedValue = (
  elements: ReadonlyMap<string, Element>,
  value: string | null | undefined,
): string | null =>
  value !== null &&
  value !== undefined &&
  elements.has(value)
    ? value
    : null
