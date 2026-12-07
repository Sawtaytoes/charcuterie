/**
 * A control's name, read from the DOM: the narrow accessible-name
 * computation from "Where a label comes from" in the [agent bridge
 * design](../../../../docs/2026-12-03-agent-bridge-design.md), with
 * hidden text removed before the name is built.
 *
 * In order, the first that gives text wins:
 *
 * 1. `aria-labelledby`: the text of each target, in order, when every
 *    target is one of the element's own sources (see below).
 * 2. `aria-label`.
 * 3. The `<label>` elements of a labelable control.
 * 4. The element's own content, as a button's or a link's name is.
 *    A descendant with an `aria-label`, or an `<img>` with `alt`,
 *    gives that text in place of its content.
 *
 * **Hidden text gives nothing.** Every source, the control's own
 * `aria-label` included, goes through `getIsSourceExposed` in
 * `composedTree.ts`. A source is hidden when it is not on the page (out
 * of its document, or in a removed frame), when it does not render,
 * when an element it renders under in the **composed tree** has
 * `data-agent-hidden`, `hidden`, `aria-hidden="true"`, `display: none`,
 * or `content-visibility: hidden`, or when its computed `visibility`,
 * or that of a frame element above it, is not `visible`. A closed panel
 * that hides with `hidden` or `display: none` hides the control, not
 * its name; a source in another closed panel gives nothing.
 * `aria-hidden` closes no panel: it always hides. A panel that closes
 * with `visibility` withholds its names until it opens. Accessible-name rules let an
 * `aria-labelledby` target name a control while hidden; this does not,
 * because hidden text is private.
 *
 * **A name comes from the element's own sources alone**, decided by
 * element identity, never by what an element looks like. Its own
 * sources are its own content, its own `aria-label`, an `<img>`'s
 * `alt` inside it, its `<label>` elements, and, for a control the seam
 * tracks, the label parts its component renders for it, such as a
 * switch's label (see `readControlText`). An `aria-labelledby` target
 * that is the element, inside it, or one of those labels is its own
 * too. A composite's choice is named by its own member element, such
 * as a tab, from that element's own sources.
 *
 * **Any other `aria-labelledby` target withholds the whole name.** It
 * is borrowed: the name is `""` and withheld (`isWithheld` in
 * `noteName`), and it never falls to another source. Only the private
 * text it would have shown, text under `data-agent-hidden` or
 * `data-agent-secret` and other hidden text, joins the hidden set:
 * plain borrowed text is simply not used, so it blanks nothing else.
 * Whether the borrowed text is private is never asked for the
 * decision, so no name waits on what the read finds later, such as
 * another control's label parts: another control's read of an
 * element sees none of them, so it is withheld. The page's own name,
 * which only `canRead` sees, still reads every target.
 * Phase 6 may let an app opt in to borrowing.
 *
 * **An own source outside the element must not cross a mark.** When
 * its `<label>` or a label part sits under `data-agent-secret` or
 * `data-agent-hidden` that the element is not under too, the whole
 * name is withheld the same way. A masked place is not decided here:
 * each name notes the elements outside the control that its own
 * sources sit in (`maskSources` in `noteName`), and the engine
 * withholds it once the pass has run every owner and knows every
 * masked place, so a place masked later in the pass never changes
 * what an earlier read sampled.
 *
 * **A tracked description or error is its own rendered text, read
 * relative to its control** (see `readPart`). It is not a name: no
 * `aria-labelledby`, `aria-label`, `<label>`, or `alt` on it or inside
 * it is followed. Its marks are judged as a label part's are, from the
 * registered control: a part under `data-agent-secret` or
 * `data-agent-hidden` that the control is not under gives nothing, and
 * all of its text is kept private; text marked or hidden inside a part
 * is left out of it and kept. Its masks are decided by the engine, as
 * a name's are. The engine never reads a secret entry's parts; it
 * keeps all of their text private instead (`notePrivateFragments`):
 * each element's own joined text and the whole joined run, never a
 * bare text node that is a slice of a longer run.
 *
 * **Own text under `data-agent-secret` inside the element gives
 * nothing.** A source inside the element, or inside one of its own
 * labels, under an element with the mark that the element does not
 * render under too gives no text: a control inside a secret region
 * keeps its own name, and a secret span inside a tab's label is left
 * out of it. Its text joins the hidden set, and a browser's name is
 * unchanged.
 *
 * **The read notes each name for the engine** (see `noteName` in
 * `marks.ts`): whether all of its text is the element's own `<label>`
 * text, which the engine treats as its author's label, whether it is
 * withheld, and the name as the page gives it, private text included,
 * which only `canRead` sees.
 *
 * **A control that cannot be named has an empty name.** A control that
 * is not on the page, does not render, or renders under
 * `data-agent-hidden` or `aria-hidden="true"` has a hidden name: none
 * of its sources can make it public. Its
 * sources are still walked, and all of their text joins the hidden
 * set, so hiding a name only ever adds to what a value must not spell.
 *
 * **The read's closed roots are used throughout.** A closed root's
 * slots are found through the roots the read resolved from its
 * regions, once, so a name and the marks around it see the same tree.
 *
 * **The result says when text was hidden** (`hasHiddenText`). A
 * component that names a choice by it treats a choice whose name is
 * empty only because its text is hidden as a hidden choice. Its value,
 * often a key the app built from the same text, must not reach an
 * agent either. A choice with no text at all is merely unnamed. The
 * hidden text itself stays in the read, so a value that spells it is
 * withheld even when the rest of the name is public. It is joined as
 * shown text is, so a word that inline markup splits is one word.
 *
 * **Every source is checked again when the read ends.** Inside a
 * read, each name, each text node, each attribute, each
 * `aria-labelledby` target and `<label>` it used, whether each source
 * was exposed, and, under separate keys, whether each was secret and
 * whether each part crossed a boundary, is logged with the page's
 * marks. At the end, each name is built again from the DOM, the
 * page's form of it too, and each source either form read is read
 * again. A source that
 * left the
 * document, a name whose text or hidden text differs now, or a source
 * that reads differently now or read differently twice, throws the
 * read away, as a changed mark does. A change inside a
 * shadow root or an iframe, which the document's observer cannot see,
 * is caught this way.
 *
 * Framework-free. It reads the DOM and runs no page callback. It is
 * part of the engine: the seam's `readAgentName` delegates to it once
 * `createAgentBridge` installs it (see `nameReader.ts`).
 */

