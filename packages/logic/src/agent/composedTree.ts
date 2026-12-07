/**
 * The tree a person sees, and the one check of whether a node in it is
 * exposed, which names, entry marks, and a composite's part marks all
 * use. A slotted node renders under the slot it is assigned to, then
 * that slot's shadow tree, then the shadow host; a same-origin
 * iframe's document renders under its `<iframe>`. A node a shadow root
 * assigns to no slot does not render, and neither does a slot's
 * fallback content while nodes are assigned to the slot.
 *
 * Code outside a **closed** shadow root cannot learn which slot a node
 * is assigned to, so the regions that hold one name it, and each read
 * resolves those roots once (see `getShadowRoots`). Framework-free; it
 * reads the DOM and runs no page callback. Part of the engine:
 * `createAgentBridge` installs it for mark checks.
 */

const ELEMENT_NODE = 1

const DOCUMENT_NODE = 9

const DOCUMENT_FRAGMENT_NODE = 11

/** Far deeper than any page; a guard against a loop. */
const DEPTH_LIMIT = 4096

import type { ShadowRoots } from "./marks.ts"
import {
  getReadRoots,
  installComposedMarks,
  samplePage,
} from "./marks.ts"
import { installMarkReader } from "./nameReader.ts"

export type { ShadowRoots }

export const getIsNode = (value: unknown): value is Node =>
  typeof value === "object" &&
  value !== null &&
  typeof (value as { nodeType?: unknown }).nodeType ===
    "number"

export const getIsElement = (node: Node): node is Element =>
  node.nodeType === ELEMENT_NODE

const HTML_NAMESPACE = "http://www.w3.org/1999/xhtml"

const SVG_NAMESPACE = "http://www.w3.org/2000/svg"

/**
 * Whether `node` is an HTML `<slot>`, in any realm: an element of the
 * HTML namespace named `slot` that can list its assigned nodes. An SVG
 * or other element named `slot` is an ordinary element.
 */
export const getIsHtmlSlot = (
  node: Node,
): node is HTMLSlotElement =>
  getIsElement(node) &&
  node.localName === "slot" &&
  node.namespaceURI === HTML_NAMESPACE &&
  typeof (node as { assignedNodes?: unknown })
    .assignedNodes === "function"

/** Whether `node` is an HTML `<slot>` in a shadow tree, which forwards. */
export const getIsShadowSlot = (
  node: Node,
): node is HTMLSlotElement =>
  getIsHtmlSlot(node) &&
  node.getRootNode().nodeType === DOCUMENT_FRAGMENT_NODE

/**
 * `roots` and every shadow root each element sits in, up to its
 * document, closed ones included: code that holds an element can reach
 * each root above it. A slot that forwards into an element's own
 * shadow tree is in one of these trees or in one below the element, so
 * with them a forwarded node's chain is known, with each slot it
 * passes through and that slot's marks.
 */
export const withAncestorRoots = (
  roots: ShadowRoots,
  ...elements: readonly Element[]
): ShadowRoots => {
  const found = new Set(roots ?? [])

  for (const element of elements) {
    for (const root of listAncestorRoots(element)) {
      found.add(root)
    }
  }

  return found.size === (roots?.length ?? 0)
    ? roots
    : [...found]
}

/** Each shadow root `element` sits in, closed ones included, innermost first. */
export const listAncestorRoots = (element: Element) => {
  const found: ShadowRoot[] = []

  let root: Node = element.getRootNode()

  for (
    let depth = 0;
    root.nodeType === DOCUMENT_FRAGMENT_NODE &&
    depth < DEPTH_LIMIT;
    depth += 1
  ) {
    const { host } = root as ShadowRoot

    if (!host) {
      break
    }

    found.push(root as ShadowRoot)

    root = host.getRootNode()
  }

  return found
}

/** An element's own shadow root: an open one, or a closed one in `roots`. */
export const getOwnRoot = (
  element: Element,
  roots: ShadowRoots,
): ShadowRoot | null =>
  element.shadowRoot ??
  roots?.find((root) => root.host === element) ??
  null

