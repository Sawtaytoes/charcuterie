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
  readOncePerRead,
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

const getIsSvg = (node: Node): node is SVGElement =>
  getIsElement(node) && node.namespaceURI === SVG_NAMESPACE

/**
 * The children that name or describe their SVG element: a `<title>`
 * names it, and a `<desc>` describes it. Neither ever has a box.
 */
const SVG_NAMING_CHILDREN = new Set(["desc", "title"])

const getIsSvgNamingChild = (element: Element) =>
  getIsSvg(element) &&
  SVG_NAMING_CHILDREN.has(element.localName)

/** An SVG `<desc>`, which describes its element and names nothing. */
export const getIsSvgDescription = (element: Element) =>
  getIsSvg(element) && element.localName === "desc"

const TEXT_NODE = 3

/**
 * Whether the browser gave `element` a box, and draws it: it has a
 * client rect, of any size, and `checkVisibility` says it is not under
 * `display: none` or `content-visibility: hidden`, nor content
 * `content-visibility: auto` skips offscreen, which Chromium's name
 * leaves out too. The stricter of the two decides: an SVG element in
 * `defs` has no rect, and an element under `content-visibility: hidden`
 * keeps one. `checkVisibility` is false without a box, so outside SVG
 * it alone is asked. Where it is missing, the rect decides. Asked once
 * for each element in a read.
 */
const getHasBox = (element: Element, isUnderSvg: boolean) =>
  readOncePerRead(element, `box:${isUnderSvg}`, () => {
    // Missing in older browsers, where the rect alone decides.
    const isVisible =
      typeof element.checkVisibility !== "function"
        ? null
        : element.checkVisibility({
            contentVisibilityAuto: true,
          })

    if (isVisible === false) {
      return false
    }

    // `checkVisibility` alone decides for HTML: it is false without a
    // box. Under SVG it is not: an element in `defs` passes it.
    if (isVisible && !isUnderSvg) {
      return true
    }

    const [rect] = element.getClientRects()

    return (
      rect !== undefined &&
      // A `<use>` draws only what it points at: with nothing to draw,
      // its box is empty, and it is not drawn.
      (!getIsSvg(element) ||
        element.localName !== "use" ||
        rect.width > 0 ||
        rect.height > 0)
    )
  })

/**
 * Whether the document has a layout engine at all: a browser gives its
 * root element a box. A DOM with none, such as jsdom, cannot say what
 * is shown, so every source there is hidden.
 */
const getHasLayoutEngine = (document: Document) =>
  readOncePerRead(
    document,
    "layout",
    () =>
      (document.documentElement?.getClientRects().length ??
        0) > 0,
  )

/**
 * Form controls that draw their own content, from their value or
 * their chosen option: what is under one is judged by its box.
 */
const SELF_DRAWN_CONTROLS = new Set(["select", "textarea"])

const getIsSelfDrawnControl = (element: Element) =>
  element.namespaceURI === HTML_NAMESPACE &&
  SELF_DRAWN_CONTROLS.has(element.localName)

const getIsHtml = (element: Element, localName: string) =>
  element.namespaceURI === HTML_NAMESPACE &&
  element.localName === localName

/**
 * Whether `parent` draws `child`, a node with no box of its own, such
 * as text or a `display: contents` element, whose box is `parent`'s.
 * Layout cannot say, so this does, and shows less when unsure:
 *
 * - A closed `<details>` draws its first `<summary>` alone.
 * - `content-visibility: auto` skips its content offscreen, and then
 *   draws none of it (see `getIsSkipping`).
 * - A `<title>` or a `<desc>` gives its own text, and nothing an
 *   element inside it holds.
 */
const getIsDrawnIn = (
  child: Node,
  parent: Element,
  above: readonly Element[],
) => {
  if (getIsHtml(parent, "details")) {
    return (
      parent.hasAttribute("open") ||
      child === findSummary(parent)
    )
  }

  if (getIsSvgNamingChild(parent)) {
    return child.nodeType === TEXT_NODE
  }

  return (
    readStyle(parent).contentVisibility !== "auto" ||
    !getIsSkipping(parent, above)
  )
}