import type {
  Exposure,
  ShadowRoots,
} from "./composedTree.ts"
import {
  createExposure,
  getComposedChain,
  getIsControlNameable,
  getIsElement,
  getIsHtmlSlot,
  getIsNode,
  getIsShadowSlot,
  getIsSourceExposed,
  getIsSvgDescription,
  getOwnRoot,
  listAncestorRoots,
  withAncestorRoots,
} from "./composedTree.ts"
import {
  getReadRoots,
  noteHiddenText,
  noteName,
  samplePage,
  toRootsKey,
} from "./marks.ts"
import type { AgentName } from "./nameReader.ts"
import {
  installControlTextReader,
  installNameReader,
} from "./nameReader.ts"

const TEXT_NODE = 3

/**
 * How many levels the content walk reads below where it starts, as
 * deep as the composed-chain walks go: far deeper than any page. Past
 * it, as through thousands of nested slots, a branch gives nothing and
 * the name counts as hidden.
 */
const DEPTH_LIMIT = 4096

/** Elements whose text is never shown as text. */
const SKIPPED_ELEMENTS = new Set([
  "noscript",
  "script",
  "style",
  "template",
])

/** What a name is when nothing can be known about it: hidden. */
const UNKNOWN_NAME: AgentName = Object.freeze({
  hasHiddenText: true,
  text: "",
})

/** What a name is built from, so the end of a read can check each one again. */
type Sources = {
  /** Elements whose presence the name depends on: targets and labels. */
  elements: Set<Element>
  texts: Set<Text>
  /** Elements and the attribute whose value gave text. */
  attributes: Map<Element, Set<string>>
  /** Whether a source with text was hidden, so gave none. */
  hasHiddenText: boolean
  /**
   * Whether a source was shown but private, so gave none, or made the
   * name withheld: the page's own name differs.
   */
  hasPrivateText: boolean
  /** The hidden text itself, each piece and each run, in order. */
  hiddenTexts: string[]
  /**
   * The page's own name is being built, for `canRead`: nothing is
   * logged, and no text joins the read's hidden set.
   */
  isQuiet: boolean
}

const createSources = (isQuiet = false): Sources => ({
  attributes: new Map(),
  elements: new Set(),
  hasHiddenText: false,
  hasPrivateText: false,
  hiddenTexts: [],
  isQuiet,
  texts: new Set(),
})

/**
 * What a walk gives: the text that is shown, and the hidden text,
 * joined the same way, so a word split by inline markup, such as
 * `pro<strong>ject</strong>`, stays one word in both. Shown text
 * between two hidden pieces splits them into separate runs.
 */
type Piece = { hidden: string; shown: string }

const RUN_BREAK = "\u0000"

const joinPieces = (
  pieces: readonly Piece[],
  separator: string,
): Piece => ({
  hidden: pieces
    .map(({ hidden }) => hidden)
    .join(separator),
  shown: pieces.map(({ shown }) => shown).join(separator),
})

/**
 * A source inside the control under `data-agent-secret` that the
 * control does not render under too. A chain that cannot be read is
 * secret.
 */
const getIsOwnSourceSecret = (
  source: Node,
  { controlChain, roots }: Exposure,
) => {
  try {
    return getComposedChain(source, roots).elements.some(
      (element) =>
        !controlChain.has(element) &&
        element.hasAttribute("data-agent-secret"),
    )
  } catch {
    return true
  }
}

/**
 * Text under `data-agent-secret` anywhere above it, the control's own
 * region included: private text, which a withheld string's echo check
 * keeps. A chain that cannot be read is secret.
 */
const getIsMarkedSecret = (
  source: Node,
  { roots }: Exposure,
) => {
  try {
    return getComposedChain(source, roots).elements.some(
      (element) =>
        element.hasAttribute("data-agent-secret"),
    )
  } catch {
    return true
  }
}

/**
 * The elements a source outside the control renders under that the
 * control does not: where a boundary between them can be. A chain
 * that cannot be read gives `null`.
 */
const listOutsideChain = (
  source: Element,
  { controlChain, roots }: Exposure,
): Element[] | null => {
  try {
    return getComposedChain(source, roots).elements.filter(
      (element) => !controlChain.has(element),
    )
  } catch {
    return null
  }
}

/**
 * Whether an own source outside the control, such as its `<label>` or
 * a part its component tracks, sits under `data-agent-secret` or
 * `data-agent-hidden` that the control is not under. A chain that
 * cannot be read crosses. Masked places are not decided here: the
 * engine decides them once every one is known (see `maskSources` on
 * `NotedName` in `marks.ts`).
 */
const getIsAcrossBoundary = (
  source: Element,
  exposure: Exposure,
) =>
  listOutsideChain(source, exposure)?.some(
    (element) =>
      element.hasAttribute("data-agent-secret") ||
      element.hasAttribute("data-agent-hidden"),
  ) ?? true

/**
 * A key of its own for each control, so whether a source is secret is
 * logged apart from whether it is exposed.
 */
const createKeys = () => {
  const keys = new WeakMap<Element, object>()

  return (control: Element) => {
    const key = keys.get(control) ?? {}

    keys.set(control, key)

    return key
  }
}

const toOwnKey = createKeys()

const toMarkedKey = createKeys()

const toBoundaryKey = createKeys()

/**
 * Whether a source with text is private, logged under its own key, so
 * the end of the read checks it again. A private one gives no text,
 * and its text joins the hidden set. Inside the control (`own`), text
 * under `data-agent-secret` the control is not under is private; in a
 * withheld string (`withheld`), text under `data-agent-secret`
 * anywhere is. Collecting hidden fragments (`nested`), text under a
 * secret mark inside the element is private, decided the same way in
 * a quiet walk: the collector checks its whole text again itself.
 */
