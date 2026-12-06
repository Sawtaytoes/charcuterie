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

type ComposedMarks = {
  /** A mark on an element `element` renders under. */
  getHasMark: (
    element: AgentElement,
    selectors: string,
    roots: ShadowRoots,
  ) => boolean
  /** `element` does not render, or renders under `data-agent-hidden`. */
  getIsHidden: (
    element: AgentElement,
    roots: ShadowRoots,
  ) => boolean
  /** `element` is a DOM element, which the composed tree can judge. */
  getIsDomElement: (element: AgentElement) => boolean
}

/**
 * The composed-tree half of a mark check, which `createAgentBridge`
 * installs, as it installs the name computation: marks are read only
 * inside a read, which needs a bridge, so a page without one does not
 * pay for the walk.
 */
let composedMarks: ComposedMarks | null = null

export const installComposedMarks = (
  marks: ComposedMarks,
) => {
  composedMarks = marks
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
 * Whether `element` is hidden. For a DOM element, the composed tree's
 * page check decides, the one names start from too: a hidden wrapper
 * around the slot an element is assigned to hides it, and an element
 * that does not render, or sits in a removed frame, is hidden. An `AgentElement`
 * that is not a DOM element, such as a structural adapter, has no
 * composed tree; for it, a mark on it or a DOM ancestor, across shadow
 * hosts and iframes, decides.
 */
const getIsMarkedHidden = (
  element: AgentElement,
  roots: ShadowRoots,
) =>
  composedMarks?.getIsDomElement(element)
    ? composedMarks.getIsHidden(element, roots)
    : getClosestAcrossRoots(
        element,
        "[data-agent-hidden]",
      ) != null

/**
 * An element's marks. Secret marks cover `element` from it or a DOM
 * ancestor, across shadow hosts and iframes, **or** from an element it
 * renders under in the composed tree: either path is enough. A closed
 * root's slots are found through the read's roots.
 */
const readDomMarks = (
  element: AgentElement,
  roots: ShadowRoots,
): DomMarks => ({
  isHidden: getIsMarkedHidden(element, roots),
  isSecret:
    getClosestAcrossRoots(element, "[data-agent-secret]") !=
      null ||
    composedMarks?.getHasMark(
      element,
      "[data-agent-secret]",
      roots,
    ) === true ||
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
  /**
   * The names noted while a callback ran under `captureNames`, so a
   * place's label can find the page's form of the name it returned.
   */
  captured: NotedName[] | null
  /** Every entry's element the read found: see `noteControlElement`. */
  controlElements: Set<AgentElement>
  first: Map<AgentElement, Sample>
  /** Text a name left out because it was hidden, for this read only. */
  hiddenTexts: Set<string>
  /** What a name read now may borrow: see `Borrowing`. */
  borrowing: Borrowing
  isInconsistent: boolean
  /** Each control's label parts, by the control's element: see `noteControlParts`. */
  labels: Map<AgentElement, readonly AgentElement[]>
  /** What the read noted when it named each element: see `noteName`. */
  names: Map<AgentElement, NotedName>
  /** Each control's other parts, by the control's element: see `noteControlParts`. */
  parts: Map<AgentElement, readonly AgentElement[]>
  /** Elements no borrowed name may come from: see `notePrivateElement`. */
  privateElements: Set<AgentElement>
  /** By source, then by how it was read: a name's text, an attribute. */
  others: Map<object, Map<unknown, OtherSample>>
  /** The closed roots the read's regions name, resolved once. */
  roots: readonly ShadowRoot[]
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
 * Sets the closed roots for the running read, which every mark and
 * name in it uses, and each check at its end. The read resolves them
 * once, before any other callback. Outside a read, it does nothing.
 */
export const setReadRoots = (
  roots: readonly ShadowRoot[],
) => {
  if (log) {
    log.roots = roots
  }
}

/**
 * The running pass, as an identity: the same object for every call in
 * one pass, and `null` outside a read. A callback whose result two
 * records share keys it on this, so the pass calls it once.
 */
export const getPassToken = (): object | null => log

/** The running read's closed roots; none outside a read. */
export const getReadRoots = (): readonly ShadowRoot[] =>
  log?.roots ?? []

/**
 * Keeps text a name left out because it was hidden, for the rest of
 * the read. It never leaves the engine: a value that spells it is
 * withheld. Outside a read, it does nothing.
 */
export const noteHiddenText = (text: string) => {
  log?.hiddenTexts.add(text)
}

/** The hidden text the running read's names left out so far. */
export const getHiddenTexts = (): ReadonlySet<string> =>
  log?.hiddenTexts ?? new Set()

/** The parts of a control's descriptor besides its own element. */
export type ControlParts = {
  /**
   * The label elements the control's component renders for it and
   * names it by, such as a switch's label: its own name sources.
   */
  labels: readonly AgentElement[]
  /** Its other parts, such as the error and the description `Field` renders. */
  parts: readonly AgentElement[]
}

/**
 * The elements a control's descriptor holds besides its own. A label
 * part is the control's own name source, as its `<label>` is; a read
 * that finds the control secret or hidden keeps its other parts
 * private with it. Called from the control's `getElement`, which a
 * read calls before any other field. Outside a read, it does nothing.
 */
export const noteControlParts = (
  element: AgentElement,
  { labels, parts }: ControlParts,
) => {
  log?.labels.set(element, labels)

  log?.parts.set(element, parts)
}

/**
 * Notes, for the rest of the read, an entry's element: text inside
 * it, such as a picker's chosen value, names no other control.
 * Outside a read, it does nothing.
 */
export const noteControlElement = (
  element: AgentElement,
) => {
  log?.controlElements.add(element)
}

/**
 * Keeps `element`, and the parts its control noted, private for the
 * rest of the read: a name that borrows text inside it is withheld
 * whole. For a secret or hidden entry's element, and a place no output
 * may name. Outside a read, it does nothing.
 */
export const notePrivateElement = (
  element: AgentElement,
) => {
  if (!log) {
    return
  }

  log.privateElements.add(element)

  for (const part of [
    ...(log.labels.get(element) ?? []),
    ...(log.parts.get(element) ?? []),
  ]) {
    log.privateElements.add(part)
  }
}

/**
 * What an `aria-labelledby` target that is not the element's own label
 * may give a name read now:
 *
 * - `full`: a leaf entry's own name (see `withBorrowedNames`). A
 *   borrowed source under a secret mark, in a private element, or in
 *   another entry's element withholds the whole name.
 * - `static`: any other name in a read, such as a choice's or a
 *   place's, and every name outside a read. Only a secret mark on the
 *   page withholds it, so it needs nothing the read finds later.
 * - `none`: an owner's own name (see `withoutBorrowedNames`), which
 *   borrows nothing.
 */
export type Borrowing = "full" | "none" | "static"

/**
 * What a name read inside a read may know about the elements around
 * it. Every set is the read's own, so a check at the end of the read
 * asks the same sets, which nothing adds to once a leaf is named.
 */
export type NameContext = {
  /** What a borrowed name source may give: see `Borrowing`. */
  borrowing: Borrowing
  /** The label elements the element's own component noted for it. */
  getLabels: (
    element: AgentElement,
  ) => readonly AgentElement[]
  /** Another entry's element. */
  getIsControl: (element: AgentElement) => boolean
  /** A secret or hidden entry's element or part, or a masked place. */
  getIsPrivate: (element: AgentElement) => boolean
}

const NO_ELEMENTS: readonly AgentElement[] = []

const NEVER = () => false

/**
 * Outside a read, a name may borrow, and only marks on the page make
 * a source private: no entry is known.
 */
const OUTSIDE_A_READ: NameContext = {
  borrowing: "static",
  getIsControl: NEVER,
  getIsPrivate: NEVER,
  getLabels: () => NO_ELEMENTS,
}

/** The running read's name context; see `NameContext`. */
export const getNameContext = (): NameContext => {
  const current = log

  if (!current) {
    return OUTSIDE_A_READ
  }

  const { borrowing } = current

  // Only a leaf's own name asks what the read found.
  return {
    borrowing,
    getIsControl:
      borrowing === "full"
        ? (element) => current.controlElements.has(element)
        : NEVER,
    getIsPrivate:
      borrowing === "full"
        ? (element) => current.privateElements.has(element)
        : NEVER,
    getLabels: (element) =>
      current.labels.get(element) ?? NO_ELEMENTS,
  }
}

/** Runs `read` with what a name may borrow set to `borrowing`. */
const withBorrowing = <Value>(
  borrowing: Borrowing,
  read: () => Value,
): Value => {
  const current = log

  if (!current) {
    return read()
  }

  const outer = current.borrowing

  current.borrowing = borrowing

  try {
    return read()
  } finally {
    current.borrowing = outer
  }
}

/**
 * Runs `read`, a leaf entry's own name callback, with every check on
 * borrowed name sources (see `Borrowing`). The read calls it only once
 * it knows every entry, every private element, and every masked place,
 * so whether a borrowed source is private is decided once.
 */
export const withBorrowedNames = <Value>(
  read: () => Value,
) => withBorrowing("full", read)

/**
 * Runs `read`, an owner's own name callback, borrowing nothing: its
 * name comes from its own label alone, so it needs nothing the read
 * finds after it.
 */
export const withoutBorrowedNames = <Value>(
  read: () => Value,
) => withBorrowing("none", read)

/** What the read noted when it named an element. */
export type NotedName = {
  /** All of its text came from the element's own `<label>` text. */
  isFromLabels: boolean
  /** It borrowed text from a private element, so it is withheld whole. */
  isWithheld: boolean
  /** The name as the page gives it, private text included. */
  pageText: string
  /** The name an agent may see. */
  text: string
}

/**
 * Notes, for the rest of the read, the last name read for `element`.
 * Outside a read, it does nothing.
 */
export const noteName = (
  element: AgentElement,
  name: NotedName,
) => {
  log?.names.set(element, name)

  log?.captured?.push(name)
}

/** The last name the running read noted for `element`. */
export const getNotedName = (element: AgentElement) =>
  log?.names.get(element)

/**
 * Runs `read`, and returns its result with every name noted while it
 * ran, in order. Outside a read, none are.
 */
export const captureNames = <Value>(
  read: () => Value,
): { names: readonly NotedName[]; value: Value } => {
  const current = log

  if (!current) {
    return { names: [], value: read() }
  }

  const outer = current.captured

  const names: NotedName[] = []

  current.captured = names

  try {
    return { names, value: read() }
  } finally {
    current.captured = outer
    outer?.push(...names)
  }
}

/**
 * Marks an element takes from its DOM ancestors, itself included, and
 * from every shadow host and iframe that holds it. Inside `watchPage`,
 * each sample is logged, so the read can tell whether a mark changed
 * while it ran.
 */
export const getDomMarks = (element: AgentElement) => {
  const roots = getReadRoots()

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
    captured: null,
    controlElements: new Set(),
    first: new Map(),
    borrowing: "static",
    hiddenTexts: new Set(),
    isInconsistent: false,
    labels: new Map(),
    names: new Map(),
    others: new Map(),
    parts: new Map(),
    privateElements: new Set(),
    roots: [],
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