/**
 * Whether a `content-visibility: auto` region skips its content now.
 * Its content skips as one, so the first element it renders with a
 * box, through `display: contents` elements, slots, and open roots,
 * answers: it passes `checkVisibility`, and fails it once skipped
 * content counts. The search stops at that element, so a nested
 * region, which skips on its own, is never entered. A region that
 * renders no such element, such as one holding text alone, is drawn
 * only when it is strictly onscreen (see `getIsStrictlyOnscreen`).
 * `above` is the chain the region renders under. Asked once for each
 * region in a read.
 */
const getIsSkipping = (
  region: Element,
  above: readonly Element[],
): boolean =>
  readOncePerRead(region, "skipping", () => {
    const pending = getRenderedChildren(region).reverse()

    for (
      let element = pending.pop();
      element !== undefined;
      element = pending.pop()
    ) {
      if (typeof element.checkVisibility !== "function") {
        return true
      }

      if (element.checkVisibility()) {
        return !element.checkVisibility({
          contentVisibilityAuto: true,
        })
      }

      // Only a `display: contents` element, which has no box,
      // holds one below it.
      if (readStyle(element).display === "contents") {
        pending.push(
          ...getRenderedChildren(element).reverse(),
        )
      }
    }

    return !getIsStrictlyOnscreen(region, above)
  })

/** A box by its edges, in one document's viewport coordinates. */
type Edges = {
  bottom: number
  left: number
  right: number
  top: number
}

const intersectEdges = (
  one: Edges,
  other: Edges,
): Edges => ({
  bottom: Math.min(one.bottom, other.bottom),
  left: Math.max(one.left, other.left),
  right: Math.min(one.right, other.right),
  top: Math.max(one.top, other.top),
})

const getHasArea = ({ bottom, left, right, top }: Edges) =>
  right > left && bottom > top

/** A document's viewport, its scrollbars left out. */
const readViewportEdges = (document: Document): Edges => {
  const { clientHeight = 0, clientWidth = 0 } =
    document.documentElement ?? {}

  return {
    bottom: clientHeight,
    left: 0,
    right: clientWidth,
    top: 0,
  }
}

/**
 * An element's padding box, where its overflow clips, from its border
 * box, scaled as an axis-aligned transform scales it. `null` when it
 * has no layout size to scale by.
 */
const readPaddingEdges = (
  element: Element,
): Edges | null => {
  const { offsetHeight, offsetWidth } = element as Partial<
    Pick<HTMLElement, "offsetHeight" | "offsetWidth">
  >

  if (!offsetWidth || !offsetHeight) {
    return null
  }

  const box = element.getBoundingClientRect()

  const scaleX = box.width / offsetWidth

  const scaleY = box.height / offsetHeight

  const left = box.left + element.clientLeft * scaleX

  const top = box.top + element.clientTop * scaleY

  return {
    bottom: top + element.clientHeight * scaleY,
    left,
    right: left + element.clientWidth * scaleX,
    top,
  }
}

/**
 * `edges`, in a frame document's viewport, in its frame element's
 * document's: placed at the frame's content box, and scaled as the
 * frame is. `null` when the frame has no layout size.
 */
const mapFromFrame = (
  edges: Edges,
  frame: Element,
): Edges | null => {
  const padding = readPaddingEdges(frame)

  if (!padding) {
    return null
  }

  const box = frame.getBoundingClientRect()

  const { offsetHeight, offsetWidth } = frame as HTMLElement

  const scaleX = box.width / offsetWidth

  const scaleY = box.height / offsetHeight

  const style = readStyle(frame)

  const left =
    padding.left +
    Number.parseFloat(style.paddingLeft) * scaleX

  const top =
    padding.top +
    Number.parseFloat(style.paddingTop) * scaleY

  return {
    bottom: top + edges.bottom * scaleY,
    left: left + edges.left * scaleX,
    right: left + edges.right * scaleX,
    top: top + edges.top * scaleY,
  }
}

/** Values of `contain` that clip what an element paints. */
const PAINT_CONTAINMENT = /\b(?:paint|strict|content)\b/

/** Whether an element clips what renders below it to its box. */
const getIsClipping = (style: CSSStyleDeclaration) =>
  style.overflowX !== "visible" ||
  style.overflowY !== "visible" ||
  PAINT_CONTAINMENT.test(style.contain) ||
  style.contentVisibility !== "visible"

/**
 * A 2D transform that keeps edges along the axes, as a scale or a
 * translation does, so a box's edges map to edges.
 */