const getIsPrivateSource = (
  source: Node,
  text: string,
  walk: Walk,
) => {
  const { exposure, sources } = walk

  // A line break gives only a separator, and is private as text is.
  if (
    walk.privacy === "none" ||
    (text.trim() === "" && !getIsBreak(source))
  ) {
    return false
  }

  if (walk.privacy === "nested") {
    return getIsOwnSourceSecret(source, exposure)
  }

  if (sources.isQuiet) {
    return false
  }

  const [check, key] =
    walk.privacy === "own"
      ? [getIsOwnSourceSecret, toOwnKey]
      : [getIsMarkedSecret, toMarkedKey]

  const isSecret = check(source, exposure)

  samplePage(
    source,
    key(exposure.control),
    isSecret,
    () => check(source, exposure) !== isSecret,
  )

  if (isSecret) {
    sources.hasPrivateText = true
  }

  return isSecret
}

/**
 * `text` when its source is shown, and a note when hidden text is
 * lost. Whether the source is exposed is logged too, apart from its
 * privacy, so the end of the read checks it again: two sources of the
 * same text that swap which one is hidden leave the name as it was.
 */
const giveIfShown = (
  source: Node,
  text: string,
  walk: Walk,
): Piece => {
  const { exposure, sources } = walk

  const isExposed = getIsSourceExposed(source, exposure)

  if (!sources.isQuiet) {
    samplePage(
      source,
      exposure.control,
      isExposed,
      () =>
        getIsSourceExposed(source, exposure) !== isExposed,
    )
  }

  if (
    isExposed &&
    !getIsPrivateSource(source, text, walk)
  ) {
    return {
      hidden: text.trim() === "" ? text : RUN_BREAK,
      shown: text,
    }
  }

  // A text node is often a slice of a longer run, such as the `8` a
  // JSX interpolation renders on its own: the run and its element's
  // joined text are kept instead (see `readContent`). An attribute's
  // value is whole, so it is kept as it is.
  if (source.nodeType === TEXT_NODE) {
    if (normalize(text) !== "") {
      walk.sources.hasHiddenText = true
    }
  } else {
    noteHidden(walk.sources, text)
  }

  return { hidden: text, shown: "" }
}

/** Hidden text was left out: the name says so, and the read keeps it. */
const noteHidden = (sources: Sources, text: string) => {
  const hidden = normalize(text)

  if (hidden !== "") {
    sources.hasHiddenText = true

    sources.hiddenTexts.push(hidden)

    if (!sources.isQuiet) {
      noteHiddenText(hidden)
    }
  }
}

/**
 * A name source's shown text. Each run of its hidden text is kept as
 * well as each piece, so a value that spells a word split by markup
 * is withheld too.
 */
const takeShown = (piece: Piece, sources: Sources) => {
  for (const run of piece.hidden.split(RUN_BREAK)) {
    noteHidden(sources, run)
  }

  return piece.shown
}

const addAttribute = (
  sources: Sources,
  element: Element,
  name: string,
) => {
  const names = sources.attributes.get(element) ?? new Set()

  names.add(name)

  sources.attributes.set(element, names)
}

const getHasText = (value: string | null) =>
  (value ?? "").trim() !== ""

const getIsBreak = (node: Node) =>
  getIsElement(node) && node.localName === "br"

/** An element's computed display, or `undefined` when it cannot be read. */
const readDisplay = (element: Element) => {
  try {
    return element.ownerDocument.defaultView?.getComputedStyle(
      element,
    ).display
  } catch {
    return undefined
  }
}

type Walk = {
  /**
   * Skipped, by identity, with all that renders under them: the named
   * control, inside one of its own labels, and the element a caller
   * excludes from a name.
   */
  excluded: readonly Element[]
  /**
   * Set when an attribute gave shown text, such as a descendant's
   * `aria-label` or an `<img>`'s `alt`: text that is not the label's
   * own.
   */
  provenance?: { hasAttributeText: boolean }
  /** The element being named, and the read's roots. */
  exposure: Exposure
  /**
   * Collecting hidden fragments, not a name: a descendant's own label
   * does not stop the walk, since the text under it is on the page too.
   */
  isEveryFragment?: boolean
  /**
   * Reading a tracked part's own text: no `aria-label` or `alt` stands
   * for an element's content, so the part's rendered text is all it
   * gives.
   */
  isTextOnly?: boolean
  /**
   * Keeping all of a private element's text: each element's own joined
   * text is kept as one piece, as its hidden runs always are.
   */
  isAllPrivate?: boolean
  /**
   * Below an element with `display: none`, which renders no box: no
   * element in it sets words apart.
   */
  isUndisplayed?: boolean
  /**
   * How a source's privacy is decided: `own` leaves out text under a
   * secret mark the control is not under; `withheld`, for a withheld
   * string, keeps text under any secret mark as hidden text and shows
   * the rest, which no output uses; `nested`, for hidden fragments,
   * keeps text under a secret mark inside the element as hidden text;
   * and `none` decides nothing, for the page's own name and private
   * fragments.
   */
  privacy: "nested" | "none" | "own" | "withheld"
  sources: Sources
}

/** An element whose content the walk reads, child by child. */
type ContentFrame = {
  /** How each child is walked. */
  childWalk: Walk
  /** What renders under the element, in order. */
  children: readonly Node[]
  depth: number
  display: string | undefined
  /** The next child to read. */
  index: number
  isUndisplayed: boolean
  /** The element's own label, which stands for its content. */
  labelled: Piece[]
  /** Each child's piece, as it is read. */
  pieces: Piece[]
  walk: Walk
}

/**
 * The key an element's own shadow root is logged under, one for each
 * set of roots a walk knows, since two walks that know different
 * closed roots can each answer truly.
 */
const ownRootKeys = new WeakMap<object, object>()

const NO_ROOTS = {}

const toOwnRootKey = (roots: ShadowRoots) => {
  const known = ownRootKeys.get(roots ?? NO_ROOTS)

  if (known) {
    return known
  }

  const key = {}

  ownRootKeys.set(roots ?? NO_ROOTS, key)

  return key
}

/**
 * An element's own `aria-label` or `title`, logged as a source, or
 * `""` for an HTML slot: a slot has no role, so no name of its own, on
 * any path that names it; what it renders is its text.
 */
