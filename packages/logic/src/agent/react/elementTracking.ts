import type { AgentNode } from "../types.ts"
import type { AgentProvidedSeam } from "./AgentScopeContext.ts"

/** One ref callback's attachment of an element, compared by identity. */
type Attachment = { element: Element }

/** Each component instance's attachments, by its entry's node, then its id. */
const agentElements = new WeakMap<
  AgentNode,
  Map<string, Map<string, Attachment>>
>()

/**
 * Keeps `element` under `key`, as a new attachment, and returns what
 * removes it, which removes only this attachment: another, even of
 * the same element, may have taken the key since. Removing an
 * instance's last attachment removes its map, and removing a node's
 * last map removes the node's, so a long-lived node, such as a
 * composite's, keeps nothing for instances that are gone.
 */
const keepElement = (
  node: AgentNode,
  instanceId: string,
  key: string,
  element: Element,
) => {
  const attachment: Attachment = { element }

  const byInstance =
    agentElements.get(node) ??
    new Map<string, Map<string, Attachment>>()

  agentElements.set(node, byInstance)

  const attachments =
    byInstance.get(instanceId) ??
    new Map<string, Attachment>()

  byInstance.set(instanceId, attachments)

  attachments.set(key, attachment)

  return () => {
    if (attachments.get(key) !== attachment) {
      return
    }

    attachments.delete(key)

    if (
      attachments.size === 0 &&
      byInstance.get(instanceId) === attachments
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
 * The element tracking `AgentRegistryProvider` installs: see
 * `trackAgentElement`. The elements are kept by the entry's node,
 * which exists only inside a provider, then by the instance's own id,
 * since a composite's parts share one node.
 *
 * A ref callback returns no cleanup, so React 18 logs no warning, and
 * React 18 and React 19 both detach it with a call with `null`, which
 * removes only the attachment that callback made. A read only looks
 * up: it never makes a map.
 */
export const ELEMENT_TRACKING: Pick<
  AgentProvidedSeam,
  "requireElement" | "trackElement"
> = {
  requireElement: (node, instanceId, key) => {
    const attachment = node
      ? agentElements.get(node)?.get(instanceId)?.get(key)
      : undefined

    if (!attachment) {
      throw new Error("An agent read is missing a part.")
    }

    return attachment.element
  },
  trackElement: (node, instanceId, key) => {
    let release: (() => void) | undefined

    return (element) => {
      release?.()

      release = element
        ? keepElement(node, instanceId, key, element)
        : undefined
    }
  },
}