const AXIS_ALIGNED_TRANSFORM =
  /^matrix\([^,]+,\s*0,\s*0,\s*[^,]+,[^,]+,[^,]+\)$/

/**
 * Whether an element changes what is drawn in a way edges cannot
 * follow: a clip path, a mask, a `clip`, a transform that turns or
 * skews, or a position that escapes the clips above it.
 */
const getIsUnfollowable = (style: CSSStyleDeclaration) =>
  style.clipPath !== "none" ||
  (style.maskImage !== "" && style.maskImage !== "none") ||
  (style.mask !== "" && style.mask !== "none") ||
  style.clip !== "auto" ||
  style.position === "fixed" ||
  style.position === "sticky" ||
  (style.rotate !== "" && style.rotate !== "none") ||
  (style.transform !== "none" &&
    !AXIS_ALIGNED_TRANSFORM.test(style.transform))

/**
 * Whether a `content-visibility: auto` region that renders no element
 * to ask is certainly drawn. Chromium draws a region whose box meets
 * the viewport grown by a margin, after the clips above it; so a box
 * with an area that still meets the viewport, with no margin, after
 * every clip above it is drawn there too. Every clip is its element's
 * padding box, at most what Chromium clips to. What edges cannot
 * follow counts as undrawn: a clip path, a mask, a `clip`, a turning
 * transform, a fixed or sticky position, SVG, a region above that
 * skips, a frame above that cannot be read, and a custom element above
 * whose closed root, if it has one, the chain cannot see. So this can
 * show less than Chromium, never more: text alone in a region just
 * below the fold, which Chromium draws, is hidden.
 */
const getIsStrictlyOnscreen = (
  region: Element,
  above: readonly Element[],
) => {
  if (getIsUnfollowable(readStyle(region))) {
    return false
  }

  let { ownerDocument: document } = region

  let edges = intersectEdges(
    region.getBoundingClientRect(),
    readViewportEdges(document),
  )

  let below: Element = region

  for (const [index, element] of above.entries()) {
    if (!getHasArea(edges)) {
      return false
    }

    if (element.ownerDocument !== document) {
      const mapped =
        document.defaultView?.frameElement === element
          ? mapFromFrame(edges, element)
          : null

      if (!mapped) {
        return false
      }

      document = element.ownerDocument

      edges = intersectEdges(
        mapped,
        readViewportEdges(document),
      )
    } else if (
      below.parentElement === element &&
      element.shadowRoot === null &&
      element.localName.includes("-")
    ) {
      // A custom element may hold a closed root no region names, whose
      // clips the chain cannot see.
      return false
    }

    const style = readStyle(element)

    if (getIsSvg(element) || getIsUnfollowable(style)) {
      return false
    }

    if (
      style.contentVisibility === "auto" &&
      getIsSkipping(element, above.slice(index + 1))
    ) {
      return false
    }

    if (getIsClipping(style)) {
      const padding = readPaddingEdges(element)

      if (!padding) {
        return false
      }

      edges = intersectEdges(edges, padding)
    }

    below = element
  }

  // The chain ends at the top window, unless a frame above could not
  // be read.
  const view = document.defaultView

  return (
    getHasArea(edges) &&
    view !== null &&
    view.parent === view
  )
}

/**
 * The elements `element` renders, as far as can be seen: an open
 * root's, a filled slot's assigned elements, or else its children. A
 * closed root's host renders what cannot be seen, and its children,
 * which then render in no slot or in one, are asked as they are.
 */
const getRenderedChildren = (
  element: Element,
): Element[] =>
  element.shadowRoot
    ? [...element.shadowRoot.children]
    : getIsShadowSlot(element) &&
        element.assignedNodes().length > 0
      ? element.assignedElements()
      : [...element.children]

/**
 * Whether what is drawn decides nothing for `node`: each node with no
 * box of its own, from `node` up to the first element with one, is
 * drawn in the element above it. Every source checks this, laid out or
 * not.
 */
const getIsContentDrawn = (
  node: Node,
  elements: readonly Element[],
) => {
  let child: Node = node

  for (const [index, element] of elements.entries()) {
    if (element === node) {
      if (!getIsBoxless(element)) {
        return true
      }

      continue
    }

    if (
      !getIsDrawnIn(
        child,
        element,
        elements.slice(index + 1),
      ) ||
      // An element in a `<title>` or `<desc>`, at any depth, gives
      // nothing.
      elements
        .slice(index)
        .some(
          (above, aboveIndex) =>
            getIsSvgNamingChild(above) &&
            !(
              aboveIndex === 0 &&
              child.nodeType === TEXT_NODE
            ),
        )
    ) {
      return false
    }

    if (!getIsBoxless(element)) {
      return true
    }

    child = element
  }

  return true
}

