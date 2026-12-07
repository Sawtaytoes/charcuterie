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

type ChromiumText = { description: string; name: string }

type RemoteObject = { objectId?: string; subtype?: string }

const send = <Result>(
  method: string,
  params: Record<string, unknown>,
) => cdp().send(method, params) as Promise<Result>

/**
 * A remote handle on each element, resolved from the elements
 * themselves: they are put under a key unique to this call on the top
 * window, and the protocol evaluates that key. No attribute marks them
 * and nothing is searched, so the page can neither copy nor spell its
 * way to another element. The key is removed afterward. One element
 * takes one round trip; more take two, since the protocol lists an
 * array's items apart.
 */
const resolveObjectIds = async (
  elements: readonly Element[],
) => {
  const top = getTopWindow()

  const key = `__chromiumTextSubject_${crypto.randomUUID().replaceAll("-", "")}`

  const isOne = elements.length === 1

  top[key] = isOne ? elements[0] : elements

  try {
    const { exceptionDetails, result } = await send<{
      exceptionDetails?: unknown
      result: RemoteObject
    }>("Runtime.evaluate", {
      expression: `globalThis.${key}`,
      objectGroup: OBJECT_GROUP,
    })

    if (
      exceptionDetails !== undefined ||
      result.objectId === undefined
    ) {
      throw new Error(
        "Chromium did not resolve the elements",
      )
    }

    if (isOne) {
      return [toNodeObjectId(result)]
    }

    const { result: properties } = await send<{
      result: { name: string; value?: RemoteObject }[]
    }>("Runtime.getProperties", {
      objectId: result.objectId,
      ownProperties: true,
    })

    return elements.map((_, index) =>
      toNodeObjectId(
        properties.find(
          ({ name }) => name === String(index),
        )?.value,
      ),
    )
  } finally {
    delete top[key]
  }
}

/**
 * The group every handle is made in. It is never released: a release
 * is one more round trip for each read, and a test's few handles are
 * gone with its page.
 */
const OBJECT_GROUP = "chromiumText"

const toNodeObjectId = (
  object: RemoteObject | undefined,
) => {
  if (
    object?.subtype !== "node" ||
    object.objectId === undefined
  ) {
    throw new Error("Chromium did not resolve an element")
  }

  return object.objectId
}

/**
 * One element's name and description, from its handle: the
 * accessibility node the handle resolves to, then the node the handle
 * describes, after the read. The two must be the same node, and the
 * element must still be in the document.
 */
const readOne = async (
  element: Element,
  objectId: string,
): Promise<ChromiumText> => {
  const { nodes } = await send<{ nodes: AxNode[] }>(
    "Accessibility.getPartialAXTree",
    { fetchRelatives: false, objectId },
  )

  // The page runs while the protocol answers: an element it took out
  // of the document meanwhile has no name to give.
  const {
    node: { backendNodeId },
  } = await send<{ node: { backendNodeId: number } }>(
    "DOM.describeNode",
    { objectId },
  )

  if (!element.isConnected) {
    throw new Error(
      "The element left the document during the read",
    )
  }

  const own = nodes.find(
    ({ backendDOMNodeId }) =>
      backendDOMNodeId === backendNodeId,
  )

  if (!own) {
    throw new Error(
      "Chromium has no accessibility node for it",
    )
  }

  return {
    description: String(own.description?.value ?? ""),
    name: String(own.name?.value ?? ""),
  }
}

/**
 * Chromium's accessible name and description for each element, in
 * order, in as few protocol round trips as the protocol allows: two
 * for each element, sent for every element at once, and one or two for
 * the batch. Throws when an
 * element is not in the document, before or after its read, when
 * Chromium cannot resolve it, or when Chromium gives it no node in its
 * accessibility tree: a name is never read from another element.
 */
export const readChromiumTexts = (
  elements: readonly Element[],
): Promise<ChromiumText[]> => {
  // One batch at a time, so a batch's last check sees no other
  // batch's work. Within a batch, each element is asked through its own
  // handle, never by a mark another read could move.
  const read = queue.then(async () => {
    // A detached element has no place in the tree Chromium names.
    if (!elements.every(({ isConnected }) => isConnected)) {
      throw new Error("An element is not in the document")
    }

    if (elements.length === 0) {
      return []
    }

    const objectIds = await resolveObjectIds(elements)

    // Every element's round trips at once: each is asked through its
    // own handle, so no answer can be another element's, and the batch
    // waits about as long as one element does.
    const texts = await Promise.all(
      elements.map((element, index) =>
        readOne(element, objectIds[index] as string),
      ),
    )

    // After the last round trip: an element the page took out of the
    // document during a later element's read has no name to give.
    if (!elements.every(({ isConnected }) => isConnected)) {
      throw new Error(
        "An element left the document during the read",
      )
    }

    return texts
  })

  queue = read.catch(() => undefined)

  return read
}

let queue: Promise<unknown> = Promise.resolve()

/** `readChromiumTexts` for one element. */
export const readChromiumText = async (
  element: Element,
): Promise<ChromiumText> => {
  const [text] = await readChromiumTexts([element])

  if (!text) {
    throw new Error("Chromium read nothing")
  }

  return text
}
