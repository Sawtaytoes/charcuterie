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
 * **Hidden text gives nothing.** A source, the control's own
 * `aria-label` included, is hidden when an element on its way up the
 * **composed tree** has `hidden`, `aria-hidden="true"`,
 * `display: none`, `visibility: hidden`, or `data-agent-hidden`. The
 * composed tree is the one a person sees (see `composedTree.ts`): a
 * slotted node goes up through the slot it is assigned to, then the
 * shadow host, and a same-origin iframe's document goes up to its
 * `<iframe>`. A node no slot takes, and a slot's fallback while nodes
 * are assigned to it, do not render, so they are hidden too. Hiding on
 * the named element, or above it, hides the whole control, not its
 * name, so it counts only below it; a `data-agent-hidden` counts
 * anywhere. A control in a closed tab panel keeps its name, and a
 * source in another closed panel gives nothing.
 *
 * **The result says when text was hidden** (`hasHiddenText`). A
 * component that names a choice by it treats a choice whose name is
 * empty only because its text is hidden as a hidden choice. Its value,
 * often a key the app built from the same text, must not reach an
 * agent either. A choice with no text at all is merely unnamed.
 *
 * **Every source is checked again when the read ends.** Inside a
 * read, each name, each text node, each attribute, each
 * `aria-labelledby` target and `<label>` it used, and whether each
 * source was shown is logged with the page's marks. At the end, each name is built again from the DOM
 * alone, and each source is read again. A source that left the
 * document, or that reads differently now or read differently twice,
 * throws the read away, as a changed mark does. A change inside a
 * shadow root or an iframe, which the document's observer cannot see,
 * is caught this way.
 *
 * Framework-free. It reads the DOM and runs no page callback. It is
 * part of the engine: the seam's `readAgentName` delegates to it once
 * `createAgentBridge` installs it (see `nameReader.ts`).
 */

import {
  getComposedChain,
  getIsElement,
  getIsNode,
  getOwnRoot,
} from "./composedTree.ts"
import { samplePage } from "./marks.ts"
import type {
  AgentName,
  AgentNameContext,
} from "./nameReader.ts"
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

const NO_CONTEXT: AgentNameContext = {}

/** What a name is when nothing can be known about it: hidden. */
const UNKNOWN_NAME: AgentName = Object.freeze({
  hasHiddenText: true,
  text: "",
})

const getIsHiddenFromPeople = (element: Element) =>
  element.hasAttribute("hidden") ||
  element.getAttribute("aria-hidden") === "true"

const readStyle = (element: Element) => {
  const style =
    element.ownerDocument.defaultView?.getComputedStyle(
      element,
    )

  if (!style) {
    throw new Error("no computed style")
  }

  return style
}

/**
 * A source gives text only when nothing on its way up hides it, as
 * accessible-name rules say: `hidden`, `aria-hidden="true"`,
 * `display: none`, or `visibility: hidden`.
 *
 * The elements the named control itself sits under are `shared`: a
 * closed tab panel or a hidden wrapper hides the whole control, and
 * its name stays its name. So hiding counts only between the source
 * and the control's own chain. A source inside a closed panel that
 * holds the control too names it; a source inside another closed
 * panel does not. `visibility` is inherited, so a source that is
 * `hidden` only because the control's chain is gives text, and one
 * that a descendant hid again does not. `data-agent-hidden` hides text
 * wherever it sits. A style that cannot be read hides.
 */
const getIsSourceShown = (
  source: Node,
  shared: ReadonlySet<Element>,
  context: AgentNameContext,
) => {
  const { elements, isRendered } = getComposedChain(
    source,
    context.roots,
  )

  if (
    !isRendered ||
    elements.some((element) =>
      element.hasAttribute("data-agent-hidden"),
    )
  ) {
    return false
  }

  // Between the source and the control's chain.
  const own = elements.filter(
    (element) => !shared.has(element),
  )

  try {
    if (
      own.some(
        (element) =>
          getIsHiddenFromPeople(element) ||
          readStyle(element).display === "none",
      )
    ) {
      return false
    }

    const [start] = elements

    if (
      !start ||
      readStyle(start).visibility === "visible"
    ) {
      return true
    }

    // Hidden at the source. Shown only when that is the control's
    // chain's `visibility`, inherited unchanged on the way down.
    const boundary = elements.find((element) =>
      shared.has(element),
    )

    return (
      boundary !== undefined &&
      readStyle(boundary).visibility !== "visible" &&
      own.every(
        (element) =>
          readStyle(element).visibility !== "visible",
      )
    )
  } catch {
    return false
  }
}

