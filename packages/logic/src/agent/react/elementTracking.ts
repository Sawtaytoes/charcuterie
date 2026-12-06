import type { AgentNode } from "../types.ts"
import type { AgentProvidedSeam } from "./AgentScopeContext.ts"

/** Each component instance's elements, by its entry's node, then its id. */
const agentElements = new WeakMap<
  AgentNode,
  Map<string, Map<string, Element>>
>()

/**
 * Keeps `element` under `key` and returns what removes it, which
 * removes only this element: another may have taken the key since.
 * Removing an instance's last element removes its map, and removing a
 * node's last map removes the node's, so a long-lived node, such as a
 * composite's, keeps nothing for instances that are gone.
 */
const keepElement = (
  node: AgentNode,
  instanceId: string,
  key: string,
  element: Element,
) => {
  const byInstance =
    agentElements.get(node) ??
    new Map<string, Map<string, Element>>()

  agentElements.set(node, byInstance)

  const elements =
    byInstance.get(instanceId) ?? new Map<string, Element>()

  byInstance.set(instanceId, elements)

  elements.set(key, element)

  return () => {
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
 * The element tracking `AgentRegistryProvider` installs: see
 * `trackAgentElement`. The elements are kept by the entry's node,
 * which exists only inside a provider, then by the instance's own id,
 * since a composite's parts share one node.
 *
 * A ref callback removes what it kept on either detach: React 19 calls
 * the cleanup it returns, and React 18 ignores that cleanup and calls
 * the callback with `null`. A read only looks up: it never makes a
 * map.
 */
export const ELEMENT_TRACKING: Pick<
  AgentProvidedSeam,
  "requireElement" | "trackElement"
> = {
  requireElement: (node, instanceId, key) => {
    const element = node
      ? agentElements.get(node)?.get(instanceId)?.get(key)
      : undefined

    if (!element) {
      throw new Error("An agent read is missing a part.")
    }

    return element
  },
  trackElement: (node, instanceId, key) => {
    let release: (() => void) | undefined

    return (element) => {
      release?.()

      release = element
        ? keepElement(node, instanceId, key, element)
        : undefined

      return release
    }
  },
}
