import type { AgentNode } from "../types.ts"
import { readProvidedSeam } from "./AgentScopeContext.ts"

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
 * `instanceId`, such as its `useId`. The callback returns no cleanup:
 * React 18 and React 19 both detach it with a call with `null`, which
 * removes only what that callback attached, even when a newer callback
 * attached the same element under the key. Removing a node's last
 * element removes everything kept for it.
 */
export const trackAgentElement = (
  node: AgentNode,
  instanceId: string,
  key: string,
) => readProvidedSeam().trackElement(node, instanceId, key)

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
): Element =>
  readProvidedSeam().requireElement(node, instanceId, key)