/**
 * An element the browser never gives a box of its own: a `<title>`, a
 * `<desc>`, or a `display: contents` element, a slot by default. Each
 * is drawn, or not, in the element above it.
 */
const getIsBoxless = (element: Element) =>
  getIsSvgNamingChild(element) ||
  readStyle(element).display === "contents"

/**
 * Whether the browser lays out `node`, as far as layout can tell, along
 * the chain it renders under. The engine copies none of the rules
 * that decide what renders, such as an SVG `<switch>`'s branch or a
 * shadow root's slots: it asks the browser.
 *
 * - An element is laid out when it has a box. A boxless one is judged
 *   by the first element above it with a box.
 * - Text that holds more than white space, which can collapse to
 *   nothing, needs a client rect of its own too, unless it is a
 *   `<title>`'s or a `<desc>`'s: light-DOM text a closed root renders
 *   in no slot sits in a laid-out host and has none.
 * - What is under a `<select>` or a `<textarea>` is judged by the
 *   control's box: the control draws its options or its value itself.
 *
 * A zero-size box is a box: an empty `<g>` or a 0-width span keeps its
 * text, as Chromium's name does. A `<use>` with an empty box is the
 * one exception: it draws nothing.
 */
const getIsLaidOut = (
  node: Node,
  elements: readonly Element[],
) => {
  const isUnderSvg = elements.some(getIsSvg)

  const control = elements.find(getIsSelfDrawnControl)

  if (control) {
    return getHasBox(control, isUnderSvg)
  }

  if (
    node.nodeType === TEXT_NODE &&
    (node.nodeValue ?? "").trim() !== "" &&
    !elements.some(getIsSvgNamingChild) &&
    !getIsTextDrawn(node as Text, elements[0])
  ) {
    return false
  }

  const boxed = elements.find(
    (element) => !getIsBoxless(element),
  )

  return boxed !== undefined && getHasBox(boxed, isUnderSvg)
}

/**
 * HTML elements that cannot hold a shadow root and draw their text
 * whenever they are drawn: text in one needs no rect of its own. Any
 * other parent's text is measured. Only a shortcut: leaving an element
 * out costs time, never what is shown.
 */
const TEXT_PARENTS = new Set([
  "a",
  "abbr",
  "b",
  "button",
  "caption",
  "code",
  "dd",
  "dt",
  "em",
  "figcaption",
  "i",
  "kbd",
  "label",
  "legend",
  "li",
  "mark",
  "q",
  "s",
  "small",
  "strong",
  "sub",
  "summary",
  "sup",
  "td",
  "th",
  "time",
  "u",
])

/**
 * Whether the browser drew a text node, as its parent's other text:
 * a parent renders all its text, or, holding a shadow root, slots all
 * of it in one default slot or none. So one rect is measured for each
 * parent in a read.
 */
const getIsTextDrawn = (
  text: Text,
  parent: Element | undefined,
) =>
  parent === undefined
    ? getHasTextRect(text)
    : (parent.namespaceURI === HTML_NAMESPACE &&
        TEXT_PARENTS.has(parent.localName)) ||
      readOncePerRead(parent, "textDrawn", () =>
        getHasTextRect(text),
      )

const ranges = new WeakMap<Document, Range>()

/** Whether the browser drew any of a text node's text. */
const getHasTextRect = (text: Text) => {
  const document = text.ownerDocument

  // One range for each document, moved to each text node.
  const range =
    ranges.get(document) ?? document.createRange()

  ranges.set(document, range)

  range.selectNodeContents(text)

  return range.getClientRects().length > 0
}

/** The first `<summary>` of a `<details>`: the one it draws closed. */
const findSummary = (details: Element) =>
  Array.from(details.children).find((one) =>
    getIsHtml(one, "summary"),
  )

/**
 * Whether `node` sits in a closed `<details>`, at any depth, other than
 * in its summary.
 */
