import type {
  AgentChoice,
  AgentName,
  AgentNode,
} from "@charcuterie/logic/agent/react"
import { readAgentName } from "@charcuterie/logic/agent/react"

/**
 * `value`, or a throw when it is missing: a descriptor callback that
 * needs a part, such as an element or a capture, and cannot find it.
 * The read records a failure and withholds what depends on it, rather
 * than guessing. One function and one message for every such part, so
 * a page that never reads pays for one.
 */
export const requireAgentPart = <Value>(
  value: Value | null | undefined,
): Value => {
  if (value === null || value === undefined) {
    throw new Error("An agent read is missing a part.")
  }

  return value
}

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
): AgentName => readAgentName(requireAgentPart(element))

/*
 * `trackAgentElement` and `requireAgentElement` below are kept at this
 * path, where `@charcuterie/ui` 4.32.0 exported them, and work as they
 * did there: on their own, with no provider. The stock components use
 * the seam's tracking from `@charcuterie/logic/agent/react` instead,
 * which a provider brings, so a bundle that never imports these two
 * keeps none of this code.
 */

/** Each component instance's elements, by its entry's node, then its id. */
const agentElements = new WeakMap<
  AgentNode,
  Map<string, Map<string, Element>>
>()

/**
 * A ref callback that tracks an element under `key` while it is
 * mounted. Passed only inside a provider: outside one, a component
 * passes no ref callback.
 *
 * The elements are kept by the entry's node, which exists only inside
 * a provider, so a page with no provider keeps no map; then by the
 * instance's own id, since a composite's parts share one node. An
 * element is held by its ref, never found by its id: an id another
 * element repeats, or a panel taken out of the page, must not stand in
 * for it. Removing an instance's last element removes its map, and
 * removing a node's last map removes the node's, so a long-lived node,
 * such as a composite's, keeps nothing for instances that are gone.
 */
export const trackAgentElement =
  (node: AgentNode, instanceId: string, key: string) =>
  (element: Element | null) => {
    if (!element) {
      return undefined
    }

    const byInstance =
      agentElements.get(node) ??
      new Map<string, Map<string, Element>>()

    agentElements.set(node, byInstance)

    const elements =
      byInstance.get(instanceId) ??
      new Map<string, Element>()

    byInstance.set(instanceId, elements)

    elements.set(key, element)

    return () => {
      // Only this element: another may have taken the key since.
      if (elements.get(key) !== element) {
        return
      }

      elements.delete(key)

      if (
        elements.size === 0 &&
        byInstance.get(instanceId) === elements
      ) {
        byInstance.delete(instanceId)
      }

      if (
        byInstance.size === 0 &&
        agentElements.get(node) === byInstance
      ) {
        agentElements.delete(node)
      }
    }
  }

/**
 * The tracked element under `key`, looked up only: a read never makes
 * a map. One that is missing throws, so the read withholds what
 * depends on it, such as a panel's contents or a section's choice,
 * rather than reading it without its marks.
 */
export const requireAgentElement = (
  node: AgentNode,
  instanceId: string,
  key: string,
): Element => {
  const element = agentElements
    .get(node)
    ?.get(instanceId)
    ?.get(key)

  if (!element) {
    throw new Error("A tracked element is missing.")
  }

  return element
}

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
