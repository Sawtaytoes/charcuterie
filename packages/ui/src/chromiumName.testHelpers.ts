/**
 * Chromium's own accessible name and description for an element, read
 * from its accessibility tree through the Chrome DevTools Protocol, so
 * a test can check the engine's text against the browser's and not
 * only against a string written by hand. The same helper as
 * `@charcuterie/logic`'s `chromiumName.testHelpers.ts`, which that
 * package does not export.
 */

import { cdp } from "vitest/browser"

// The provider fills in the session; this is the one call used here.
declare module "vitest/browser" {
  interface CDPSession {
    send(
      method: string,
      params?: Record<string, unknown>,
    ): Promise<unknown>
  }
}

type DomNode = {
  attributes?: string[]
  backendNodeId: number
  children?: DomNode[]
  contentDocument?: DomNode
  shadowRoots?: DomNode[]
}

type AxNode = {
  backendDOMNodeId?: number
  description?: { value?: unknown }
  name?: { value?: unknown }
}

const PROBE = "data-chromium-name-probe"

/** Finds the node that carries the probe attribute, in any frame. */
const findProbed = (
  node: DomNode,
  probe: string,
): DomNode | undefined => {
  const attributes = node.attributes ?? []

  for (
    let index = 0;
    index < attributes.length;
    index += 2
  ) {
    if (
      attributes[index] === PROBE &&
      attributes[index + 1] === probe
    ) {
      return node
    }
  }

  for (const child of [
    ...(node.children ?? []),
    ...(node.shadowRoots ?? []),
    ...(node.contentDocument ? [node.contentDocument] : []),
  ]) {
    const found = findProbed(child, probe)

    if (found) {
      return found
    }
  }

  return undefined
}

let probes = 0

/** Chromium's accessible name and description for `element`. */
export const readChromiumText = async (
  element: Element,
): Promise<{ description: string; name: string }> => {
  probes += 1

  const probe = String(probes)

  element.setAttribute(PROBE, probe)

  try {
    const session = cdp()

    const { root } = (await session.send(
      "DOM.getDocument",
      {
        depth: -1,
        pierce: true,
      },
    )) as { root: DomNode }

    const node = findProbed(root, probe)

    if (!node) {
      throw new Error("Chromium did not find the element")
    }

    const { nodes } = (await session.send(
      "Accessibility.getPartialAXTree",
      {
        backendNodeId: node.backendNodeId,
        fetchRelatives: false,
      },
    )) as { nodes: AxNode[] }

    const own = nodes.find(
      ({ backendDOMNodeId }) =>
        backendDOMNodeId === node.backendNodeId,
    )

    return {
      description: String(own?.description?.value ?? ""),
      name: String(own?.name?.value ?? ""),
    }
  } finally {
    element.removeAttribute(PROBE)
  }
}
