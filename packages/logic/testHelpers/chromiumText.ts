/**
 * Chromium's own accessible name and description for an element, read
 * from its accessibility tree through the Chrome DevTools Protocol, so
 * a test can check the engine's text against the browser's and not
 * only against a string written by hand. It sits outside `src`, so the
 * package never ships it.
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

/**
 * The probed node's backend id. The whole document, serialized, finds
 * it in any frame or shadow root; when that fails, as for a page
 * deeper than the protocol can serialize, such as thousands of nested
 * slots, the document is searched instead.
 */
const findBackendNodeId = async (probe: string) => {
  const session = cdp()

  try {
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

    return node.backendNodeId
  } catch {
    // Searched below, which also fails when no element is probed.
  }

  await session.send("DOM.getDocument", { depth: 0 })

  const { resultCount, searchId } = (await session.send(
    "DOM.performSearch",
    { query: `[${PROBE}="${probe}"]` },
  )) as { resultCount: number; searchId: string }

  try {
    if (resultCount !== 1) {
      throw new Error(
        `Chromium found ${resultCount} probed elements`,
      )
    }

    const {
      nodeIds: [nodeId],
    } = (await session.send("DOM.getSearchResults", {
      fromIndex: 0,
      searchId,
      toIndex: 1,
    })) as { nodeIds: number[] }

    const { node } = (await session.send(
      "DOM.describeNode",
      {
        nodeId,
      },
    )) as { node: { backendNodeId: number } }

    return node.backendNodeId
  } finally {
    await session.send("DOM.discardSearchResults", {
      searchId,
    })
  }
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

    const backendNodeId = await findBackendNodeId(probe)

    const { nodes } = (await session.send(
      "Accessibility.getPartialAXTree",
      {
        backendNodeId,
        fetchRelatives: false,
      },
    )) as { nodes: AxNode[] }

    const own = nodes.find(
      ({ backendDOMNodeId }) =>
        backendDOMNodeId === backendNodeId,
    )

    return {
      description: String(own?.description?.value ?? ""),
      name: String(own?.name?.value ?? ""),
    }
  } finally {
    element.removeAttribute(PROBE)
  }
}
