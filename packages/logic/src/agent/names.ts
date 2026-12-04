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
 * **Hidden text gives nothing.** A text source is hidden when an
 * element on its way up the **composed tree** has `hidden`,
 * `aria-hidden="true"`, or `data-agent-hidden`. The composed tree is
 * the one a person sees: a slotted node goes up through the slot it is
 * assigned to and that slot's shadow tree, then the shadow host, and a
 * same-origin iframe's document goes up to its `<iframe>`. A node a
 * shadow root assigns to no slot does not render, so it is hidden too.
 * `hidden` and `aria-hidden` on the named element, or above it, hide
 * the whole control, not its name, so they count only below it; a
 * `data-agent-hidden` counts anywhere.
 *
 * **Every source is checked again when the read ends.** Inside a
 * read, each name, each text node, each attribute, and each
 * `aria-labelledby` target and `<label>` it used is logged with the
 * page's marks. At the end, each name is built again from the DOM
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

import { samplePage } from "./marks.ts"
import type { AgentNameContext } from "./nameReader.ts"
import { installNameReader } from "./nameReader.ts"

const ELEMENT_NODE = 1

const TEXT_NODE = 3

const DOCUMENT_NODE = 9

const DOCUMENT_FRAGMENT_NODE = 11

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

const getIsNode = (value: unknown): value is Node =>
  typeof value === "object" &&
  value !== null &&
  typeof (value as { nodeType?: unknown }).nodeType ===
    "number"

const getIsElement = (node: Node): node is Element =>
  node.nodeType === ELEMENT_NODE

/** An element's own shadow root: an open one, or a closed one the component named. */
const getOwnRoot = (
  element: Element,
  context: AgentNameContext,
): ShadowRoot | null =>
  element.shadowRoot ??
  context.roots?.find((root) => root.host === element) ??
  null

/**
 * The slot a node renders in. `undefined` when its parent hosts no
 * shadow root this code can see, so the node renders where it sits;
 * `null` when the root assigns it no slot, so it does not render.
 */
const findAssignedSlot = (
  node: Node,
  context: AgentNameContext,
): Element | null | undefined => {
  const parent = node.parentNode

  if (!parent || !getIsElement(parent)) {
    return undefined
  }

  const root = getOwnRoot(parent, context)

  if (!root) {
    return undefined
  }

  // `assignedSlot` is `null` for a slot inside a closed root, so the
  // root the component named is searched instead.
  const direct = (node as { assignedSlot?: Element | null })
    .assignedSlot

  if (direct) {
    return direct
  }

  for (const slot of root.querySelectorAll("slot")) {
    if (slot.assignedNodes().includes(node as ChildNode)) {
      return slot
    }
  }

  return null
}

const NOT_RENDERED = Symbol("not rendered")

/**
 * A node's parent in the composed tree: its assigned slot, its parent,
 * a shadow root's host, or an iframe document's `<iframe>`.
 */
const getComposedParent = (
  node: Node,
  context: AgentNameContext,
): Node | null | typeof NOT_RENDERED => {
  const slot = findAssignedSlot(node, context)

  if (slot === null) {
    return NOT_RENDERED
  }

  if (slot) {
    return slot
  }

  const parent = node.parentNode

  if (!parent) {
    return null
  }

  if (parent.nodeType === DOCUMENT_FRAGMENT_NODE) {
    return (parent as ShadowRoot).host ?? null
  }

  if (parent.nodeType === DOCUMENT_NODE) {
    try {
      return (
        (parent as Document).defaultView?.frameElement ??
        null
      )
    } catch {
      // A cross-origin parent: nothing above can be read.
      return null
    }
  }

  return parent
}

type Chain = {
  /** From the node, itself included when it is an element, up to the top document. */
  elements: Element[]
  isRendered: boolean
}

/**
 * The elements a node renders under. A `Text` node starts at its
 * assigned slot or its parent element: it has no attributes of its
 * own, so its marks are its parent's.
 */
const getComposedChain = (
  node: Node,
  context: AgentNameContext,
): Chain => {
  const elements: Element[] = []

  let current: Node | null | typeof NOT_RENDERED = node

  for (
    let depth = 0;
    current !== null && depth < DEPTH_LIMIT;
    depth += 1
  ) {
    if (current === NOT_RENDERED) {
      return { elements, isRendered: false }
    }

    if (getIsElement(current)) {
      elements.push(current)
    }

    current = getComposedParent(current, context)
  }

  return { elements, isRendered: current === null }
}

const getIsHiddenFromPeople = (element: Element) =>
  element.hasAttribute("hidden") ||
  element.getAttribute("aria-hidden") === "true"

/**
 * A source gives text only when nothing on its way up hides it. The
 * elements the named control itself sits under are `shared`: a closed
 * tab panel or a hidden wrapper hides the whole control, and its name
 * stays its name. `data-agent-hidden` hides text wherever it sits.
 */
const getIsSourceShown = (
  source: Node,
  shared: ReadonlySet<Element>,
  context: AgentNameContext,
) => {
  const { elements, isRendered } = getComposedChain(
    source,
    context,
  )

  return (
    isRendered &&
    elements.every(
      (element) =>
        !element.hasAttribute("data-agent-hidden") &&
        (shared.has(element) ||
          !getIsHiddenFromPeople(element)),
    )
  )
}

/** What a name is built from, so the end of a read can check each one again. */
type Sources = {
  /** Elements whose presence the name depends on: targets and labels. */
  elements: Set<Element>
  texts: Set<Text>
  /** Elements and the attribute whose value gave text. */
  attributes: Map<Element, Set<string>>
}

const createSources = (): Sources => ({
  attributes: new Map(),
  elements: new Set(),
  texts: new Set(),
})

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

    return getIsSourceShown(node, walk.shared, walk.context)
      ? (node.nodeValue ?? "")
      : ""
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

    return getIsSourceShown(node, walk.shared, walk.context)
      ? ` ${node.getAttribute(ownLabel) ?? ""} `
      : ""
  }

  const root = getOwnRoot(node, walk.context)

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
    excluded: null,
    shared: new Set(
      getComposedChain(element, context).elements,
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
            return getIsSourceShown(
              target,
              walk.shared,
              context,
            )
              ? ownLabel
              : ""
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

  const ariaLabel = normalize(
    element.getAttribute("aria-label") ?? "",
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
  name: string,
  sources: Sources,
) => {
  samplePage(
    element,
    context,
    name,
    () =>
      computeName(element, context, createSources()) !==
      name,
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
 * only, with whitespace collapsed. `""` when nothing shown names it,
 * and for anything that is not a DOM element. Inside a read, it logs
 * every source, and the read checks each one again at its end.
 */
export const readNameFromDom = (
  element: Element,
  context: AgentNameContext = NO_CONTEXT,
): string => {
  if (!getIsNode(element) || !getIsElement(element)) {
    return ""
  }

  const sources = createSources()

  const name = computeName(element, context, sources)

  sampleName(element, context, name, sources)

  return name
}

/** Makes the seam's `readAgentName` read names. Idempotent. */
export const installAgentNames = () => {
  installNameReader(readNameFromDom)
}
