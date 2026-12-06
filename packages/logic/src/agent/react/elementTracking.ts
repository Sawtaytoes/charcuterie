import type { AgentNode } from "../types.ts"
import type { AgentElementTracking } from "./agentElements.ts"

/** Each component instance's elements, by its entry's node, then its id. */
const agentElements = new WeakMap<
  AgentNode,
  Map<string, Map<string, Element>>
>()

/**
 * The tracking `AgentRegistryProvider` installs: see
 * `trackAgentElement`. Only the provider imports it.
 *
 * The elements are kept by the entry's node, which exists only inside
 * a provider, then by the instance's own id, since a composite's parts
 * share one node. Removing an instance's last element removes its
 * map, and removing a node's last map removes the node's, so a
 * long-lived node, such as a composite's, keeps nothing for instances
 * that are gone. A read only looks up: it never makes a map.
 */
export const ELEMENT_TRACKING: AgentElementTracking = {
  require: (node, instanceId, key) => {
    const element = node
      ? agentElements.get(node)?.get(instanceId)?.get(key)
      : undefined

    if (!element) {
      throw new Error("An agent read is missing a part.")
    }

    return element
  },
  track: (node, instanceId, key) => (element) => {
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
  },
}
