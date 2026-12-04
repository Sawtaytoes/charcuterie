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

type StyleRuleLike = {
  cssRules?: CSSRuleList
  keyText?: unknown
  selectorText?: unknown
  style?: CSSStyleDeclaration
  styleSheet?: CSSStyleSheet | null
}

const getMatches = (element: Element, selector: string) => {
  try {
    return element.matches(selector)
  } catch {
    // A pseudo-element selector styles no element itself.
    return false
  }
}

/**
 * A rule in `rules` that may set `element`'s `visibility`. A `:host`
 * or `::slotted` rule, and a nested one, count whenever they declare
 * it: their match cannot be tested from here.
 */
const getRulesSetVisibility = (
  rules: CSSRuleList,
  element: Element,
  isNested: boolean,
): boolean =>
  Array.from(rules).some((one) => {
    const rule = one as StyleRuleLike

    // A keyframe applies only through an animation, checked apart.
    if (rule.keyText !== undefined) {
      return false
    }

    if (rule.styleSheet !== undefined) {
      const imported = rule.styleSheet

      return (
        !imported ||
        getRulesSetVisibility(
          imported.cssRules,
          element,
          isNested,
        )
      )
    }

    const selector = rule.selectorText

    const isDeclared =
      rule.style !== undefined &&
      rule.style.getPropertyValue("visibility") !== ""

    if (
      isDeclared &&
      (typeof selector === "string"
        ? isNested ||
          /:host|::slotted/.test(selector) ||
          getMatches(element, selector)
        : isNested)
    ) {
      return true
    }

    return (
      rule.cssRules !== undefined &&
      getRulesSetVisibility(
        rule.cssRules,
        element,
        isNested || typeof selector === "string",
      )
    )
  })

/** The sheets of a document or a shadow root, adopted ones included. */
const readRootSheets = (root: Node): CSSStyleSheet[] => {
  const holder = root as {
    adoptedStyleSheets?: readonly CSSStyleSheet[]
    styleSheets?: StyleSheetList
  }

  return [
    ...(Array.from(
      holder.styleSheets ?? [],
    ) as CSSStyleSheet[]),
    ...(holder.adoptedStyleSheets ?? []),
  ]
}

/**
 * Whether the page sets `element`'s own `visibility`, rather than
 * letting it inherit: in its `style` attribute, in a rule of any sheet
 * along its composed tree that matches it, or in an animation. A
 * computed style cannot tell a `hidden` the element sets from one it
 * inherits, so this reads what the page wrote. A sheet that cannot be
 * read counts as setting it.
 */
const getSetsVisibility = (
  element: Element,
  chain: readonly Element[],
  roots: ShadowRoots,
) => {
  if (
    /visibility/i.test(element.getAttribute("style") ?? "")
  ) {
    return true
  }

  const animations =
    (
      element as {
        getAnimations?: () => readonly Animation[]
      }
    ).getAnimations?.() ?? []

  if (
    animations.some((animation) => {
      const effect = animation.effect as {
        getKeyframes?: () => readonly object[]
      } | null

      return (
        typeof effect?.getKeyframes !== "function" ||
        effect
          .getKeyframes()
          .some((frame) => "visibility" in frame)
      )
    })
  ) {
    return true
  }

  const ownRoot = getOwnRoot(element, roots)

  const scopes = new Set<Node>([
    ...chain.map((one) => one.getRootNode()),
    ...(ownRoot ? [ownRoot] : []),
  ])

  return [...scopes].some((scope) =>
    readRootSheets(scope).some((sheet) => {
      try {
        return getRulesSetVisibility(
          sheet.cssRules,
          element,
          false,
        )
      } catch {
        // Another origin's sheet: what it sets is unknown.
        return true
      }
    }),
  )
}

/**
 * Whether `node` is exposed: whether its text may name the control, or,
 * for the control itself, whether it and its marks are shown at all.
 * The one check every name source, entry mark, and part mark uses.
 *
 * - A node that does not render, or that renders under
 *   `data-agent-hidden`, is never exposed, the control included.
 * - `hidden`, `aria-hidden="true"`, `display: none`,
 *   `visibility: hidden`, and `content-visibility: hidden` hide a
 *   node, **unless the control itself is hidden the same way**, as a
 *   control in a closed tab panel is: then that hiding hides the
 *   whole control, not its name. Hiding the control shares is hiding
 *   on an element it renders under. For `visibility`, which a
 *   descendant can undo, the control's own computed `visibility` must
 *   be hidden too, and the node must take its `visibility` from the
 *   control's chain unchanged: no element between them may set its
 *   own, in a `style` attribute, a matching rule, or an animation,
 *   since a source hidden on its own stays hidden when the panel
 *   opens. `content-visibility` hides an element's
 *   content, not the element, so it is shared only above the control.
 *   So for the control itself, no CSS hides it.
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

    const [start] = elements

    if (
      !start ||
      readStyle(start).visibility === "visible"
    ) {
      return true
    }

    // Hidden at the node. Shown only when the control is hidden too,
    // and the hiding comes from the ancestor they share: nothing
    // between the node and it sets `visibility` of its own.
    const boundary = elements.find((element) =>
      controlChain.has(element),
    )

    return (
      boundary !== undefined &&
      readStyle(control).visibility !== "visible" &&
      readStyle(boundary).visibility !== "visible" &&
      own.every(
        (element) =>
          readStyle(element).visibility !== "visible" &&
          !getSetsVisibility(element, elements, roots),
      )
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