const readOwnAttribute = (
  sources: Sources,
  element: Element,
  name: "aria-label" | "title",
) => {
  if (getIsHtmlSlot(element)) {
    return ""
  }

  addAttribute(sources, element, name)

  return element.getAttribute(name) ?? ""
}

/**
 * The first half of reading a node: a text node, an element whose
 * content gives nothing, or a line break is a piece now; any other
 * element is a frame whose children are read next.
 */
const enterContent = (
  node: Node,
  walk: Walk,
  isRoot: boolean,
  depth: number,
): ContentFrame | Piece => {
  // An excluded element gives nothing, before anything else is
  // decided, so a limit below it never makes the name hidden.
  if (getIsElement(node) && walk.excluded.includes(node)) {
    return { hidden: "", shown: "" }
  }

  // Deeper than the limit: this branch alone gives nothing, and the
  // name counts as hidden. Its siblings are still read, and no text of
  // it is kept, so nothing else is withheld for it.
  if (depth > DEPTH_LIMIT) {
    walk.sources.hasHiddenText = true

    return { hidden: "", shown: "" }
  }

  if (node.nodeType === TEXT_NODE) {
    walk.sources.texts.add(node as Text)

    return giveIfShown(node, node.nodeValue ?? "", walk)
  }

  if (
    !getIsElement(node) ||
    SKIPPED_ELEMENTS.has(node.localName) ||
    // An SVG `<desc>` describes its element, and names nothing, unless
    // a name points at it.
    (!isRoot && getIsSvgDescription(node))
  ) {
    return { hidden: "", shown: "" }
  }

  // A line break sets words apart, as it does on the page: only when
  // it is itself shown and not private, by the tests a text node
  // passes, and logged for the end of the read as any source is.
  if (getIsBreak(node)) {
    return giveIfShown(node, " ", walk)
  }

  // A descendant's own label stands for its content. A slot has no
  // role, so it has no label of its own: what it renders is its text.
  const ownLabel =
    isRoot || walk.isTextOnly || getIsHtmlSlot(node)
      ? null
      : getHasText(node.getAttribute("aria-label"))
        ? "aria-label"
        : node.localName === "img" &&
            getHasText(node.getAttribute("alt"))
          ? "alt"
          : null

  // While collecting fragments, the walk goes on below a label too:
  // the text under it is on the page.
  const labelled: Piece[] = []

  if (ownLabel) {
    addAttribute(walk.sources, node, ownLabel)

    const piece = giveIfShown(
      node,
      ` ${node.getAttribute(ownLabel) ?? ""} `,
      walk,
    )

    if (walk.provenance && piece.shown.trim() !== "") {
      walk.provenance.hasAttributeText = true
    }

    // The label stands for the content in a name, shown or hidden, but
    // the content is read as well, below: hidden text under a shown
    // label is on the page too, and is kept.
    labelled.push(piece)
  }

  const display = readDisplay(node)

  // An element that is not displayed renders no box, and nothing below
  // it does: none of it sets words apart, as Chromium's name does not.
  // Its hidden text is still kept.
  const isUndisplayed =
    walk.isUndisplayed === true ||
    (!isRoot && display === "none")

  const childWalk =
    isUndisplayed && walk.isUndisplayed !== true
      ? { ...walk, isUndisplayed: true }
      : walk

  const root = getOwnRoot(node, walk.exposure.roots)

  // Which tree the element renders is checked again at the end of the
  // read: a shadow root attached to it during the read renders other
  // content, so the read runs again.
  samplePage(
    node,
    toOwnRootKey(walk.exposure.roots),
    root,
    () => getOwnRoot(node, walk.exposure.roots) !== root,
  )

  // A slot in a shadow tree renders its assigned nodes, one level, or
  // its fallback when none is assigned. A slot among them is read in
  // turn, as an element: it is skipped when excluded, before anything
  // it forwards is read; its display sets words apart; and its marks
  // are in the chain of each node it forwards (see `withAncestorRoots`).
  const assigned = getIsShadowSlot(node)
    ? node.assignedNodes()
    : []

  return {
    childWalk,
    // What renders: a shadow root's tree, a slot's assigned nodes or
    // its fallback, or the children.
    children:
      assigned.length > 0
        ? assigned
        : Array.from((root ?? node).childNodes),
    depth,
    display,
    index: 0,
    isUndisplayed,
    labelled,
    pieces: [],
    walk,
  }
}

/** The second half of reading an element, once each child is read. */
const leaveContent = ({
  display,
  isUndisplayed,
  labelled,
  pieces,
  walk,
}: ContentFrame): Piece => {
  const content = joinPieces(pieces, "")

  // A labelled element's attribute and its rendered text are two
  // phrases, and the page can repeat either: each is kept on its own,
  // as well as the two joined. In a name, the label alone gives text.
  if (labelled.length > 0) {
    for (const run of content.hidden.split(RUN_BREAK)) {
      noteHidden(walk.sources, run)
    }

    if (!walk.isEveryFragment) {
      const [piece = { hidden: "", shown: "" }] = labelled

      return piece
    }
  }

  const { hidden, shown } = joinPieces(
    [...labelled, content],
    "",
  )

  // Each element's own joined text is one piece: adjacent text nodes
  // in it are one run, so a bold fragment the page repeats on its own
  // is kept, and a bare slice of a longer run never is.
  for (const run of hidden.split(RUN_BREAK)) {
    noteHidden(walk.sources, run)
  }

  if (walk.isAllPrivate) {
    noteHidden(walk.sources, shown)
  }

  // An element that is not inline sets its text apart by its computed
  // display, whether or not it gives text, as Chromium's name does: a
  // flex item that holds only a hidden line break still parts the words
  // around it. One that is not displayed sets nothing apart.
  if (display === undefined || display === "inline") {
    return { hidden, shown }
  }

  return {
    hidden: ` ${hidden} `,
    shown: isUndisplayed ? shown : ` ${shown} `,
  }
}

/**
 * The shown text of a node's rendered content. Pieces join as they
 * render: an element that is not inline is set apart by spaces, as a
 * browser's name computation does. The walk keeps its own stack, in
 * the order a recursive walk would read and log each node, so no
 * depth of content exhausts the call stack; `DEPTH_LIMIT` bounds it.
 */