const getIsInClosedDetails = (
  node: Node,
  elements: readonly Element[],
) => {
  let child: Node = node

  for (const element of elements) {
    if (element === node) {
      continue
    }

    if (
      getIsHtml(element, "details") &&
      !element.hasAttribute("open") &&
      child !== findSummary(element)
    ) {
      return true
    }

    child = element
  }

  return false
}

/**
 * A closed panel, which lays out nothing below it: `hidden`,
 * `display: none`, or `content-visibility: hidden`.
 */
const getIsUnlaidPanel = (element: Element) =>
  getIsClosed(element) ||
  readStyle(element).contentVisibility === "hidden"

/**
 * Whether a source under a closed panel, where the browser lays out
 * nothing, might be one it would not draw: the rules layout would have
 * answered, judged from the DOM, failing closed.
 *
 * - Anything under SVG, HTML in a `foreignObject` included: only
 *   layout knows what SVG draws.
 * - Anything in a closed `<details>` but its summary.
 * - An element no slot renders: the browser gives it no computed
 *   style, so its `display` reads empty.
 * - Text whose parent may hold a closed root no region names, which
 *   may render it in no slot: a custom element with no root the read
 *   knows, or any element with a child named for a slot or one the
 *   browser gives no style. A built-in element whose closed root no
 *   region names, holding text alone, cannot be told apart from one
 *   with no root, so its text shows.
 */
const getIsUndrawnWithoutLayout = (
  node: Node,
  elements: readonly Element[],
  roots: ShadowRoots,
) => {
  const [nearest] = elements

  if (
    nearest === undefined ||
    elements.some(getIsSvg) ||
    getIsInClosedDetails(node, elements) ||
    readStyle(nearest).display === ""
  ) {
    return true
  }

  return (
    node.nodeType === TEXT_NODE &&
    getOwnRoot(nearest, roots) === null &&
    (nearest.localName.includes("-") ||
      Array.from(nearest.children).some(
        (child) =>
          child.hasAttribute("slot") ||
          readStyle(child).display === "",
      ))
  )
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

/**
 * Each element's computed style, kept with the window that made it. A
 * computed style is live: each value reads as it is now, so one kept
 * declaration serves every read, and making one is the costly part.
 */
const styles = new WeakMap<
  Element,
  { style: CSSStyleDeclaration; view: Window }
>()

const readStyle = (element: Element) => {
  const view = element.ownerDocument.defaultView

  if (!view) {
    throw new Error("no computed style")
  }

  const kept = styles.get(element)

  if (kept?.view === view) {
    return kept.style
  }

  const style = view.getComputedStyle(element)

  styles.set(element, { style, view })

  return style
}

/**
 * Whether `node` is exposed: whether its text may name the control, or,
 * for the control itself, whether it may be named at all. Every name
 * source uses it, the control's own `aria-label` and text included. It
 * reads attributes and computed styles only, never a stylesheet.
 *
 * - A node that is not on the page is never exposed: one taken out of
 *   its document, one in a removed frame, one no slot renders, and one
 *   under `data-agent-hidden`.
 * - **A node the browser does not lay out is never exposed**, as
 *   `getIsLaidOut` asks it: one in an SVG `defs` or `<switch>` branch
 *   the browser did not draw, one under a closed `<details>`, or
 *   light-DOM text a shadow root renders in no slot. Under a closed
 *   panel the control shares, nothing is laid out, so there layout is
 *   not asked, and a source under an SVG element is hidden.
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

    if (!elements || elements.some(getIsAriaHidden)) {
      return false
    }

    // Between the node and the control's chain.
    const own = elements.filter(
      (element) => !controlChain.has(element),
    )

    if (
      own.some(getIsClosed) ||
      !getIsContentDrawn(node, elements)
    ) {
      return false
    }

    // What the browser does not lay out is not shown, with one
    // exception. Under a closed panel the control shares, nothing is
    // laid out, so layout cannot tell, and only there what layout would
    // have caught is judged from the DOM, failing closed. With no layout
    // engine at all, nothing can be known to be shown.
    if (
      !getIsLaidOut(node, elements) &&
      (!getHasLayoutEngine(
        node.ownerDocument as Document,
      ) ||
        !elements.some(
          (element) =>
            controlChain.has(element) &&
            getIsUnlaidPanel(element),
        ) ||
        getIsUndrawnWithoutLayout(node, elements, roots))
    ) {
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