/**
 * The slot a node renders in. `undefined` when its parent hosts no
 * shadow root this code can see, so the node renders where it sits;
 * `null` when the root assigns it no slot, so it does not render.
 */
const findAssignedSlot = (
  node: Node,
  roots: ShadowRoots,
): Element | null | undefined => {
  const parent = node.parentNode

  if (!parent || !getIsElement(parent)) {
    return undefined
  }

  const root = getOwnRoot(parent, roots)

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
    if (
      getIsHtmlSlot(slot) &&
      slot.assignedNodes().includes(node as ChildNode)
    ) {
      return slot
    }
  }

  return null
}

/**
 * A slot in a shadow tree whose fallback is replaced by assigned
 * nodes. Not `flatten`, which returns the fallback itself when nothing
 * is assigned.
 */
const getIsFilledSlot = (element: Element) =>
  getIsShadowSlot(element) &&
  element.assignedNodes().length > 0

const NOT_RENDERED = Symbol("not rendered")

/**
 * A node's parent in the composed tree: its assigned slot, its parent,
 * a shadow root's host, or an iframe document's `<iframe>`.
 */
const getComposedParent = (
  node: Node,
  roots: ShadowRoots,
): Node | null | typeof NOT_RENDERED => {
  const slot = findAssignedSlot(node, roots)

  if (slot === null) {
    return NOT_RENDERED
  }

  if (slot) {
    return slot
  }

  const parent = node.parentNode

  // The root of a tree taken out of its document.
  if (!parent) {
    return NOT_RENDERED
  }

  // A slot's own children are its fallback, shown only while nothing
  // is assigned to it.
  if (getIsElement(parent) && getIsFilledSlot(parent)) {
    return NOT_RENDERED
  }

  if (parent.nodeType === DOCUMENT_FRAGMENT_NODE) {
    return (parent as ShadowRoot).host ?? null
  }

  if (parent.nodeType === DOCUMENT_NODE) {
    const view = (parent as Document).defaultView

    // A document with no window, such as a removed frame's, shows
    // nothing.
    if (!view) {
      return NOT_RENDERED
    }

    try {
      return view.frameElement ?? null
    } catch {
      // A cross-origin parent: nothing above can be read.
      return null
    }
  }

  return parent
}

export type ComposedChain = {
  /** From the node, itself included when it is an element, up to the top document. */
  elements: Element[]
  isRendered: boolean
}

/**
 * The elements a node renders under. A `Text` node starts at its
 * assigned slot or its parent element: it has no attributes of its
 * own, so its marks are its parent's.
 */
export const getComposedChain = (
  node: Node,
  roots: ShadowRoots,
): ComposedChain => {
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

    current = getComposedParent(current, roots)
  }

  return { elements, isRendered: current === null }
}

/** What one exposure check knows: the read's roots, and the control. */
export type Exposure = {
  /** The element named, or the element whose marks are read. */
  control: Element
  /** The control and every element it renders under. */
  controlChain: ReadonlySet<Element>
  roots: ShadowRoots
}

export const createExposure = (
  control: Element,
  roots: ShadowRoots,
): Exposure => ({
  control,
  controlChain: new Set(
    getComposedChain(control, roots).elements,
  ),
  roots,
})

/** What a closed panel uses: it hides the control, not its name. */
const getIsClosed = (element: Element) =>
  element.hasAttribute("hidden") ||
  readStyle(element).display === "none"

const getIsAriaHidden = (element: Element) =>
  element.getAttribute("aria-hidden") === "true"

/**
 * An SVG element outside any `<svg>`, such as one an HTML slot is
 * given: it renders nothing, nor anything under it.
 */
const getIsUnrenderedSvg = (element: Element) =>
  element.namespaceURI === SVG_NAMESPACE &&
  element.localName !== "svg" &&
  (element as SVGElement).ownerSVGElement === null