const readContent = (
  node: Node,
  walk: Walk,
  isRoot: boolean,
  depth: number,
): Piece => {
  const first = enterContent(node, walk, isRoot, depth)

  if (!("children" in first)) {
    return first
  }

  const stack: ContentFrame[] = [first]

  for (;;) {
    const frame = stack.at(-1)

    if (!frame) {
      throw new Error("The content walk lost its frame.")
    }

    const child = frame.children[frame.index]

    if (child !== undefined) {
      frame.index += 1

      const entered = enterContent(
        child,
        frame.childWalk,
        false,
        frame.depth + 1,
      )

      if ("children" in entered) {
        stack.push(entered)
      } else {
        frame.pieces.push(entered)
      }

      continue
    }

    stack.pop()

    const piece = leaveContent(frame)

    const parent = stack.at(-1)

    if (!parent) {
      return piece
    }

    parent.pieces.push(piece)
  }
}

const normalize = (text: string) =>
  text.replace(/\s+/g, " ").trim()

/** The element an id names, in the named element's own tree. */
const findById = (element: Element, id: string) => {
  const root = element.getRootNode() as {
    getElementById?: (id: string) => Element | null
  }

  return root.getElementById?.(id) ?? null
}

/** What one name computation reads. */
type Naming = {
  /**
   * The registered control the text belongs to, when it is not the
   * element named, as for a part: exposure and privacy are decided
   * from it, as for the control's own name.
   */
  control?: Element
  element: Element
  /**
   * An element inside `element` that the name leaves out whole, by
   * identity: no source in it or under it is read, so none of its text
   * is shown, counts as hidden, or is checked again at the end of the
   * read.
   */
  excluded?: Element
  /** The label elements the element's own component tracks for it. */
  labelParts: readonly Element[]
  roots: ShadowRoots
}

const listLabels = (element: Element) =>
  Array.from(
    (element as { labels?: ArrayLike<Element> | null })
      .labels ?? [],
  )

/**
 * Whether `node` is the element or inside it, in the composed tree. A
 * chain that cannot be read is outside.
 */
const getIsInside = (
  node: Element,
  element: Element,
  roots: ShadowRoots,
) => {
  if (node === element) {
    return true
  }

  try {
    return getComposedChain(node, roots).elements.includes(
      element,
    )
  } catch {
    return false
  }
}

/**
 * The name, or `""` for a control that cannot be named, whatever names
 * it from outside. Every source is walked either way: a hidden name
 * adds all of its text to the hidden set, so a value that spells it is
 * withheld, and the end of the read checks each source again.
 */
const computeName = (
  naming: Naming,
  sources: Sources,
): Named => {
  const named = walkName(naming, sources)

  if (getIsControlNameable(naming.element, naming.roots)) {
    return named
  }

  // The text the name would have shown is hidden too.
  noteHidden(sources, named.text)

  noteEachSource(naming, sources)

  sources.hasHiddenText = true

  return { ...named, isFromLabels: false, text: "" }
}

/**
 * Whether an `aria-labelledby` target is one of the element's own
 * sources: the element itself, inside it, one of its `<label>`
 * elements, or a label part its component tracks. Decided by identity
 * alone. Every other target is borrowed.
 */
const getIsOwnTarget = (
  target: Element,
  { element, labelParts, roots }: Naming,
) =>
  labelParts.includes(target) ||
  listLabels(element).includes(target) ||
  getIsInside(target, element, roots)

/**
 * Whether `source` is the excluded element or under it, in the composed
 * tree: a source the name never reads.
 */
const getIsExcluded = (
  source: Element,
  { excluded, roots }: Naming,
) =>
  excluded !== undefined &&
  getIsInside(source, excluded, roots)

/**
 * The elements the element's `aria-labelledby` names, in order, but
 * none in the excluded element, which are never read.
 */
const listTargets = (naming: Naming) =>
  (naming.element.getAttribute("aria-labelledby") ?? "")
    .split(/\s+/)
    .filter((id) => id !== "")
    .flatMap((id) => {
      const target = findById(naming.element, id)

      return target && !getIsExcluded(target, naming)
        ? [target]
        : []
    })

/** The element's `<label>` elements, but none in the excluded element. */
const listOwnLabels = (naming: Naming) =>
  listLabels(naming.element).filter(
    (label) => !getIsExcluded(label, naming),
  )

/** A target's text: its `aria-label`, or else its content. */
const readTarget = (target: Element, walk: Walk): Piece => {
  walk.sources.elements.add(target)

  const ownLabel = readOwnAttribute(
    walk.sources,
    target,
    "aria-label",
  ).trim()

  return ownLabel
    ? giveIfShown(target, ownLabel, walk)
    : readContent(target, walk, true, 0)
}

/**
 * Each source a control's name could come from, as its own hidden
 * piece, for a control that cannot be named. The joined name alone
 * misses a value that repeats one source, such as one of two
 * `aria-labelledby` targets, or one the name never reached, such as
 * an `aria-label` that `aria-labelledby` overrides. Each source's
 * hidden runs are kept too. A backstop, as every hidden-text check
 * is: hiding a name only ever adds to what a value must not spell, so
 * no source's privacy is decided.
 */
const noteEachSource = (
  naming: Naming,
  sources: Sources,
) => {
  const { control, element, excluded, roots } = naming

  const walk: Walk = {
    excluded: excluded ? [excluded] : [],
    exposure: createExposure(control ?? element, roots),
    privacy: "none",
    sources,
  }

  const note = (piece: Piece) => {
    noteHidden(sources, piece.shown)

    takeShown(piece, sources)
  }

  for (const target of listTargets(naming)) {
    note(readTarget(target, walk))
  }

  note(
    giveIfShown(
      element,
      readOwnAttribute(sources, element, "aria-label"),
      walk,
    ),
  )

  for (const label of listOwnLabels(naming)) {
    sources.elements.add(label)

    note(
      readContent(
        label,
        { ...walk, excluded: [...walk.excluded, element] },
        true,
        0,
      ),
    )
  }

  note(readContent(element, walk, true, 0))

  note(
    giveIfShown(
      element,
      readOwnAttribute(sources, element, "title"),
      walk,
    ),
  )
}

