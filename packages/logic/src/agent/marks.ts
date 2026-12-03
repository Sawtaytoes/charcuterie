/**
 * The DOM's privacy marks, in one place, for the engine and the React
 * seam alike: the engine reads them for an entry, and a composite reads
 * them for each part it merges, so the two can never disagree.
 *
 * Framework-free, and not part of the engine: the seam may import it
 * without pulling in `snapshot` or `query`.
 */

import type { AgentElement } from "./types.ts"

/** Every `cc-` token is secret too; see `getIsImplicitlySecret`. */
const SECRET_AUTOCOMPLETE = new Set([
  "current-password",
  "new-password",
  "one-time-code",
])

/**
 * A password field, or an `autocomplete` token for a password, a
 * one-time code, or a card. The attribute is tokenized, so section and
 * address tokens before the field name do not hide it:
 * `"section-payment billing cc-name"`.
 */
export const getIsImplicitlySecret = (
  element: AgentElement,
) =>
  element.getAttribute("type")?.toLowerCase() ===
    "password" ||
  (element.getAttribute("autocomplete") ?? "")
    .toLowerCase()
    .split(/\s+/)
    .some(
      (token) =>
        token.startsWith("cc-") ||
        SECRET_AUTOCOMPLETE.has(token),
    )

type DomMarks = { isHidden: boolean; isSecret: boolean }

/** Far more nested roots than any page has; a guard against a loop. */
const ROOT_DEPTH_LIMIT = 64

/**
 * The element that holds `element`'s root: a shadow root's host, or a
 * same-origin iframe's `<iframe>`. `null` in the main document, and
 * for any element that is not a DOM element.
 */
const getRootHolder = (
  element: AgentElement,
): AgentElement | null => {
  const root: unknown = (
    element as { getRootNode?: () => unknown }
  ).getRootNode?.()

  if (typeof root !== "object" || root === null) {
    return null
  }

  const holder: unknown =
    (root as { host?: unknown }).host ??
    (
      root as {
        defaultView?: { frameElement?: unknown } | null
      }
    ).defaultView?.frameElement

  return typeof holder === "object" && holder !== null
    ? (holder as AgentElement)
    : null
}

/**
 * `closest`, carried on past a shadow root to its host and past an
 * iframe's document to its `<iframe>`, so a mark on a host or anything
 * above it covers what is inside.
 */
const getClosestAcrossRoots = (
  element: AgentElement,
  selectors: string,
) => {
  let current: AgentElement | null = element

  for (
    let depth = 0;
    current && depth < ROOT_DEPTH_LIMIT;
    depth += 1
  ) {
    const found = current.closest(selectors)

    if (found != null) {
      return found
    }

    current = getRootHolder(current)
  }

  return null
}

const readDomMarks = (element: AgentElement): DomMarks => ({
  isHidden:
    getClosestAcrossRoots(element, "[data-agent-hidden]") !=
    null,
  isSecret:
    getClosestAcrossRoots(element, "[data-agent-secret]") !=
      null || getIsImplicitlySecret(element),
})

type Sample = { isConnected: unknown; marks: DomMarks }

type PageLog = {
  first: Map<AgentElement, Sample>
  isInconsistent: boolean
  /** Each node a name's text came from, and the text it gave. */
  texts: Map<TextSource, string>
}

/** What the running read sampled; `null` outside a read. */
let log: PageLog | null = null

const getIsSame = (one: DomMarks, other: DomMarks) =>
  one.isHidden === other.isHidden &&
  one.isSecret === other.isSecret

/** A DOM element's `isConnected`; `undefined` for any other element. */
const getIsConnected = (element: AgentElement): unknown =>
  (element as { isConnected?: unknown }).isConnected

/**
 * Marks an element takes from its DOM ancestors, itself included, and
 * from every shadow host and iframe that holds it. Inside `watchPage`,
 * each sample is logged, so the read can tell whether a mark changed
 * while it ran.
 */
export const getDomMarks = (element: AgentElement) => {
  const marks = readDomMarks(element)

  if (log) {
    const first = log.first.get(element)

    if (!first) {
      log.first.set(element, {
        isConnected: getIsConnected(element),
        marks,
      })
    } else if (!getIsSame(first.marks, marks)) {
      log.isInconsistent = true
    }
  }

  return marks
}

/** A DOM node, as far as reading its text needs. */
type TextSource = {
  childNodes?: ArrayLike<TextSource>
  getAttribute?: (name: string) => string | null
  nodeType?: number
  nodeValue?: string | null
}