/** The SVG containers and text elements: they draw what they hold. */
const SVG_CONTAINERS = new Set([
  "a",
  "foreignObject",
  "g",
  "svg",
  "switch",
  "text",
  "textPath",
  "tspan",
])

/** The SVG shapes and images: they draw themselves, and hold nothing drawn. */
const SVG_GRAPHICS = new Set([
  "circle",
  "ellipse",
  "image",
  "line",
  "path",
  "polygon",
  "polyline",
  "rect",
])

/**
 * The children that name or describe their SVG element, as the SVG
 * Accessibility API Mappings read them: a drawn element's `<title>`
 * names it, and its `<desc>` describes it.
 */
const SVG_NAMING_CHILDREN = new Set(["desc", "title"])

const getIsSvg = (node: Node): node is SVGElement =>
  getIsElement(node) && node.namespaceURI === SVG_NAMESPACE

/** An SVG `<desc>`, which describes its element and names nothing. */
export const getIsSvgDescription = (element: Element) =>
  getIsSvg(element) && element.localName === "desc"

/**
 * The extensions Chromium supports in `requiredExtensions`: the
 * languages a `foreignObject` can hold.
 */
const SUPPORTED_EXTENSIONS = new Set([
  "http://www.w3.org/1998/Math/MathML",
  HTML_NAMESPACE,
])

/**
 * Whether an SVG element's conditional attributes all hold:
 * `requiredExtensions` lists only extensions the browser supports, and
 * `systemLanguage` names the page's language or its primary subtag.
 * One that is present and empty fails, as the SVG specification says.
 */
const getIsConditionMet = (element: Element) => {
  const extensions = element.getAttribute(
    "requiredExtensions",
  )

  if (extensions !== null) {
    const listed = extensions.split(/\s+/).filter(Boolean)

    if (
      listed.length === 0 ||
      !listed.every((extension) =>
        SUPPORTED_EXTENSIONS.has(extension),
      )
    ) {
      return false
    }
  }

  const languages = element.getAttribute("systemLanguage")

  if (languages === null) {
    return true
  }

  const language = (
    element.ownerDocument.defaultView?.navigator.language ??
    ""
  ).toLowerCase()

  return languages
    .split(",")
    .map((tag) => tag.trim().toLowerCase())
    .some(
      (tag) =>
        tag !== "" &&
        (tag === language ||
          language.startsWith(`${tag}-`)),
    )
}

/**
 * The one child an SVG `<switch>` draws: its first child element that
 * SVG draws whose conditional attributes all hold. Every other child,
 * and all under it, is not drawn.
 */
const findSwitchBranch = (element: Element) =>
  Array.from(element.children).find(
    (child) =>
      getIsSvg(child) &&
      (SVG_CONTAINERS.has(child.localName) ||
        SVG_GRAPHICS.has(child.localName)) &&
      getIsConditionMet(child),
  ) ?? null

/**
 * Whether an SVG element is drawn under `parent`, the element it
 * renders under: a container, a text element, a shape, or an image; or
 * the `<title>` or `<desc>` of one, which names or describes it. Any
 * other, such as `defs`, `symbol`, `mask`, `use`, or an element SVG does
 * not know, such as `slot`, is not drawn, and gives nothing: neither
 * its text nor its own `aria-label`.
 */
const getIsSvgDrawn = (
  element: SVGElement,
  parent: Element | undefined,
) =>
  SVG_CONTAINERS.has(element.localName) ||
  SVG_GRAPHICS.has(element.localName) ||
  (SVG_NAMING_CHILDREN.has(element.localName) &&
    parent !== undefined &&
    getIsSvg(parent) &&
    (SVG_CONTAINERS.has(parent.localName) ||
      SVG_GRAPHICS.has(parent.localName)))

