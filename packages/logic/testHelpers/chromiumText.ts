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

/** Whether a flat `[name, value, ...]` list has the probe, exactly. */
const getHasProbe = (
  attributes: readonly string[],
  probe: string,
) =>
  attributes.some(
    (name, index) =>
      index % 2 === 0 &&
      name === PROBE &&
      attributes[index + 1] === probe,
  )

/**
 * The search's hits that carry the probe, exactly: a search matches
 * text anywhere, such as another attribute's value that spells the
 * selector, so each hit is checked before it is trusted.
 */
const listProbedHits = async (
  searchId: string,
  resultCount: number,
  probe: string,
) => {
  const session = cdp()

  if (resultCount === 0) {
    return []
  }

  const { nodeIds } = (await session.send(
    "DOM.getSearchResults",
    { fromIndex: 0, searchId, toIndex: resultCount },
  )) as { nodeIds: number[] }

  const hits: number[] = []

  for (const nodeId of nodeIds) {
    const { attributes } = (await session.send(
      "DOM.getAttributes",
      { nodeId },
    )) as { attributes: string[] }

    if (getHasProbe(attributes, probe)) {
      hits.push(nodeId)
    }
  }

  return hits
}

/**
 * The probed node's backend id. The whole document, serialized, finds
 * it in any frame or shadow root. Only when the protocol cannot send
 * it, as for a page thousands of levels deep, is the document searched
 * instead, and then exactly one hit must carry the probe. Either way,
 * no element, or more than one, throws: a name is never read from an
 * element that was not checked.
 */
const findBackendNodeId = async (probe: string) => {
  const session = cdp()

  let root: DomNode | null = null

  try {
    ;({ root } = (await session.send("DOM.getDocument", {
      depth: -1,
      pierce: true,
    })) as { root: DomNode })
  } catch {
    // Too deep to send: searched below.
  }

  if (root) {
    const node = findProbed(root, probe)

    if (!node) {
      throw new Error("Chromium did not find the element")
    }

    return node.backendNodeId
  }

  await session.send("DOM.getDocument", { depth: 0 })

  const { resultCount, searchId } = (await session.send(
    "DOM.performSearch",
    { query: `[${PROBE}="${probe}"]` },
  )) as { resultCount: number; searchId: string }

  try {
    const hits = await listProbedHits(
      searchId,
      resultCount,
      probe,
    )

    const [nodeId] = hits

    if (hits.length !== 1 || nodeId === undefined) {
      throw new Error(
        `Chromium found ${hits.length} probed elements`,
      )
    }

    const { node } = (await session.send(
      "DOM.describeNode",
      { nodeId },
    )) as { node: { backendNodeId: number } }

    return node.backendNodeId
  } finally {
    await session.send("DOM.discardSearchResults", {
      searchId,
    })
  }
}

/** Chromium's accessible name and description for `element`. */
export const readChromiumText = async (
  element: Element,
): Promise<{ description: string; name: string }> => {
  // Unique to this call, so no earlier probe, and no other text on the
  // page, can match it.
  const probe = crypto.randomUUID()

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
