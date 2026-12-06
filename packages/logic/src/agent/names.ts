/**
 * A control's name, read from the DOM: the narrow accessible-name
 * computation from "Where a label comes from" in the [agent bridge
 * design](../../../../docs/2026-12-03-agent-bridge-design.md), with
 * hidden text removed before the name is built.
 *
 * In order, the first that gives text wins:
 *
 * 1. `aria-labelledby`: the text of each target, in order.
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
 * **Private text names no control outside it.** A source inside an
 * element under `data-agent-secret`, a secret or hidden entry's
 * element and the parts its control holds, such as a secret field's
 * error, or a place no output may name, gives nothing to a control
 * that does not render under that element too. Its text joins the
 * hidden set, and a browser's name is unchanged. The read finds some
 * of these elements only after it read a name, so the end of the read
 * builds each name again with every one it found; a name that differs
 * throws the read away, and the next read starts from what this one
 * found (see `setPrivateSeed` in `marks.ts`).
 *
 * **A name from the element's own `<label>` elements says so**, for
 * the engine to treat as the author's own label: see `getLabelName`
 * in `marks.ts`.
 *
 * **A control that cannot be named has an empty name.** A control that
 * is not on the page, does not render, or renders under
 * `data-agent-hidden` or `aria-hidden="true"` has a hidden name: an
 * `aria-labelledby` target outside it cannot make it public. Its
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
 * `aria-labelledby` target and `<label>` it used, and whether each
 * source was shown is logged with the page's marks. At the end, each name is built again from the DOM
 * alone, and each source is read again. A source that left the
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
  getPrivateCheck,
  getReadRoots,
  noteHiddenText,
  noteLabelName,
  samplePage,
} from "./marks.ts"
import type { AgentName } from "./nameReader.ts"
import { installNameReader } from "./nameReader.ts"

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
  /** The hidden text itself, each piece and each run, in order. */
  hiddenTexts: string[]
}