/** What a name is built from, so the end of a read can check each one again. */
type Sources = {
  /** Elements whose presence the name depends on: targets and labels. */
  elements: Set<Element>
  texts: Set<Text>
  /** Elements and the attribute whose value gave text. */
  attributes: Map<Element, Set<string>>
  /** Whether a source with text was hidden, so gave none. */
  hasHiddenText: boolean
}

const createSources = (): Sources => ({
  attributes: new Map(),
  elements: new Set(),
  hasHiddenText: false,
  texts: new Set(),
})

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
) => {
  const { context, element, shared } = walk

  const isShown = getIsSourceShown(source, shared, context)

  samplePage(
    source,
    element,
    isShown,
    () =>
      getIsSourceShown(source, shared, context) !== isShown,
  )

  if (isShown) {
    return text
  }

  if (getHasText(text)) {
    walk.sources.hasHiddenText = true
  }

  return ""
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
  context: AgentNameContext
  /** The element being named. */
  element: Element
  /** Skipped: the named control, inside one of its own labels. */
  excluded: Element | null
  shared: ReadonlySet<Element>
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
): string => {
  if (depth > DEPTH_LIMIT) {
    return ""
  }

  if (node.nodeType === TEXT_NODE) {
    walk.sources.texts.add(node as Text)

    return giveIfShown(node, node.nodeValue ?? "", walk)
  }

  if (!getIsElement(node) || node === walk.excluded) {
    return ""
  }

  if (SKIPPED_ELEMENTS.has(node.localName)) {
    return ""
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

  if (ownLabel) {
    addAttribute(walk.sources, node, ownLabel)

    return giveIfShown(
      node,
      ` ${node.getAttribute(ownLabel) ?? ""} `,
      walk,
    )
  }

  const root = getOwnRoot(node, walk.context.roots)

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

  const text = children
    .map((child) =>
      readContent(child, walk, false, depth + 1),
    )
    .join("")

  return getIsInline(node) ? text : ` ${text} `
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

const computeName = (
  element: Element,
  context: AgentNameContext,
  sources: Sources,
): string => {
  const walk: Walk = {
    context,
    element,
    excluded: null,
    shared: new Set(
      getComposedChain(element, context.roots).elements,
    ),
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
      ids
        .map((id) => {
          const target = findById(element, id)

          if (!target) {
            return ""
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
        })
        .join(" "),
    )

    if (byTarget) {
      return byTarget
    }
  }

  addAttribute(sources, element, "aria-label")

  // The control's own label is a source like any other: a control in
  // a hidden region, or one no slot renders, gives no name.
  const ariaLabel = normalize(
    giveIfShown(
      element,
      element.getAttribute("aria-label") ?? "",
      walk,
    ),
  )

  if (ariaLabel) {
    return ariaLabel
  }

  const labels = Array.from(
    (element as { labels?: ArrayLike<Element> | null })
      .labels ?? [],
  )

  if (labels.length > 0) {
    const byLabel = normalize(
      labels
        .map((label) => {
          sources.elements.add(label)

          return readContent(
            label,
            { ...walk, excluded: element },
            true,
            0,
          )
        })
        .join(" "),
    )

    if (byLabel) {
      return byLabel
    }
  }

  return normalize(readContent(element, walk, true, 0))
}

const getIsConnected = (node: Node) => node.isConnected

/**
 * Logs a name and every source it was built from, so the end of the
 * read checks each one again from the DOM alone.
 */
const sampleName = (
  element: Element,
  context: AgentNameContext,
  name: AgentName,
  sources: Sources,
) => {
  samplePage(
    element,
    context,
    `${name.hasHiddenText}:${name.text}`,
    () => {
      const again = createSources()

      return (
        computeName(element, context, again) !==
          name.text ||
        again.hasHiddenText !== name.hasHiddenText
      )
    },
  )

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
 * hidden. Inside a read, it logs every source, and the read checks
 * each one again at its end.
 */
export const readNameFromDom = (
  element: Element,
  context: AgentNameContext = NO_CONTEXT,
): AgentName => {
  if (!getIsNode(element) || !getIsElement(element)) {
    return UNKNOWN_NAME
  }

  const sources = createSources()

  const text = computeName(element, context, sources)

  const name = {
    hasHiddenText: sources.hasHiddenText,
    text,
  }

  sampleName(element, context, name, sources)

  return name
}

/** Makes the seam's `readAgentName` read names. Idempotent. */
export const installAgentNames = () => {
  installNameReader(readNameFromDom)
}
