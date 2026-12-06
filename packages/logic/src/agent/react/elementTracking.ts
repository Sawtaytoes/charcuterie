import type { AgentProvidedSeam } from "./AgentScopeContext.ts"
import {
  attachAgentElement,
  findAgentElement,
} from "./agentElementStore.ts"

/**
 * The element tracking `AgentRegistryProvider` installs: see
 * `trackAgentElement`. It keeps its attachments in the one store, so
 * the functions `@charcuterie/ui` 4.32.0 exported read what the stock
 * controls attach, and the reverse.
 *
 * A ref callback returns no cleanup, so React 18 logs no warning, and
 * React 18 and React 19 both detach it with a call with `null`, which
 * removes only the attachment that callback made.
 */
export const ELEMENT_TRACKING: Pick<
  AgentProvidedSeam,
  "requireElement" | "trackElement"
> = {
  requireElement: (node, instanceId, key) => {
    const element = findAgentElement(node, instanceId, key)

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
        ? attachAgentElement(node, instanceId, key, element)
        : undefined
    }
  },
}
