/**
 * The DOM's privacy marks, in one place, for the engine and the React
 * seam alike: the engine reads them for an entry, and a composite reads
 * them for each part it merges, so the two can never disagree.
 *
 * Framework-free, and not part of the engine: the seam may import it
 * without pulling in `snapshot` or `query`.
 */

import type { AgentElement } from "./types.ts"

/** Closed shadow roots a component named, so their slots can be found. */
export type ShadowRoots = readonly ShadowRoot[] | undefined

type ComposedMatcher = (
  element: AgentElement,
  selectors: string,
  roots: ShadowRoots,
) => boolean

/**
 * The composed-tree half of a mark check, which `createAgentBridge`
 * installs, as it installs the name computation: marks are read only
 * inside a read, which needs a bridge, so a page without one does not
 * pay for the walk.
 */
let composedMatcher: ComposedMatcher | null = null

export const installComposedMarks = (
  matcher: ComposedMatcher,
) => {
  composedMatcher = matcher
}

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

/**
 * Whether a mark covers `element`: on it or a DOM ancestor, across
 * shadow hosts and iframes, **or** on an element it renders under in
 * the composed tree, such as a hidden wrapper around the slot it is
 * assigned to. A closed root's slots are found through `roots`.
 * Either path is enough, so a node no slot renders keeps the marks
 * above it.
 */
const getHasMark = (
  element: AgentElement,
  selectors: string,
  roots: ShadowRoots,
) =>
  getClosestAcrossRoots(element, selectors) != null ||
  composedMatcher?.(element, selectors, roots) === true

const readDomMarks = (
  element: AgentElement,
  roots: ShadowRoots,
): DomMarks => ({
  isHidden: getHasMark(
    element,
    "[data-agent-hidden]",
    roots,
  ),
  isSecret:
    getHasMark(element, "[data-agent-secret]", roots) ||
    getIsImplicitlySecret(element),
})

type Sample = {
  isConnected: unknown
  marks: DomMarks
  roots: ShadowRoots
}

/** Anything else a read took from the DOM, with its own check. */
type OtherSample = {
  answer: unknown
  getHasChanged: () => boolean
}

type PageLog = {
  first: Map<AgentElement, Sample>
  isInconsistent: boolean
  /** By source, then by how it was read: a name's text, an attribute. */
  others: Map<object, Map<unknown, OtherSample>>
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
export const getDomMarks = (
  element: AgentElement,
  roots?: ShadowRoots,
) => {
  const marks = readDomMarks(element, roots)

  if (log) {
    const first = log.first.get(element)

    if (!first) {
      log.first.set(element, {
        isConnected: getIsConnected(element),
        marks,
        roots,
      })
    } else if (!getIsSame(first.marks, marks)) {
      log.isInconsistent = true
    }
  }

  return marks
}

/**
 * Logs one more thing a read took from the DOM, such as a name or the
 * text of a node a name was built from, keyed by its source and by
 * how it was read. A second sample of the same source that answers
 * differently makes the read inconsistent. `getHasChanged` runs at the
 * end of the read, from the DOM alone, and says whether the source
 * reads differently now or left the document. Outside a read, it does
 * nothing.
 */
export const samplePage = (
  source: object,
  variant: unknown,
  answer: unknown,
  getHasChanged: () => boolean,
) => {
  if (!log) {
    return
  }

  const byVariant =
    log.others.get(source) ??
    new Map<unknown, OtherSample>()

  log.others.set(source, byVariant)

  const first = byVariant.get(variant)

  if (!first) {
    byVariant.set(variant, { answer, getHasChanged })
  } else if (!Object.is(first.answer, answer)) {
    log.isInconsistent = true
  }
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

/** A check that throws counts as a change. */
const getHasChangedSafely = (
  getHasChanged: () => boolean,
) => {
  try {
    return getHasChanged()
  } catch {
    return true
  }
}

/** Something the read sampled reads differently now, from the DOM alone. */
const getHasSampleChanged = (current: PageLog) =>
  current.isInconsistent ||
  [...current.first].some(([element, sample]) =>
    getHasChangedSafely(
      () =>
        getIsConnected(element) !== sample.isConnected ||
        !getIsSame(
          sample.marks,
          readDomMarks(element, sample.roots),
        ),
    ),
  ) ||
  [...current.others.values()].some((byVariant) =>
    [...byVariant.values()].some(({ getHasChanged }) =>
      getHasChangedSafely(getHasChanged),
    ),
  )

/**
 * Runs one read and reports whether the page changed while it ran.
 * A callback such as a `getError` that calls `checkValidity()` can run
 * page code that marks a field secret or replaces it, and no registry
 * change says so.
 *
 * Two checks, both with no descriptor callback:
 *
 * - In a DOM, any synchronous mutation of the main document, seen by
 *   an observer that exists only during the read.
 * - Everywhere, each element whose marks the read sampled, and each
 *   name and name source `readAgentName` read, read again at the end.
 *   This is the only check that sees inside a shadow root or an
 *   iframe's document. A sample that answered differently twice,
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
    others: new Map(),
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
