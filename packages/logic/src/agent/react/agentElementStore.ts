import type { AgentNode } from "../types.ts"

/** One attachment of an element, compared by identity. */
type Attachment = { element: Element }

/** Each component instance's attachments, by its entry's node, then its id. */
const attachments = new WeakMap<
  AgentNode,
  Map<string, Map<string, Attachment>>
>()

/**
 * Keeps `element` under the entry's `node`, the instance's
 * `instanceId`, and `key`, as a new attachment, and returns what
 * removes it. That removes only this attachment: another, even of the
 * same element, may have taken the key since. Removing an instance's
 * last attachment removes its map, and removing a node's last map
 * removes the node's, so a long-lived node, such as a composite's,
 * keeps nothing for instances that are gone.
 *
 * The one store behind every element tracking: the seam's, which a
 * provider brings, and the functions `@charcuterie/ui` 4.32.0 exported
 * from `src/agentNames.ts`, which need no provider. An element one
 * attaches, the other finds. Nothing a page with no provider loads
 * imports it, unless the page imports those functions itself.
 */
export const attachAgentElement = (
  node: AgentNode,
  instanceId: string,
  key: string,
  element: Element,
): (() => void) => {
  const attachment: Attachment = { element }

  const byInstance =
    attachments.get(node) ??
    new Map<string, Map<string, Attachment>>()

  attachments.set(node, byInstance)

  const byKey =
    byInstance.get(instanceId) ??
    new Map<string, Attachment>()

  byInstance.set(instanceId, byKey)

  byKey.set(key, attachment)

  return () => {
    if (byKey.get(key) !== attachment) {
      return
    }

    byKey.delete(key)

    if (
      byKey.size === 0 &&
      byInstance.get(instanceId) === byKey
    ) {
      byInstance.delete(instanceId)
    }

    if (
      byInstance.size === 0 &&
      attachments.get(node) === byInstance
    ) {
      attachments.delete(node)
    }
  }
}

/**
 * The element attached under `node`, `instanceId`, and `key`, if any.
 * It only looks up: it never makes a map.
 */
export const findAgentElement = (
  node: AgentNode | null,
  instanceId: string,
  key: string,
): Element | undefined =>
  node
    ? attachments.get(node)?.get(instanceId)?.get(key)
        ?.element
    : undefined
