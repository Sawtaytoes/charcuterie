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

type AxNode = {
  backendDOMNodeId?: number
  description?: { value?: unknown }
  name?: { value?: unknown }
}

/**
 * The window the protocol session evaluates in: the top one, which
 * holds the test's frame. Tests run in a frame of the same origin.
 */
const getTopWindow = () => {
  const top = window.top

  if (!top) {
    throw new Error("The test has no top window")
  }

  return top as Window & Record<string, unknown>
}

/**
 * `element`'s backend node id, resolved from the element itself: it is
 * put under a key unique to this call on the top window, the protocol
 * evaluates that key to the object, and describes it. No attribute
 * marks it and nothing is searched, so the page can neither copy nor
 * spell its way to another element. The key is removed afterward.
 */
const findBackendNodeId = async (element: Element) => {
  const session = cdp()

  const top = getTopWindow()

  const key = `__chromiumTextSubject_${crypto.randomUUID().replaceAll("-", "")}`

  top[key] = element

  try {
    const { exceptionDetails, result } =
      (await session.send("Runtime.evaluate", {
        expression: `globalThis.${key}`,
      })) as {
        exceptionDetails?: unknown
        result: { objectId?: string; subtype?: string }
      }

    if (
      exceptionDetails !== undefined ||
      result.subtype !== "node" ||
      result.objectId === undefined
    ) {
      throw new Error(
        "Chromium did not resolve the element",
      )
    }

    try {
      const { node } = (await session.send(
        "DOM.describeNode",
        { objectId: result.objectId },
      )) as { node: { backendNodeId: number } }

      return node.backendNodeId
    } finally {
      // Best effort: the object may already be gone.
      await session
        .send("Runtime.releaseObject", {
          objectId: result.objectId,
        })
        .catch(() => undefined)
    }
  } finally {
    delete top[key]
  }
}

/**
 * Chromium's accessible name and description for `element`. Throws
 * when the element is not in the document, before or after the read,
 * when Chromium cannot
 * resolve it, or when Chromium gives it no node in its accessibility
 * tree: a name is never read from another element.
 */
export const readChromiumText = (
  element: Element,
): Promise<{ description: string; name: string }> => {
  // One read at a time: concurrent reads in one page share the
  // protocol session, and gave one element's name for another.
  const read = queue.then(() => readOne(element))

  queue = read.catch(() => undefined)

  return read
}

let queue: Promise<unknown> = Promise.resolve()

const readOne = async (
  element: Element,
): Promise<{ description: string; name: string }> => {
  // A detached element has no place in the tree Chromium names.
  if (!element.isConnected) {
    throw new Error("The element is not in the document")
  }

  const backendNodeId = await findBackendNodeId(element)

  const { nodes } = (await cdp().send(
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

  if (!own) {
    throw new Error(
      "Chromium has no accessibility node for it",
    )
  }

  // The page runs while the protocol answers: an element it took out
  // of the document meanwhile has no name to give.
  if (
    !element.isConnected ||
    (await findBackendNodeId(element)) !== backendNodeId
  ) {
    throw new Error(
      "The element left the document during the read",
    )
  }

  return {
    description: String(own.description?.value ?? ""),
    name: String(own.name?.value ?? ""),
  }
}
