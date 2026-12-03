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

const readDomMarks = (element: AgentElement): DomMarks => ({
  isHidden: element.closest("[data-agent-hidden]") != null,
  isSecret:
    element.closest("[data-agent-secret]") != null ||
    getIsImplicitlySecret(element),
})

type Sample = { isConnected: unknown; marks: DomMarks }

type MarksLog = {
  first: Map<AgentElement, Sample>
  isInconsistent: boolean
}

/** The marks the running read sampled; `null` outside a read. */
let log: MarksLog | null = null

const getIsSame = (one: DomMarks, other: DomMarks) =>
  one.isHidden === other.isHidden &&
  one.isSecret === other.isSecret

/** A DOM element's `isConnected`; `undefined` for any other element. */
const getIsConnected = (element: AgentElement): unknown =>
  (element as { isConnected?: unknown }).isConnected

/**
 * Marks an element takes from its DOM ancestors, itself included.
 * Inside `watchPage`, each sample is logged, so the read can tell
 * whether a mark changed while it ran.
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

/**
 * Watches the whole document while one read runs, and returns a check
 * that says whether anything in it changed: any attribute, any text,
 * any node added or removed. `null` where there is no DOM.
 *
 * The observer exists only during a read. `takeRecords` returns the
 * mutations a read's own callbacks made, synchronously, and the
 * observer is disconnected before its callback could ever run.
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

/**
 * Runs one read and reports whether the page changed while it ran.
 * A callback such as a `getError` that calls `checkValidity()` can run
 * page code that marks a field secret, replaces it, or hides the text
 * a computed name came from, and no registry change says so.
 *
 * In a DOM, any synchronous mutation of the document counts, and so
 * does a sampled element that left or joined it. Without one, each
 * sampled element's marks are read again, with no descriptor
 * callback: one that answered differently twice, answers differently
 * now, or throws now counts as changed.
 */
export const watchPage = <Value>(
  read: () => Value,
): { hasPageChanged: boolean; value: Value } => {
  const outer = log

  const current: MarksLog = {
    first: new Map(),
    isInconsistent: false,
  }

  const takeChanges = observeDocument()

  log = current

  try {
    const value = read()

    log = outer

    const samples = [...current.first]

    const hasLeftOrJoined = samples.some(
      ([element, sample]) =>
        getIsConnected(element) !== sample.isConnected,
    )

    const hasPageChanged = takeChanges
      ? takeChanges() || hasLeftOrJoined
      : current.isInconsistent ||
        hasLeftOrJoined ||
        samples.some(([element, sample]) => {
          try {
            return !getIsSame(
              sample.marks,
              readDomMarks(element),
            )
          } catch {
            return true
          }
        })

    return { hasPageChanged, value }
  } finally {
    log = outer

    // Never left running: a read that throws disconnects it too.
    takeChanges?.()
  }
}
