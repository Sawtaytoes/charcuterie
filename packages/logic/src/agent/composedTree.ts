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
import { installComposedMarks } from "./marks.ts"

export type { ShadowRoots }

export const getIsNode = (value: unknown): value is Node =>
  typeof value === "object" &&
  value !== null &&
  typeof (value as { nodeType?: unknown }).nodeType ===
    "number"

export const getIsElement = (node: Node): node is Element =>
  node.nodeType === ELEMENT_NODE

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
    if (slot.assignedNodes().includes(node as ChildNode)) {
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
  element.localName === "slot" &&
  element.getRootNode().nodeType ===
    DOCUMENT_FRAGMENT_NODE &&
  (element as HTMLSlotElement).assignedNodes().length > 0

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

  if (!parent) {
    return null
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
 * Whether `node` is exposed: whether its text may name the control, or,
 * for the control itself, whether it and its marks are shown at all.
 * The one check every name source, entry mark, and part mark uses. It
 * reads attributes and computed styles only, never a stylesheet.
 *
 * - A node that is not in its document, that does not render, or that
 *   renders under `data-agent-hidden`, is never exposed, the control
 *   included.
 * - **A closed panel keeps its names.** `hidden`, `aria-hidden="true"`,
 *   and `display: none` on an element the control renders under hide
 *   the whole control, not its name, as a closed tab panel does. On
 *   an element between the node and the control's chain, they hide the
 *   node. `content-visibility: hidden` hides an element's content, so
 *   it is shared only above the control.
 * - **A computed `visibility` other than `visible` always hides a
 *   source**, in any panel: a `style`, a rule, or SVG's `visibility`
 *   attribute all set it, and the computed value cannot tell which
 *   element set it. So a custom panel that closes with
 *   `visibility: hidden` has its DOM-derived names withheld until it
 *   opens; a panel should close with `hidden`.
 * - For the control itself, no CSS hides it: its marks are its own.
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
    // A node taken out of the page is not on it, whatever it says.
    if (!node.isConnected) {
      return false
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
      return false
    }

    if (node === control) {
      return true
    }

    // Between the node and the control's chain.
    const own = elements.filter(
      (element) => !controlChain.has(element),
    )

    if (
      own.some(
        (element) =>
          getIsHiddenFromPeople(element) ||
          readStyle(element).display === "none",
      )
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
    const [start] = elements

    return (
      start !== undefined &&
      readStyle(start).visibility === "visible"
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
 * An element that is not exposed by its own marks and slot: under
 * `data-agent-hidden`, or not rendered. CSS never hides the element
 * itself; see `getIsSourceExposed`.
 */
const getIsComposedHidden = (
  element: unknown,
  roots: ShadowRoots,
) =>
  getIsNode(element) &&
  getIsElement(element) &&
  // The control's chain is used only for other nodes.
  !getIsSourceExposed(element, {
    control: element,
    controlChain: new Set(),
    roots,
  })

/** Makes mark checks follow the composed tree. Idempotent. */
export const installComposedTree = () => {
  installComposedMarks({
    getHasMark: getHasComposedMark,
    getIsDomElement: (element) =>
      getIsNode(element) && getIsElement(element),
    getIsHidden: getIsComposedHidden,
  })
}
