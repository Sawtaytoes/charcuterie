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
 * `noteName`), it never falls to another source, and all of the text
 * it would have shown joins the hidden set. Whether the borrowed text
 * is private is never asked, so no name waits on what the read finds
 * later, such as another control's label parts: another control's
 * read of an element sees none of them, so it is withheld. The page's
 * own name, which only `canRead` sees, still reads every target.
 * Phase 6 may let an app opt in to borrowing.
 *
 * **An own source outside the element must not cross a boundary.**
 * When its `<label>` or a label part sits under `data-agent-secret` or
 * `data-agent-hidden`, or inside a masked place (see `noteMaskedPlace`
 * in `marks.ts`), that the element is not under too, the whole name is
 * withheld the same way. A part a control's description or error
 * comes from is held to the same rule, and gives nothing.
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
 * marks. At the end, each name is built again from the DOM and the
 * read's masked places, and each source is read again. A source that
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
  getIsNode,
  getIsSourceExposed,
  getOwnRoot,
} from "./composedTree.ts"
import {
  getMaskedPlaceCheck,
  getReadRoots,
  noteHiddenText,
  noteName,
  samplePage,
} from "./marks.ts"
import type { AgentName } from "./nameReader.ts"
import {
  installControlTextReader,
  installNameReader,
} from "./nameReader.ts"

const TEXT_NODE = 3

/** Far deeper than any page; a guard against a loop. */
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

/** Whether an element is a masked place's: see `noteMaskedPlace`. */
type MaskCheck = (element: Element) => boolean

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
 * Whether an own source outside the control, such as its `<label>` or
 * a part its component tracks, sits in a region the control is not
 * in: under `data-agent-secret` or `data-agent-hidden`, or inside a
 * masked place. A chain that cannot be read crosses.
 */
const getIsAcrossBoundary = (
  source: Element,
  { controlChain, roots }: Exposure,
  getIsMasked: MaskCheck,
) => {
  try {
    return getComposedChain(source, roots).elements.some(
      (element) =>
        !controlChain.has(element) &&
        (element.hasAttribute("data-agent-secret") ||
          element.hasAttribute("data-agent-hidden") ||
          getIsMasked(element)),
    )
  } catch {
    return true
  }
}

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

const toBoundaryKey = createKeys()

/**
 * Whether a source with text inside the control is secret, logged
 * under its own key, so the end of the read checks it again. A secret
 * one gives no text.
 */