/**
 * A name; whether its text came from the element's `<label>` elements
 * alone, which name it as an author's own label does; whether it is
 * withheld whole; and the elements between each own source outside
 * the element and the element's chain (see `NotedName` in `marks.ts`).
 */
type Named = {
  isFromLabels: boolean
  isWithheld: boolean
  maskSources: readonly Element[]
  text: string
}

/**
 * A withheld string: none of it is shown. Only its private pieces,
 * hidden text and text under `data-agent-secret`, which the walk that
 * read them kept apart, join the hidden set. Plain text it would have
 * borrowed is simply not used, so it blanks nothing else.
 */
const withhold = (
  pieces: readonly Piece[],
  sources: Sources,
): Named => {
  for (const piece of [
    joinPieces(pieces, " "),
    ...pieces,
  ]) {
    takeShown(piece, sources)
  }

  // A withheld choice is a hidden one, and the page's name differs.
  sources.hasHiddenText = true

  sources.hasPrivateText = true

  return {
    isFromLabels: false,
    isWithheld: true,
    maskSources: [],
    text: "",
  }
}

/**
 * The name built from shown sources, recording every source it read.
 * Building the page's own name (`isQuiet`), it reads every source and
 * withholds nothing.
 */
const walkName = (
  naming: Naming,
  sources: Sources,
): Named => {
  const { control, element, roots } = naming

  const exposure = createExposure(control ?? element, roots)

  const walk: Walk = {
    excluded: naming.excluded ? [naming.excluded] : [],
    exposure,
    privacy: sources.isQuiet ? "none" : "own",
    sources,
  }

  // A withheld string's sources keep only their private text.
  const withheldWalk: Walk = {
    ...walk,
    privacy: "withheld",
  }

  const isChecked = !sources.isQuiet

  // The elements between each own source outside the element and the
  // element's chain, for the engine's mask check.
  const maskSources: Element[] = []

  // A part outside its control, such as a field's description beside
  // its input.
  if (control && !getIsInside(element, control, roots)) {
    maskSources.push(
      ...(listOutsideChain(element, exposure) ?? []),
    )
  }

  const noteOutside = (source: Element) => {
    if (!getIsInside(source, element, roots)) {
      maskSources.push(
        ...(listOutsideChain(source, exposure) ?? []),
      )
    }
  }

  // An own source outside the element in a region it is not in.
  const getIsAcross = (source: Element) =>
    !getIsInside(source, element, roots) &&
    getIsAcrossBoundary(source, exposure)

  // What the element renders is on the page whatever names it: when
  // another source names it, its content's hidden text is still kept,
  // as when its content names it. An element with nothing rendered
  // inside it, such as an input, is not walked.
  const keepContent = () => {
    if (
      element.firstChild !== null ||
      getOwnRoot(element, roots) !== null
    ) {
      takeShown(
        readContent(element, walk, true, 0),
        sources,
      )
    }
  }

  addAttribute(sources, element, "aria-labelledby")

  const targets = listTargets(naming)

  if (targets.length > 0) {
    if (
      isChecked &&
      targets.some(
        (target) =>
          !getIsOwnTarget(target, naming) ||
          getIsAcross(target),
      )
    ) {
      keepContent()

      return withhold(
        targets.map((target) =>
          readTarget(target, withheldWalk),
        ),
        sources,
      )
    }

    const byTarget = normalize(
      takeShown(
        joinPieces(
          targets.map((target) => readTarget(target, walk)),
          " ",
        ),
        sources,
      ),
    )

    if (byTarget) {
      targets.forEach(noteOutside)

      keepContent()

      return {
        isFromLabels: false,
        isWithheld: false,
        maskSources,
        text: byTarget,
      }
    }
  }

  // The control's own label is a source like any other: a control in
  // a hidden region, or one no slot renders, gives no name.
  const ariaLabel = normalize(
    takeShown(
      giveIfShown(
        element,
        readOwnAttribute(sources, element, "aria-label"),
        walk,
      ),
      sources,
    ),
  )

  if (ariaLabel) {
    keepContent()

    return {
      isFromLabels: false,
      isWithheld: false,
      maskSources,
      text: ariaLabel,
    }
  }

  const labels = listOwnLabels(naming)

  if (labels.length > 0) {
    const provenance = { hasAttributeText: false }

    const readLabels = (labelWalk: Walk) =>
      labels.map((label) => {
        sources.elements.add(label)

        return readContent(
          label,
          {
            ...labelWalk,
            excluded: [...labelWalk.excluded, element],
            provenance,
          },
          true,
          0,
        )
      })

    if (isChecked && labels.some(getIsAcross)) {
      keepContent()

      return withhold(readLabels(withheldWalk), sources)
    }

    const byLabel = normalize(
      takeShown(joinPieces(readLabels(walk), " "), sources),
    )

    if (byLabel) {
      labels.forEach(noteOutside)

      keepContent()

      // Only the labels' own text is the author's: a descendant's
      // `aria-label` can say anything, such as what was typed.
      return {
        isFromLabels: !provenance.hasAttributeText,
        isWithheld: false,
        maskSources,
        text: byLabel,
      }
    }
  }

  const byContent = normalize(
    takeShown(readContent(element, walk, true, 0), sources),
  )

  // Last, the element's own `title`, as Chromium's name falls back to
  // it: a control whose content is all hidden keeps a name.
  return {
    isFromLabels: false,
    isWithheld: false,
    maskSources,
    text: byContent || readTitle(element, walk),
  }
}

/** An element's own `title`, when it is shown, logged as a source. */
const readTitle = (element: Element, walk: Walk) => {
  const title = readOwnAttribute(
    walk.sources,
    element,
    "title",
  )

  return getHasText(title)
    ? normalize(
        takeShown(
          giveIfShown(element, title, walk),
          walk.sources,
        ),
      )
    : ""
}

const getIsConnected = (node: Node) => node.isConnected

const getIsSameElements = (
  one: readonly Element[],
  other: readonly Element[],
) =>
  one.length === other.length &&
  one.every((element, index) => element === other[index])

