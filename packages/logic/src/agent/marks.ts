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

type MarksLog = {
  first: Map<AgentElement, DomMarks>
  isInconsistent: boolean
}

/** The marks the running read sampled; `null` outside a read. */
let log: MarksLog | null = null

const getIsSame = (one: DomMarks, other: DomMarks) =>
  one.isHidden === other.isHidden &&
  one.isSecret === other.isSecret

/**
 * Marks an element takes from its DOM ancestors, itself included.
 * Inside `watchDomMarks`, each sample is logged, so the read can tell
 * whether a mark changed while it ran.
 */
export const getDomMarks = (element: AgentElement) => {
  const marks = readDomMarks(element)

  if (log) {
    const first = log.first.get(element)

    if (!first) {
      log.first.set(element, marks)
    } else if (!getIsSame(first, marks)) {
      log.isInconsistent = true
    }
  }

  return marks
}

/**
 * Runs one read and reports whether any mark it sampled changed while
 * it ran: an element that answered differently twice, or that answers
 * differently now. A callback such as a `getError` that calls
 * `checkValidity()` can run page code that marks a field secret, and
 * no registry change says so. Each element's marks are read again from
 * the DOM alone, with no descriptor callback. One that throws now
 * counts as changed.
 */
export const watchDomMarks = <Value>(
  read: () => Value,
): { hasMarksChanged: boolean; value: Value } => {
  const outer = log

  const current: MarksLog = {
    first: new Map(),
    isInconsistent: false,
  }

  log = current

  try {
    const value = read()

    log = outer

    const hasMarksChanged =
      current.isInconsistent ||
      [...current.first].some(([element, marks]) => {
        try {
          return !getIsSame(marks, readDomMarks(element))
        } catch {
          return true
        }
      })

    return { hasMarksChanged, value }
  } finally {
    log = outer
  }
}