const createSources = (): Sources => ({
  attributes: new Map(),
  elements: new Set(),
  hasHiddenText: false,
  hiddenTexts: [],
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
 * A source inside an element no control outside it may take a name
 * from: one under `data-agent-secret`, or one the read keeps private,
 * such as a secret entry's element and its parts, or a masked place
 * (see `notePrivateElement`). An element the control renders under
 * too is shared, so a control inside a secret region keeps the names
 * that region gives it. A chain that cannot be read is private.
 */
const getIsSourcePrivate = (
  source: Node,
  { controlChain, roots }: Exposure,
  isPrivate: (element: Element) => boolean,
) => {
  try {
    return getComposedChain(source, roots).elements.some(
      (element) =>
        !controlChain.has(element) &&
        (element.hasAttribute("data-agent-secret") ||
          isPrivate(element)),
    )
  } catch {
    return true
  }
}

/**
 * `text` when its source is shown, and a note when hidden text is
 * lost. Whether the source is shown is logged too, so the end of the
 * read checks it again: two sources of the same text that swap which
 * one is hidden leave the name as it was.
 */
const giveIfShown = (
  source: Node,
  text: string,
  walk: Walk,
): Piece => {
  const { checks, exposure } = walk

  const isShown =
    getIsSourceExposed(source, exposure) &&
    !getIsSourcePrivate(source, exposure, checks.isNow)

  samplePage(
    source,
    exposure.control,
    isShown,
    () =>
      (getIsSourceExposed(source, exposure) &&
        !getIsSourcePrivate(
          source,
          exposure,
          checks.isFinal,
        )) !== isShown,
  )

  if (isShown) {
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

    noteHiddenText(hidden)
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

/** Whether an element is private, during the read and at its end. */
type PrivateCheck = ReturnType<typeof getPrivateCheck>

const NOTHING_PRIVATE: PrivateCheck = {
  isFinal: () => false,
  isNow: () => false,
}

type Walk = {
  checks: PrivateCheck
  /** Skipped: the named control, inside one of its own labels. */
  excluded: Element | null
  /** The element being named, and the read's roots. */
  exposure: Exposure
  /**
   * Collecting hidden fragments, not a name: a descendant's own label
   * does not stop the walk, since the text under it is on the page too.
   */
  isEveryFragment?: boolean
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

/**
 * The name, or `""` for a control that cannot be named, whatever names
 * it from outside. Every source is walked either way: a hidden name
 * adds all of its text to the hidden set, so a value that spells it is
 * withheld, and the end of the read checks each source again.
 */
const computeName = (
  element: Element,
  roots: ShadowRoots,
  sources: Sources,
  checks: PrivateCheck,
): Named => {
  const named = walkName(element, roots, sources, checks)

  if (getIsControlNameable(element, roots)) {
    return named
  }

  // The text the name would have shown is hidden too.
  noteHidden(sources, named.text)

  noteEachSource(element, roots, sources, checks)

  sources.hasHiddenText = true

  return { isFromLabels: false, text: "" }
}

/**
 * Each source a control's name could come from, as its own hidden
 * piece, for a control that cannot be named. The joined name alone
 * misses a value that repeats one source, such as one of two
 * `aria-labelledby` targets, or one the name never reached, such as
 * an `aria-label` that `aria-labelledby` overrides. Each source's
 * hidden runs are kept too. A backstop, as every hidden-text check
 * is: hiding a name only ever adds to what a value must not spell.
 */
const noteEachSource = (
  element: Element,
  roots: ShadowRoots,
  sources: Sources,
  checks: PrivateCheck,
) => {
  const walk: Walk = {
    checks,
    excluded: null,
    exposure: createExposure(element, roots),
    sources,
  }

  const note = (piece: Piece) => {
    noteHidden(sources, piece.shown)

    takeShown(piece, sources)
  }

  for (const id of (
    element.getAttribute("aria-labelledby") ?? ""
  ).split(/\s+/)) {
    const target = id === "" ? null : findById(element, id)

    if (target) {
      sources.elements.add(target)

      addAttribute(sources, target, "aria-label")

      const ownLabel =
        target.getAttribute("aria-label") ?? ""

      if (ownLabel.trim() !== "") {
        note(giveIfShown(target, ownLabel, walk))
      }

      note(readContent(target, walk, true, 0))
    }
  }

  addAttribute(sources, element, "aria-label")

  note(
    giveIfShown(
      element,
      element.getAttribute("aria-label") ?? "",
      walk,
    ),
  )

  for (const label of Array.from(
    (element as { labels?: ArrayLike<Element> | null })
      .labels ?? [],
  )) {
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
 * A name, and whether its text came from the element's `<label>`
 * elements alone, which name it as an author's own label does.
 */
type Named = { isFromLabels: boolean; text: string }

/** The name built from shown sources, recording every source it read. */
const walkName = (
  element: Element,
  roots: ShadowRoots,
  sources: Sources,
  checks: PrivateCheck,
): Named => {
  const walk: Walk = {
    checks,
    excluded: null,
    exposure: createExposure(element, roots),
    sources,
  }

  addAttribute(sources, element, "aria-labelledby")

  const ids = (
    element.getAttribute("aria-labelledby") ?? ""
  )
    .split(/\s+/)
    .filter((id) => id !== "")

  if (ids.length > 0) {
    const byTarget = normalize(
      takeShown(
        joinPieces(
          ids.map((id) => {
            const target = findById(element, id)

            if (!target) {
              return { hidden: "", shown: "" }
            }

            sources.elements.add(target)

            const ownLabel = (
              target.getAttribute("aria-label") ?? ""
            ).trim()

            addAttribute(sources, target, "aria-label")

            if (ownLabel) {
              return giveIfShown(target, ownLabel, walk)
            }

            return readContent(target, walk, true, 0)
          }),
          " ",
        ),
        sources,
      ),
    )

    if (byTarget) {
      return { isFromLabels: false, text: byTarget }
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
    return { isFromLabels: false, text: ariaLabel }
  }

  const labels = Array.from(
    (element as { labels?: ArrayLike<Element> | null })
      .labels ?? [],
  )

  if (labels.length > 0) {
    const byLabel = normalize(
      takeShown(
        joinPieces(
          labels.map((label) => {
            sources.elements.add(label)

            return readContent(
              label,
              { ...walk, excluded: element },
              true,
              0,
            )
          }),
          " ",
        ),
        sources,
      ),
    )

    if (byLabel) {
      return { isFromLabels: true, text: byLabel }
    }
  }

  return {
    isFromLabels: false,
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
 * read checks each one again from the DOM alone.
 */
const sampleName = (
  element: Element,
  roots: ShadowRoots,
  name: AgentName,
  { isFromLabels }: Named,
  sources: Sources,
  { isFinal }: PrivateCheck,
) => {
  const hiddenTexts = sources.hiddenTexts.join(RUN_BREAK)

  // The hidden text is compared too: a callback can hide more text in
  // a shadow root, which the document's observer cannot see, and a
  // value that spells it must then be withheld. So is where the name
  // came from, which decides how the read checks it. At the end, only
  // the elements the read found private count.
  samplePage(
    element,
    "name",
    `${isFromLabels}:${name.hasHiddenText}:${name.text}:${hiddenTexts}`,
    () => {
      const again = createSources()

      const named = computeName(element, roots, again, {
        isFinal,
        isNow: isFinal,
      })

      return (
        named.text !== name.text ||
        named.isFromLabels !== isFromLabels ||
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
 * The element's name, as an agent may see it: built from shown text
 * only, with whitespace collapsed, and whether hidden text was left
 * out. Anything that is not a DOM element has no name, and counts as
 * hidden. Inside a read, it uses the read's closed roots, logs every
 * source, and the read checks each one again at its end.
 */
export const readNameFromDom = (
  element: Element,
): AgentName => {
  if (!getIsNode(element) || !getIsElement(element)) {
    return UNKNOWN_NAME
  }

  const roots = getReadRoots()

  const sources = createSources()

  const checks = getPrivateCheck()

  const named = computeName(element, roots, sources, checks)

  const name = {
    hasHiddenText: sources.hasHiddenText,
    text: named.text,
  }

  sampleName(element, roots, name, named, sources, checks)

  // A name from the element's own `<label>` elements is its author's
  // label: see `getLabelName` in `marks.ts`.
  noteLabelName(
    element,
    named.isFromLabels && named.text !== ""
      ? named.text
      : undefined,
  )

  return name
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
  if (!getIsNode(element) || !getIsElement(element)) {
    return
  }

  const roots = getReadRoots()

  const collect = (sources: Sources) => {
    takeShown(
      readContent(
        element,
        {
          // Privacy decides no fragment: hidden text is kept, and
          // private text is not shown text, so it stays as it is.
          checks: NOTHING_PRIVATE,
          excluded: null,
          exposure: createExposure(element, roots),
          isEveryFragment: true,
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
}
