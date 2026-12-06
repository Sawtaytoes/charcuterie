import type { AgentNode } from "../types.ts"

/** What tracks a component's elements by ref, inside a provider. */
export type AgentElementTracking = {
  require: (
    node: AgentNode | null,
    instanceId: string,
    key: string,
  ) => Element
  track: (
    node: AgentNode,
    instanceId: string,
    key: string,
  ) => (element: Element | null) => (() => void) | undefined
}

/**
 * Installed by `AgentRegistryProvider` when it renders, which is
 * before anything below it can have a node. So a page with no provider
 * never loads the tracking, as it never loads the name computation.
 */
let installed: AgentElementTracking | null = null

export const installElementTracking = (
  tracking: AgentElementTracking,
) => {
  installed = tracking
}

/**
 * The installed tracking; none means no provider has rendered. Its
 * message is `@charcuterie/ui`'s for any missing part, so a page that
 * loads both pays for the words once.
 */
const readTracking = () => {
  if (!installed) {
    throw new Error("An agent read is missing a part.")
  }

  return installed
}

/**
 * A ref callback that tracks an element a component renders, under
 * the entry's `node`, its own `instanceId`, and `key`, while it is
 * mounted. Call it only inside a provider, where `useAgentEntryNode`
 * gives a node: outside one, a component passes no ref callback.
 *
 * An element is held by its ref, never found by its id: an id another
 * element repeats, in the document, a shadow root, or a frame, or a
 * panel taken out of the page, must not stand in for it. A
 * composite's parts share one node, so each names itself with its own
 * `instanceId`, such as its `useId`. Removing a node's last element
 * removes everything kept for it.
 */
export const trackAgentElement = (
  node: AgentNode,
  instanceId: string,
  key: string,
) => readTracking().track(node, instanceId, key)

/**
 * The element `trackAgentElement` holds for `node`, `instanceId`, and
 * `key`, for a descriptor callback. One that is missing throws, and so
 * does a `null` node: the read withholds what depends on it, such as a
 * panel's contents or a section's choice, rather than reading it
 * without its marks.
 */
export const requireAgentElement = (
  node: AgentNode | null,
  instanceId: string,
  key: string,
): Element => readTracking().require(node, instanceId, key)
