import { readAgentName } from "@charcuterie/logic/agent/react"

/**
 * The name of an element a component rendered, such as a tab, a radio,
 * or an accordion header: the text it shows, with hidden text removed.
 * Called from a descriptor callback, so it runs inside an agent read,
 * which checks every source of the name again at its end.
 *
 * A member with no element throws: the read records a failure and
 * withholds what depends on it, rather than guessing a name.
 */
export const readElementName = (
  element: Element | null | undefined,
) => {
  if (!element) {
    throw new Error("A member has no element to name it.")
  }

  return readAgentName(element)
}

/** `readElementName` for a member a component tracks by key. */
export const readRenderedName = (
  elements: ReadonlyMap<string, Element>,
  key: string,
) => readElementName(elements.get(key))