/** Text that hides itself and everything inside it from a name. */
const HIDDEN_TEXT =
  '[hidden], [aria-hidden="true"], [data-agent-hidden]'

const ELEMENT_NODE = 1

const TEXT_NODE = 3

const getIsHiddenElement = (node: TextSource) =>
  node.getAttribute?.("hidden") != null ||
  node.getAttribute?.("aria-hidden") === "true" ||
  node.getAttribute?.("data-agent-hidden") != null

const readText = (node: TextSource): string =>
  node.nodeType === TEXT_NODE
    ? (node.nodeValue ?? "")
    : node.nodeType === ELEMENT_NODE &&
        getIsHiddenElement(node)
      ? ""
      : Array.from(node.childNodes ?? [], readText).join("")

const readVisibleText = (node: TextSource) => {
  // A node inside hidden text gives nothing, though the mark sits on a
  // shadow host or an iframe above it.
  const isInsideHidden =
    node.nodeType === ELEMENT_NODE &&
    getClosestAcrossRoots(
      node as unknown as AgentElement,
      HIDDEN_TEXT,
    ) != null

  return isInsideHidden
    ? ""
    : readText(node).replace(/\s+/g, " ").trim()
}

/**
 * The text of a DOM node that a computed name may use: its own text and
 * its descendants', without any element that is `hidden`,
 * `aria-hidden="true"`, or inside `data-agent-hidden`, across shadow
 * roots and iframes. Build `getLabel` from it: inside a read, each node
 * is remembered with its text, and the read checks it again at its end,
 * so text hidden partway through a read never stays in a name.
 */
export const readAgentText = (node: TextSource): string => {
  const text = readVisibleText(node)

  if (log && !log.texts.has(node)) {
    log.texts.set(node, text)
  }

  return text
}

/**
 * Watches the whole document while one read runs, and returns a check
 * that says whether anything in it changed: any attribute, any text,
 * any node added or removed. `null` where there is no DOM.
 *
 * The observer exists only during a read. `takeRecords` returns the
 * mutations a read's own callbacks made, synchronously, and the
 * observer is disconnected before its callback could ever run. It does
 * not see inside a shadow root or an iframe's document.
 */
const observeDocument = () => {
  if (
    typeof MutationObserver === "undefined" ||
    typeof document === "undefined"
  ) {
    return null
  }

  const observer = new MutationObserver(() => {})

  observer.observe(document, {
    attributes: true,
    characterData: true,
    childList: true,
    subtree: true,
  })

  return () => {
    const records = observer.takeRecords()

    observer.disconnect()

    return records.length > 0
  }
}

/** Something the read sampled reads differently now, from the DOM alone. */
const getHasSampleChanged = (current: PageLog) =>
  current.isInconsistent ||
  [...current.first].some(([element, sample]) => {
    try {
      return (
        getIsConnected(element) !== sample.isConnected ||
        !getIsSame(sample.marks, readDomMarks(element))
      )
    } catch {
      return true
    }
  }) ||
  [...current.texts].some(([node, text]) => {
    try {
      return readVisibleText(node) !== text
    } catch {
      return true
    }
  })

/**
 * Runs one read and reports whether the page changed while it ran.
 * A callback such as a `getError` that calls `checkValidity()` can run
 * page code that marks a field secret, replaces it, or hides the text
 * a computed name came from, and no registry change says so.
 *
 * Two checks, both with no descriptor callback:
 *
 * - In a DOM, any synchronous mutation of the main document, seen by
 *   an observer that exists only during the read.
 * - Everywhere, each element whose marks the read sampled, and each
 *   node a name's text came from through `readAgentText`, read again
 *   at the end. This is the only check that sees inside a shadow root
 *   or an iframe's document. A sample that answered differently twice,
 *   answers differently now, left or joined the document, or throws
 *   now counts as changed.
 */
export const watchPage = <Value>(
  read: () => Value,
): { hasPageChanged: boolean; value: Value } => {
  const outer = log

  const current: PageLog = {
    first: new Map(),
    isInconsistent: false,
    texts: new Map(),
  }

  const takeChanges = observeDocument()

  log = current

  try {
    const value = read()

    log = outer

    const hasPageChanged =
      (takeChanges?.() ?? false) ||
      getHasSampleChanged(current)

    return { hasPageChanged, value }
  } finally {
    log = outer

    // Never left running: a read that throws disconnects it too.
    takeChanges?.()
  }
}