/**
 * Whether `child` renders under `parent`, as far as SVG decides: an SVG
 * element draws what it holds only when it is a container or a text
 * element; a `<switch>`, only its one branch; a `<title>` or `<desc>`,
 * its own text, which names or describes its element; and any drawn
 * element keeps its own `<title>` and `<desc>`. Any element of another
 * namespace says nothing here.
 */
const getIsDrawnUnder = (child: Node, parent: Element) => {
  if (!getIsSvg(parent)) {
    return true
  }

  // A drawn element's title or description, whatever it draws: the
  // child's own check asks whether the parent is drawn.
  if (
    getIsSvg(child) &&
    SVG_NAMING_CHILDREN.has(child.localName)
  ) {
    return true
  }

  if (SVG_NAMING_CHILDREN.has(parent.localName)) {
    return !getIsElement(child)
  }

  if (parent.localName === "switch") {
    return child === findSwitchBranch(parent)
  }

  return SVG_CONTAINERS.has(parent.localName)
}

/**
 * Whether SVG draws `node`, along the chain it renders under: each SVG
 * element on it must be drawn, and each must draw what it holds down
 * to `node`.
 */
const getIsSvgChainDrawn = (
  node: Node,
  elements: readonly Element[],
) => {
  let child: Node = node

  for (const [index, element] of elements.entries()) {
    if (element === node) {
      continue
    }

    if (!getIsDrawnUnder(child, element)) {
      return false
    }

    child = element

    if (
      getIsSvg(element) &&
      !getIsSvgDrawn(element, elements[index + 1])
    ) {
      return false
    }
  }

  return !getIsSvg(node) || getIsSvgDrawn(node, elements[1])
}

/**
 * The element at each document boundary: the start, and each frame
 * element above it. Computed `visibility` inherits within a document
 * only, so each one is read.
 */
const listVisibilityRoots = (
  elements: readonly Element[],
) =>
  elements.filter(
    (element, index) =>
      index === 0 ||
      element.ownerDocument !==
        elements[index - 1]?.ownerDocument,
  )

/**
 * The chain a node renders under, or `null` when the node is not on
 * the page: taken out of its document, in a document with no window
 * or a frame that is gone, not rendered by a slot, or under
 * `data-agent-hidden`.
 */
const readPageChain = (node: Node, roots: ShadowRoots) => {
  if (!node.isConnected) {
    return null
  }

  const { elements, isRendered } = getComposedChain(
    node,
    roots,
  )

  if (
    !isRendered ||
    elements.some((element) =>
      element.hasAttribute("data-agent-hidden"),
    )
  ) {
    return null
  }

  return elements
}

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
 * Whether `node` is exposed: whether its text may name the control, or,
 * for the control itself, whether it may be named at all. Every name
 * source uses it, the control's own `aria-label` and text included. It
 * reads attributes and computed styles only, never a stylesheet.
 *
 * - A node that is not on the page is never exposed: one taken out of
 *   its document, one in a removed frame, one that does not render,
 *   such as one under an SVG element outside any `<svg>`, one SVG does
 *   not draw, such as an element it does not know, or a `<switch>`
 *   branch it does not choose, and one under `data-agent-hidden`.
 * - **A closed panel keeps its names.** `hidden` or `display: none` on
 *   an element the control renders under hides the whole control, not
 *   its name, as a closed tab panel does. On an element between the
 *   node and the control's chain, they hide the node.
 *   `content-visibility: hidden` hides an element's content, so it is
 *   shared only above the control.
 * - **`aria-hidden="true"` always hides a source**, shared or not. It
 *   hides content from assistive tech while it stays on screen, so it
 *   closes no panel.
 * - **A computed `visibility` other than `visible` always hides a
 *   source**, in any panel: a `style`, a rule, or SVG's `visibility`
 *   attribute all set it, and the computed value cannot tell which
 *   element set it. So a custom panel that closes with
 *   `visibility: hidden` has its DOM-derived names withheld until it
 *   opens; a panel should close with `hidden`.
 * - **A frame element is checked on its own.** A frame's document does
 *   not inherit its `<iframe>`'s computed style, so each frame element
 *   the node renders under must be visible, not `hidden`, and not
 *   `display: none`, whatever the control shares with it.
 *
 * Accessible-name rules let an `aria-labelledby` target give its text
 * even when it is hidden. This is stricter on purpose: hidden text is
 * private, so it names nothing. A style or a slot that cannot be read
 * hides.
 */