const getIsPrivateSource = (
  source: Node,
  text: string,
  walk: Walk,
) => {
  const { exposure, sources } = walk

  if (
    sources.isQuiet ||
    walk.privacy === "none" ||
    text.trim() === ""
  ) {
    return false
  }

  const isSecret = getIsOwnSourceSecret(source, exposure)

  samplePage(
    source,
    toOwnKey(exposure.control),
    isSecret,
    () =>
      getIsOwnSourceSecret(source, exposure) !== isSecret,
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

  noteHidden(walk.sources, text)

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

const getIsInline = (element: Element) => {
  try {
    const display =
      element.ownerDocument.defaultView?.getComputedStyle(
        element,
      ).display

    return display === undefined || display === "inline"
  } catch {
    return true
  }
}

type Walk = {
  /** Skipped: the named control, inside one of its own labels. */
  excluded: Element | null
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
   * How a source's privacy is decided: `own` leaves out text under a
   * secret mark the control is not under, and `none` decides nothing,
   * for the page's own name, a withheld name's hidden text, and hidden
   * fragments.
   */
  privacy: "none" | "own"
  sources: Sources
}

/**
 * The shown text of a node's rendered content. Pieces join as they
 * render: an element that is not inline is set apart by spaces, as a
 * browser's name computation does.
 */
const readContent = (
  node: Node,
  walk: Walk,
  isRoot: boolean,
  depth: number,
): Piece => {
  if (depth > DEPTH_LIMIT) {
    return { hidden: "", shown: "" }
  }

  if (node.nodeType === TEXT_NODE) {
    walk.sources.texts.add(node as Text)

    return giveIfShown(node, node.nodeValue ?? "", walk)
  }

  if (
    !getIsElement(node) ||
    node === walk.excluded ||
    SKIPPED_ELEMENTS.has(node.localName)
  ) {
    return { hidden: "", shown: "" }
  }

  // A descendant's own label stands for its content.
  const ownLabel = isRoot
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

    if (!walk.isEveryFragment) {
      return piece
    }

    labelled.push(piece)
  }

  const root = getOwnRoot(node, walk.exposure.roots)

  const assigned =
    node.localName === "slot"
      ? (node as HTMLSlotElement).assignedNodes({
          flatten: true,
        })
      : []

  // What renders: a shadow root's tree, a slot's assigned nodes or
  // its fallback, or the children.
  const children =
    assigned.length > 0
      ? assigned
      : Array.from((root ?? node).childNodes)

  const { hidden, shown } = joinPieces(
    [
      ...labelled,
      ...children.map((child) =>
        readContent(child, walk, false, depth + 1),
      ),
    ],
    "",
  )

  return getIsInline(node)
    ? { hidden, shown }
    : { hidden: ` ${hidden} `, shown: ` ${shown} ` }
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
  element: Element
  /** Whether an element is a masked place's, as the read knows it. */
  getIsMasked: MaskCheck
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

/** The elements the element's `aria-labelledby` names, in order. */
const listTargets = (element: Element) =>
  (element.getAttribute("aria-labelledby") ?? "")
    .split(/\s+/)
    .filter((id) => id !== "")
    .flatMap((id) => {
      const target = findById(element, id)

      return target ? [target] : []
    })

/** A target's text: its `aria-label`, or else its content. */
const readTarget = (target: Element, walk: Walk): Piece => {
  walk.sources.elements.add(target)

  addAttribute(walk.sources, target, "aria-label")

  const ownLabel = (
    target.getAttribute("aria-label") ?? ""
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
  { element, roots }: Naming,
  sources: Sources,
) => {
  const walk: Walk = {
    excluded: null,
    exposure: createExposure(element, roots),
    privacy: "none",
    sources,
  }

  const note = (piece: Piece) => {
    noteHidden(sources, piece.shown)

    takeShown(piece, sources)
  }

  for (const target of listTargets(element)) {
    note(readTarget(target, walk))
  }

  addAttribute(sources, element, "aria-label")

  note(
    giveIfShown(
      element,
      element.getAttribute("aria-label") ?? "",
      walk,
    ),
  )

  for (const label of listLabels(element)) {
    sources.elements.add(label)

    note(
      readContent(
        label,
        { ...walk, excluded: element },
        true,
        0,
      ),
    )
  }

  note(readContent(element, walk, true, 0))
}

/**
 * A name; whether its text came from the element's `<label>` elements
 * alone, which name it as an author's own label does; and whether it
 * is withheld whole.
 */
type Named = {
  isFromLabels: boolean
  isWithheld: boolean
  text: string
}

/**
 * A withheld name: every piece of text its sources would have given,
 * and the name they would have made, joins the hidden set, and none of
 * it is shown.
 */
const withhold = (
  pieces: readonly Piece[],
  sources: Sources,
): Named => {
  for (const piece of [
    joinPieces(pieces, " "),
    ...pieces,
  ]) {
    noteHidden(sources, piece.shown)

    takeShown(piece, sources)
  }

  // A withheld choice is a hidden one, and the page's name differs.
  sources.hasHiddenText = true

  sources.hasPrivateText = true

  return { isFromLabels: false, isWithheld: true, text: "" }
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
  const { element, getIsMasked, roots } = naming

  const exposure = createExposure(element, roots)

  const walk: Walk = {
    excluded: null,
    exposure,
    privacy: sources.isQuiet ? "none" : "own",
    sources,
  }

  // A withheld name's sources are read whole, so all of their text
  // joins the hidden set.
  const wholeWalk: Walk = { ...walk, privacy: "none" }

  const isChecked = !sources.isQuiet

  // An own source outside the element in a region it is not in.
  const getIsAcross = (source: Element) =>
    !getIsInside(source, element, roots) &&
    getIsAcrossBoundary(source, exposure, getIsMasked)

  addAttribute(sources, element, "aria-labelledby")

  const targets = listTargets(element)

  if (targets.length > 0) {
    if (
      isChecked &&
      targets.some(
        (target) =>
          !getIsOwnTarget(target, naming) ||
          getIsAcross(target),
      )
    ) {
      return withhold(
        targets.map((target) =>
          readTarget(target, wholeWalk),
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
      return {
        isFromLabels: false,
        isWithheld: false,
        text: byTarget,
      }
    }
  }

  addAttribute(sources, element, "aria-label")

  // The control's own label is a source like any other: a control in
  // a hidden region, or one no slot renders, gives no name.
  const ariaLabel = normalize(
    takeShown(
      giveIfShown(
        element,
        element.getAttribute("aria-label") ?? "",
        walk,
      ),
      sources,
    ),
  )

  if (ariaLabel) {
    return {
      isFromLabels: false,
      isWithheld: false,
      text: ariaLabel,
    }
  }

  const labels = listLabels(element)

  if (labels.length > 0) {
    const provenance = { hasAttributeText: false }

    const readLabels = (labelWalk: Walk) =>
      labels.map((label) => {
        sources.elements.add(label)

        return readContent(
          label,
          { ...labelWalk, excluded: element, provenance },
          true,
          0,
        )
      })

    if (isChecked && labels.some(getIsAcross)) {
      return withhold(readLabels(wholeWalk), sources)
    }

    const byLabel = normalize(
      takeShown(joinPieces(readLabels(walk), " "), sources),
    )

    if (byLabel) {
      // Only the labels' own text is the author's: a descendant's
      // `aria-label` can say anything, such as what was typed.
      return {
        isFromLabels: !provenance.hasAttributeText,
        isWithheld: false,
        text: byLabel,
      }
    }
  }

  return {
    isFromLabels: false,
    isWithheld: false,
    text: normalize(
      takeShown(
        readContent(element, walk, true, 0),
        sources,
      ),
    ),
  }
}

const getIsConnected = (node: Node) => node.isConnected

/**
 * Logs a name and every source it was built from, so the end of the
 * read checks each one again from the DOM and the read's masked
 * places. A control's own name, read with its label parts, is logged
 * apart from the same element's name read without them.
 */
const sampleName = (
  naming: Naming,
  name: AgentName,
  { isFromLabels, isWithheld }: Named,
  sources: Sources,
) => {
  const hiddenTexts = sources.hiddenTexts.join(RUN_BREAK)

  // The hidden text is compared too: a callback can hide more text in
  // a shadow root, which the document's observer cannot see, and a
  // value that spells it must then be withheld. So is where the name
  // came from, which decides how the read checks it.
  samplePage(
    naming.element,
    naming.labelParts.length > 0 ? "controlName" : "name",
    `${isFromLabels}:${isWithheld}:${name.hasHiddenText}:${name.text}:${hiddenTexts}`,
    () => {
      const again = createSources()

      const named = computeName(naming, again)

      return (
        named.text !== name.text ||
        named.isFromLabels !== isFromLabels ||
        named.isWithheld !== isWithheld ||
        again.hasHiddenText !== name.hasHiddenText ||
        again.hiddenTexts.join(RUN_BREAK) !== hiddenTexts
      )
    },
  )

  sampleSources(sources)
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
 * label, whether it is withheld, and the name as the page gives it,
 * built again only when it differs. Built from the same sources, so
 * the end of the read checks them already.
 */
const readName = (naming: Naming): AgentName => {
  const sources = createSources()

  const named = computeName(naming, sources)

  const name = {
    hasHiddenText: sources.hasHiddenText,
    text: named.text,
  }

  sampleName(naming, name, named, sources)

  noteName({
    element: naming.element,
    isFromLabels: named.isFromLabels && named.text !== "",
    isWithheld: named.isWithheld,
    pageText: sources.hasPrivateText
      ? computeName(naming, createSources(true)).text
      : named.text,
    text: named.text,
  })

  return name
}

const getIsDomElement = (
  value: unknown,
): value is Element =>
  getIsNode(value) && getIsElement(value)

/**
 * The element's name, as an agent may see it: built from its own
 * shown sources only, with whitespace collapsed, and whether hidden
 * text was left out. Anything that is not a DOM element has no name,
 * and counts as hidden. Inside a read, it uses the read's closed roots
 * and masked places, logs every source, and the read checks each one
 * again at its end.
 */
export const readNameFromDom = (
  element: Element,
): AgentName =>
  getIsDomElement(element)
    ? readName({
        element,
        getIsMasked: getMaskedPlaceCheck(),
        labelParts: [],
        roots: getReadRoots(),
      })
    : UNKNOWN_NAME

/**
 * A control's own text, for a control the seam tracks: its name, read
 * with the label parts its component tracks as its own sources, or
 * one of its parts' text, such as its description. A part outside the
 * control that sits in a region the control is not in gives nothing:
 * all of its text joins the hidden set.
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

  const roots = getReadRoots()

  const getIsMasked = getMaskedPlaceCheck()

  if (source === control) {
    return readName({
      element: control,
      getIsMasked,
      labelParts: labelParts.filter(getIsDomElement),
      roots,
    })
  }

  const getIsAcross = () =>
    !getIsInside(source, control, roots) &&
    getIsAcrossBoundary(
      source,
      createExposure(control, roots),
      getIsMasked,
    )

  const isAcross = getIsAcross()

  samplePage(
    source,
    toBoundaryKey(control),
    isAcross,
    () => getIsAcross() !== isAcross,
  )

  if (!isAcross) {
    return readName({
      element: source,
      getIsMasked,
      labelParts: [],
      roots,
    })
  }

  // The part's text as the page gives it, kept hidden.
  const quiet = createSources(true)

  noteHidden(
    createSources(),
    computeName(
      {
        element: source,
        getIsMasked,
        labelParts: [],
        roots,
      },
      quiet,
    ).text,
  )

  sampleSources(quiet)

  return UNKNOWN_NAME
}

/**
 * Keeps the hidden text inside `element`, each piece and each run, for
 * the rest of the read, with no name built and no page callback
 * called. For a DOM source the engine knows but whose names no output
 * reads: a secret entry's element, whose choices are never read, and
 * a masked place's element, whose label is never read under the
 * default policy. A value elsewhere that spells that text is then
 * withheld, as it would be had the names been read. A backstop: a
 * name read from outside both elements is not covered.
 *
 * Inside a read, it logs every source, and the read checks each one
 * again at its end. Anything that is not a DOM element gives nothing.
 */
export const noteHiddenFragments = (element: unknown) => {
  if (!getIsDomElement(element)) {
    return
  }

  const roots = getReadRoots()

  const collect = (sources: Sources) => {
    takeShown(
      readContent(
        element,
        {
          excluded: null,
          exposure: createExposure(element, roots),
          isEveryFragment: true,
          // Privacy decides no fragment: hidden text is kept, and
          // secret text is not shown text, so it stays as it is.
          privacy: "none",
          sources,
        },
        true,
        0,
      ),
      sources,
    )

    return sources.hiddenTexts.join(RUN_BREAK)
  }

  const sources = createSources()

  const hiddenTexts = collect(sources)

  samplePage(
    element,
    "hiddenFragments",
    hiddenTexts,
    () => collect(createSources()) !== hiddenTexts,
  )

  sampleSources(sources)
}

/** Makes the seam's `readAgentName` read names. Idempotent. */
export const installAgentNames = () => {
  installNameReader(readNameFromDom)

  installControlTextReader(readControlText)
}
