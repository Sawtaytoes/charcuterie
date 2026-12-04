/**
 * The tree a person sees, which both a name's sources and an element's
 * marks are judged by. A slotted node renders under the slot it is
 * assigned to, then that slot's shadow tree, then the shadow host; a
 * same-origin iframe's document renders under its `<iframe>`. A node a
 * shadow root assigns to no slot does not render, and neither does a
 * slot's fallback content while nodes are assigned to the slot.
 *
 * Code outside a **closed** shadow root cannot learn which slot a node
 * is assigned to, so the component that made the root names it in
 * `roots`. Framework-free; it reads the DOM and runs no page callback.
 * Part of the engine: `createAgentBridge` installs it for mark checks.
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

/** Makes mark checks follow the composed tree. Idempotent. */
export const installComposedTree = () => {
  installComposedMarks(getHasComposedMark)
}