export const getIsSourceExposed = (
  node: Node,
  { control, controlChain, roots }: Exposure,
): boolean => {
  try {
    const elements = readPageChain(node, roots)

    if (
      !elements ||
      elements.some(getIsAriaHidden) ||
      elements.some(getIsUnrenderedSvg) ||
      !getIsSvgChainDrawn(node, elements)
    ) {
      return false
    }

    // Between the node and the control's chain.
    const own = elements.filter(
      (element) => !controlChain.has(element),
    )

    if (own.some(getIsClosed)) {
      return false
    }

    // Content is skipped below the element that says so: shared only
    // when that element is above the control too.
    if (
      [...own, control].some(
        (element) =>
          element !== node &&
          elements.includes(element) &&
          readStyle(element).contentVisibility === "hidden",
      )
    ) {
      return false
    }

    // `hidden` and `collapse` alike, wherever they come from.
    const [start, ...frames] = listVisibilityRoots(elements)

    return (
      start !== undefined &&
      readStyle(start).visibility === "visible" &&
      // A frame element is no panel: whatever hides it hides the
      // frame's names.
      frames.every(
        (frame) =>
          !getIsClosed(frame) &&
          readStyle(frame).visibility === "visible",
      )
    )
  } catch {
    return false
  }
}

/**
 * Whether a control can be named at all: it is on the page, and
 * nothing it renders under is `aria-hidden`. CSS does not decide it:
 * a closed panel keeps its names, and a descendant that sets
 * `visibility: visible` shows its text even when the control's own
 * `visibility` hides it. Each source, the control's own `aria-label`
 * included, then goes through `getIsSourceExposed`.
 */
export const getIsControlNameable = (
  control: Element,
  roots: ShadowRoots,
) => {
  try {
    const elements = readPageChain(control, roots)

    return (
      elements !== null && !elements.some(getIsAriaHidden)
    )
  } catch {
    return false
  }
}

/** A mark on an element `element` renders under, in the composed tree. */
const getHasComposedMark = (
  element: unknown,
  selectors: string,
  roots: ShadowRoots,
) =>
  getIsNode(element) &&
  getComposedChain(element, roots).elements.some((one) =>
    one.matches(selectors),
  )

/**
 * An element that is not on the page by its own marks and slot: under
 * `data-agent-hidden`, not rendered, taken out of its document, or in
 * a removed frame. CSS never hides a control's entry; it hides only
 * its name (see `getIsSourceExposed`).
 */
const getIsComposedHidden = (
  element: unknown,
  roots: ShadowRoots,
) => {
  if (!getIsNode(element) || !getIsElement(element)) {
    return false
  }

  try {
    return readPageChain(element, roots) === null
  } catch {
    return true
  }
}

/** Makes mark checks follow the composed tree. Idempotent. */
export const installComposedTree = () => {
  // Logged with the page's marks, so a mark a later callback in the
  // read sets, such as `inert` on a host inside a shadow root, which
  // the document's observer cannot see, throws the read away.
  installMarkReader((element, selectors) => {
    const roots = getReadRoots()

    const hasMark = getHasComposedMark(
      element,
      selectors,
      roots,
    )

    samplePage(
      element,
      `mark:${selectors}`,
      hasMark,
      () =>
        getHasComposedMark(element, selectors, roots) !==
        hasMark,
    )

    return hasMark
  })

  installComposedMarks({
    getHasMark: getHasComposedMark,
    getIsDomElement: (element) =>
      getIsNode(element) && getIsElement(element),
    getIsHidden: getIsComposedHidden,
  })
}