/**
 * The keys a name is logged under: a control's own name, read with its
 * label parts, apart from the same element's name read without them,
 * and a part's text, read for its control, apart from both. The page's
 * form of each has a key of its own.
 */
const toPartKey = createKeys()

const toPartPageKey = createKeys()

/** A name read without one element, kept apart from the element's own. */
const toExcludedKey = createKeys()

const toExcludedPageKey = createKeys()

const toVariants = ({
  control,
  excluded,
  labelParts,
}: Naming) =>
  control
    ? {
        name: toPartKey(control),
        page: toPartPageKey(control),
      }
    : excluded
      ? {
          name: toExcludedKey(excluded),
          page: toExcludedPageKey(excluded),
        }
      : labelParts.length > 0
        ? { name: "controlName", page: "controlPageName" }
        : { name: "name", page: "pageName" }

/**
 * Logs a name and every source it was built from, so the end of the
 * read checks each one again from the DOM. The page's form, which only
 * `canRead` sees, is logged and checked again too, with its sources.
 */
const sampleName = (
  naming: Naming,
  name: AgentName,
  { isFromLabels, isWithheld, maskSources }: Named,
  sources: Sources,
  page: { sources: Sources; text: string } | null,
) => {
  const hiddenTexts = sources.hiddenTexts.join(RUN_BREAK)

  const variants = toVariants(naming)

  // The hidden text is compared too: a callback can hide more text in
  // a shadow root, which the document's observer cannot see, and a
  // value that spells it must then be withheld. So is where the name
  // came from, which decides how the read checks it.
  samplePage(
    naming.element,
    variants.name,
    `${isFromLabels}:${isWithheld}:${name.hasHiddenText}:${name.text}:${hiddenTexts}`,
    () => {
      const again = createSources()

      const named = computeName(naming, again)

      return (
        named.text !== name.text ||
        named.isFromLabels !== isFromLabels ||
        named.isWithheld !== isWithheld ||
        !getIsSameElements(
          named.maskSources,
          maskSources,
        ) ||
        again.hasHiddenText !== name.hasHiddenText ||
        again.hiddenTexts.join(RUN_BREAK) !== hiddenTexts
      )
    },
  )

  sampleSources(sources)

  if (page) {
    samplePage(
      naming.element,
      variants.page,
      page.text,
      () =>
        computeName(naming, createSources(true)).text !==
        page.text,
    )

    sampleSources(page.sources)
  }
}

/**
 * Logs every source a walk read, so the end of the read checks each
 * one again from the DOM alone: each text, each attribute that gave
 * text, and each element the walk depends on.
 */
const sampleSources = (sources: Sources) => {
  for (const text of sources.texts) {
    const value = text.nodeValue

    const isConnected = getIsConnected(text)

    samplePage(
      text,
      "text",
      value,
      () =>
        getIsConnected(text) !== isConnected ||
        text.nodeValue !== value,
    )
  }

  for (const [source, names] of sources.attributes) {
    const isConnected = getIsConnected(source)

    for (const attribute of names) {
      const value = source.getAttribute(attribute)

      samplePage(
        source,
        attribute,
        value,
        () =>
          getIsConnected(source) !== isConnected ||
          source.getAttribute(attribute) !== value,
      )
    }
  }

  for (const source of sources.elements) {
    const isConnected = getIsConnected(source)

    samplePage(
      source,
      "isConnected",
      isConnected,
      () => getIsConnected(source) !== isConnected,
    )
  }
}

/**
 * A name, logged and noted for the engine: whether it is its author's
 * label, whether it is withheld, its mask sources, and the name as the
 * page gives it, built again only when it differs, from sources that
 * are logged too.
 */
const readName = (naming: Naming): AgentName => {
  const sources = createSources()

  const named = computeName(naming, sources)

  const name = {
    hasHiddenText: sources.hasHiddenText,
    text: named.text,
  }

  const pageSources = createSources(true)

  const page = sources.hasPrivateText
    ? {
        sources: pageSources,
        text: computeName(naming, pageSources).text,
      }
    : null

  sampleName(naming, name, named, sources, page)

  noteName({
    element: naming.element,
    isFromLabels: named.isFromLabels && named.text !== "",
    isWithheld: named.isWithheld,
    maskSources: named.maskSources,
    pageText: page ? page.text : named.text,
    text: named.text,
  })

  return name
}

/** The key `readRootsFor` logs each element's roots under. */
const ANCESTOR_ROOTS = {}

/**
 * The roots a read of `elements` uses: the read's own, and each shadow
 * root above every element, closed ones included. Each element's roots
 * are logged, so the end of the read checks that it sits in the same
 * ones: an element moved into another closed root during the read is
 * read again, with that root's slots and marks, and never judged by
 * the roots it left.
 */
const readRootsFor = (...elements: readonly Element[]) => {
  for (const element of elements) {
    const key = toRootsKey(listAncestorRoots(element))

    samplePage(
      element,
      ANCESTOR_ROOTS,
      key,
      () => toRootsKey(listAncestorRoots(element)) !== key,
    )
  }

  return withAncestorRoots(getReadRoots(), ...elements)
}

const getIsDomElement = (
  value: unknown,
): value is Element =>
  getIsNode(value) && getIsElement(value)

/**
 * The element's name, as an agent may see it: built from its own
 * shown sources only, with whitespace collapsed, and whether hidden
 * text was left out. Anything that is not a DOM element has no name,
 * and counts as hidden. Inside a read, it uses the read's closed roots,
 * logs every source, and the read checks each one again at its end.
 * `excluding`, a DOM element strictly inside `element` in the composed
 * tree, is left out of it whole: no source that is it or under it is
 * read, whether the name reaches it through `element`'s content, an
 * `aria-labelledby` target, or a `<label>`. Anything else excludes
 * nothing, so the name is read as without it.
 */
export const readNameFromDom = (
  element: Element,
  excluding?: Element,
): AgentName => {
  if (!getIsDomElement(element)) {
    return UNKNOWN_NAME
  }

  const roots = readRootsFor(element)

  const isExcluding =
    excluding !== undefined &&
    getIsDomElement(excluding) &&
    excluding !== element &&
    getIsInside(excluding, element, roots)

  return readName({
    element,
    ...(isExcluding ? { excluded: excluding } : {}),
    labelParts: [],
    roots,
  })
}

/**
 * A control's own text, for a control the seam tracks: its name, read
 * with the label parts its component tracks as its own sources, or
 * one of its parts' text, such as its description, with its marks
 * decided from the control, as the control's own name's are. A part
 * that is itself under `data-agent-secret` or `data-agent-hidden` the
 * control is not under gives nothing, and all of its text is private.
 */
export const readControlText = (
  control: Element,
  source: Element,
  labelParts: readonly Element[],
): AgentName => {
  if (
    !getIsDomElement(control) ||
    !getIsDomElement(source)
  ) {
    return UNKNOWN_NAME
  }

  const roots = readRootsFor(control, source)

  if (source === control) {
    return readName({
      element: control,
      labelParts: labelParts.filter(getIsDomElement),
      roots,
    })
  }

  return readPart(control, source, roots)
}

/**
 * A tracked part's own rendered text, for its control: never a name.
 * No `aria-labelledby`, `aria-label`, `<label>`, or `alt` on the part
 * or inside it is followed, so what a person reads in the part is all
 * it gives. Its marks are decided from the control, as a label part's
 * are: a part under `data-agent-secret` or `data-agent-hidden` the
 * control is not under gives nothing, and all of its text is kept
 * private; marked or hidden text inside it is left out and kept. Its
 * place outside the control is noted for the engine's mask check, and
 * every source is checked again when the read ends.
 */
const readPart = (
  control: Element,
  part: Element,
  roots: ShadowRoots,
): AgentName => {
  const exposure = createExposure(control, roots)

  const getIsAcross = () =>
    getIsAcrossBoundary(part, exposure)

  const isAcross = getIsAcross()

  samplePage(
    part,
    toBoundaryKey(control),
    isAcross,
    () => getIsAcross() !== isAcross,
  )

  if (isAcross) {
    // All of the part's text, each piece and each run, is private.
    notePrivateFragments(part)

    return UNKNOWN_NAME
  }

  const read = (sources: Sources) => {
    const piece = readContent(
      part,
      {
        excluded: [],
        exposure,
        isTextOnly: true,
        privacy: "own",
        sources,
      },
      true,
      0,
    )

    return normalize(takeShown(piece, sources))
  }

  // Where the part sits outside its control, for the engine's mask
  // check.
  const listMaskSources = () =>
    getIsInside(part, control, roots)
      ? []
      : (listOutsideChain(part, exposure) ?? [])

  const sources = createSources()

  const text = read(sources)

  const hiddenTexts = sources.hiddenTexts.join(RUN_BREAK)

  const maskSources = listMaskSources()

  // The chain is compared too: a part a callback moves into a masked
  // place inside a shadow root, which the document's observer cannot
  // see, must not keep the chain it was read with.
  samplePage(
    part,
    toPartKey(control),
    `${sources.hasHiddenText}:${text}:${hiddenTexts}`,
    () => {
      const again = createSources()

      return (
        read(again) !== text ||
        again.hasHiddenText !== sources.hasHiddenText ||
        again.hiddenTexts.join(RUN_BREAK) !== hiddenTexts ||
        !getIsSameElements(listMaskSources(), maskSources)
      )
    },
  )

  sampleSources(sources)

  noteName({
    element: part,
    isFromLabels: false,
    isWithheld: false,
    maskSources,
    pageText: text,
    text,
  })

  return { hasHiddenText: sources.hasHiddenText, text }
}

/** All the text inside `element`, and its hidden runs, kept hidden. */
const collectFragments = (
  element: Element,
  roots: ShadowRoots,
  sources: Sources,
  isAll: boolean,
) => {
  const piece = readContent(
    element,
    {
      excluded: [],
      exposure: createExposure(element, roots),
      isAllPrivate: isAll,
      isEveryFragment: true,
      // A part's private text is what it renders, read as the part is
      // read for output: no `aria-label` or `alt` stands for its
      // content.
      isTextOnly: isAll,
      // Hidden text is kept, and text under a secret mark inside the
      // element is too. With `isAll`, all of it is kept anyway.
      privacy: isAll ? "none" : "nested",
      sources,
    },
    true,
    0,
  )

  // All of it: the whole joined text, and, through the walk, each
  // element's own joined text.
  if (isAll) {
    noteHidden(sources, piece.shown)
  }

  takeShown(piece, sources)

  return sources.hiddenTexts.join(RUN_BREAK)
}

/**
 * Keeps text inside `element`, each piece and each run, for the rest of
 * the read, with no name built and no page callback called: its hidden
 * text, or with `isAll`, all of it. A value or any other free text
 * elsewhere that spells it is then withheld. Inside a read, it logs
 * every source, and the read checks each one again at its end.
 * Anything that is not a DOM element gives nothing.
 */
const keepFragments = (
  element: unknown,
  isAll: boolean,
) => {
  if (!getIsDomElement(element)) {
    return
  }

  const roots = readRootsFor(element)

  const sources = createSources()

  const hiddenTexts = collectFragments(
    element,
    roots,
    sources,
    isAll,
  )

  samplePage(
    element,
    isAll ? "privateFragments" : "hiddenFragments",
    hiddenTexts,
    () =>
      collectFragments(
        element,
        roots,
        createSources(true),
        isAll,
      ) !== hiddenTexts,
  )

  sampleSources(sources)
}

/**
 * Keeps the hidden text inside `element`. For a DOM source the engine
 * knows but whose names no output reads: a secret entry's element,
 * whose choices are never read, and a masked place's element, whose
 * label is never read under the default policy. A backstop: a name
 * read from outside both elements is not covered.
 */
export const noteHiddenFragments = (element: unknown) => {
  keepFragments(element, false)
}

/**
 * Keeps all of the text inside `element` as private: for a secret
 * entry's tracked description and error, whose text is never read.
 */
export const notePrivateFragments = (element: unknown) => {
  keepFragments(element, true)
}

/** Makes the seam's `readAgentName` read names. Idempotent. */
export const installAgentNames = () => {
  installNameReader(readNameFromDom)

  installControlTextReader(readControlText)
}
