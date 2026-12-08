import { getTabbableOptions } from "@floating-ui/react/utils"
import { tabbable } from "tabbable"

/**
 * The elements the user has focused, newest last, so a closing panel
 * can find somewhere real to send focus when its opener has gone.
 *
 * floating-ui keeps a list like this, but it is private, and a panel
 * that passes its own `returnFocus` target no longer falls back to it.
 *
 * Weak references, so a removed element is not kept alive by the list.
 */
const LIMIT = 20

/**
 * An element that can hold focus: HTML, or SVG, such as a link in a
 * chart.
 */
export type FocusTarget = HTMLElement | SVGElement

let history: WeakRef<FocusTarget>[] = []

const remember = (event: FocusEvent) => {
  const { target } = event

  if (
    !(
      target instanceof HTMLElement ||
      target instanceof SVGElement
    ) ||
    target === target.ownerDocument.body
  ) {
    return
  }

  history = [
    ...history.filter((entry) => {
      const element = entry.deref()

      return element !== undefined && element !== target
    }),
    new WeakRef(target),
  ].slice(-LIMIT)
}

// Installed when the module first loads in a browser, so an element
// focused before any panel ever opened, such as a menu's trigger, is
// already in the list. Nothing runs on the server.
if (typeof document !== "undefined") {
  document.addEventListener("focusin", remember, true)
}

const PORTAL_SELECTOR = "[data-floating-ui-portal]"

/**
 * Whether `element` belongs to a panel that is closing: it is inside
 * the panel, or inside a popover, picker, or menu the panel opened.
 *
 * floating-ui puts a nested portal inside the portal around it, so a
 * panel's portal node holds everything the panel's React subtree
 * portalled. The portals around `element` are checked from the inside
 * out, and the first that holds an overlay panel of its own decides:
 * portal node, then `OverlayPanel`'s centring layer, then the panel.
 * A modal rendered inside a closing modal's content is still open
 * while its parent leaves, and its elements are not closing.
 */
const isInClosingPanel = (element: Element): boolean => {
  if (element.closest("[data-overlay-exiting]") !== null) {
    return true
  }

  for (
    let portal = element.closest(PORTAL_SELECTOR);
    portal !== null;
    portal =
      portal.parentElement?.closest(PORTAL_SELECTOR) ?? null
  ) {
    const ownPanel = portal.querySelector(
      ":scope > * > [data-overlay-panel]",
    )

    if (ownPanel !== null) {
      return ownPanel.hasAttribute("data-overlay-exiting")
    }
  }

  return false
}

/**
 * Whether focus can land on `element` once `panel` has closed: it is
 * still in the page, enabled, and rendered; it does not belong to the
 * closing panel or to any other panel that is leaving; and it is not
 * inside anything else that is `inert`, such as a menu that is still
 * leaving.
 *
 * An `inert` overlay panel does not rule an element out: a lower panel
 * that the closing one covered is still `inert` at the moment this is
 * read, and is turned back on in the same commit.
 */
const isReturnable = (
  element: FocusTarget | null | undefined,
  panel: HTMLElement | null,
): element is FocusTarget => {
  if (
    element?.isConnected !== true ||
    element === element.ownerDocument.body ||
    (panel?.contains(element) ?? false) ||
    isInClosingPanel(element) ||
    element.matches(":disabled")
  ) {
    return false
  }

  // `visibilityProperty`, or an element under `visibility: hidden`
  // counts as visible, and refuses the focus it is sent.
  if (
    typeof element.checkVisibility === "function" &&
    !element.checkVisibility({ visibilityProperty: true })
  ) {
    return false
  }

  const inertAncestor = element.closest("[inert]")

  return (
    inertAncestor === null ||
    inertAncestor.hasAttribute("data-overlay-panel")
  )
}

/**
 * Input types that do not bring up an on-screen keyboard.
 */
const KEYLESS_INPUT_TYPES = new Set([
  "button",
  "checkbox",
  "color",
  "file",
  "image",
  "radio",
  "range",
  "reset",
  "submit",
])

/**
 * Whether focusing `element` brings up the keyboard on a phone. The
 * history fallback skips these: the user left that field, and did not
 * ask to type in it again.
 */
const isTextEntry = (element: FocusTarget): boolean =>
  element instanceof HTMLTextAreaElement ||
  (element instanceof HTMLElement &&
    element.isContentEditable) ||
  (element instanceof HTMLInputElement &&
    !KEYLESS_INPUT_TYPES.has(element.type))

/**
 * Whether `element` is in a toast, which sits above the modals and
 * takes focus while they are open.
 */
const isInToast = (element: Element): boolean =>
  element.closest("[data-charcuterie-toast-region]") !==
  null

/**
 * Whether `element` is an overlay panel that is still open: in the
 * page, and not leaving.
 */
const isOpenPanel = (element: HTMLElement): boolean =>
  element.isConnected &&
  element.hasAttribute("data-overlay-panel") &&
  !isInClosingPanel(element)

/**
 * The part of the page that belongs to `panel`: its portal node, which
 * also holds the portals of the popovers, pickers, and menus opened
 * from inside it.
 */
const getPanelScope = (panel: HTMLElement): HTMLElement =>
  panel.closest<HTMLElement>(PORTAL_SELECTOR) ?? panel

/**
 * The element with focus, inside any open shadow roots, where
 * `activeElement` reports only the host.
 */
const getDeepActiveElement = (
  document: Document,
): Element | null => {
  let active = document.activeElement

  while (active?.shadowRoot?.activeElement != null) {
    active = active.shadowRoot.activeElement
  }

  return active
}

/**
 * Whether focus is nowhere the user can use it: on the body, on an
 * element that has gone, inside something `inert`, or in a panel that
 * is closing, including a popover that panel opened. Any element
 * counts, an SVG one included.
 */
const isFocusLost = (document: Document): boolean => {
  const active = document.activeElement

  return (
    active === null ||
    active === document.body ||
    !active.isConnected ||
    active.closest("[inert]") !== null ||
    isInClosingPanel(active)
  )
}

/**
 * The newest element in the history that `scope` holds and that can
 * take focus again, skipping text fields.
 */
const findLatestFocusedIn = (
  scope: HTMLElement,
): FocusTarget | null => {
  for (
    let index = history.length - 1;
    index >= 0;
    index -= 1
  ) {
    const element = history[index]?.deref()

    if (
      isReturnable(element, null) &&
      !isTextEntry(element) &&
      scope.contains(element)
    ) {
      return element
    }
  }

  return null
}

/**
 * Focuses the first of `candidates` that takes focus, and reports
 * whether one did. Each is tried, not trusted: `focus()` does nothing
 * on an element that cannot hold focus, so whether focus moved covers
 * every reason it might not.
 *
 * `activeElement` reports a shadow host, so a control inside a shadow
 * root is compared at the deepest level, and a host that hands focus
 * into its shadow root (`delegatesFocus`) at the top.
 */
const focusFirstThatTakes = (
  ownerDocument: Document,
  candidates: (HTMLElement | SVGElement | null)[],
): boolean =>
  candidates.some((candidate) => {
    if (candidate === null) {
      return false
    }

    candidate.focus({ preventScroll: true })

    return (
      ownerDocument.activeElement === candidate ||
      getDeepActiveElement(ownerDocument) === candidate
    )
  })

/**
 * Brings focus back into `panel`, a modal that has just become the top
 * of its stack again, when the panel that covered it did not.
 *
 * It acts when focus is lost, is on page content behind the modal, or
 * is on the panel element itself, where floating-ui puts it when it
 * found nothing in the panel to focus. Focus on a control in the
 * panel, in a popover or picker it opened, or on a toast stays where
 * it is: the user put it there.
 *
 * It tries, in order: the control the user last used in the panel,
 * `preferred` (the panel's `initialFocus`), the panel's tab order, and
 * the panel itself. The tab order is floating-ui's own, the same
 * `tabbable` and options its focus manager uses for initial focus.
 */
export const focusInsidePanel = ({
  panel,
  preferred,
}: {
  panel: HTMLElement
  preferred: HTMLElement | null | undefined
}): void => {
  const { ownerDocument } = panel

  if (!panel.isConnected) {
    return
  }

  const scope = getPanelScope(panel)

  const active = ownerDocument.activeElement

  if (
    !isFocusLost(ownerDocument) &&
    active !== null &&
    active !== panel &&
    (scope.contains(active) || isInToast(active))
  ) {
    return
  }

  focusFirstThatTakes(ownerDocument, [
    findLatestFocusedIn(scope),
    preferred != null && panel.contains(preferred)
      ? preferred
      : null,
    // SVG elements included, such as a link in a chart.
    ...tabbable(panel, getTabbableOptions()).filter(
      (element) =>
        !element.hasAttribute(
          "data-floating-ui-focus-guard",
        ),
    ),
    panel,
  ])
}

/**
 * Where a closing panel sends focus when it closes over another panel.
 *
 * `belowPanels` are the other panels on this panel's stack, newest
 * first (`OverlayStack`'s `findPanelsBelow`). The first that is still
 * open becomes the top, and it is where the user goes back to, so the
 * target must be in it, or in a popover or picker it opened: the
 * opener if it is there, then the history there (not text fields),
 * and last the panel itself, which floating-ui turns into the panel's
 * first tabbable element. Focus never goes out to the page behind the
 * stack, even when the opener has gone, such as a confirm that deleted
 * the row whose button opened it.
 *
 * When no panel below is open, this returns `null`, and the closing
 * panel's own check sends focus to the page once React has finished
 * the commit (`restoreLostFocus`). Decided here, before the commit
 * ends, a page target would be chosen before a modal that opens in the
 * same update is in the page, and focus would visit the page on its
 * way into that modal.
 *
 * This is read before React has finished the commit. A target can
 * still be removed, or stop taking focus, before focus is sent, and a
 * panel closing in the same update may not be marked as closing yet.
 * So the panel that becomes the top takes focus itself if it did not
 * arrive (`focusInsidePanel`).
 */
export const findReturnFocusTarget = ({
  belowPanels,
  opener,
  panel,
}: {
  belowPanels: HTMLElement[]
  opener: FocusTarget | null
  panel: HTMLElement | null
}): FocusTarget | null => {
  const container = belowPanels.find(isOpenPanel) ?? null

  if (container === null) {
    return null
  }

  const scope = getPanelScope(container)

  if (
    opener === null ||
    opener === opener.ownerDocument.body
  ) {
    return container
  }

  // Only an opener inside the stack, so never one in a toast: a toast
  // leaves on its own timer, and focus left there would fall out of
  // the stack when it goes.
  if (
    isReturnable(opener, panel) &&
    scope.contains(opener)
  ) {
    return opener
  }

  for (
    let index = history.length - 1;
    index >= 0;
    index -= 1
  ) {
    const element = history[index]?.deref()

    if (
      isReturnable(element, panel) &&
      !isTextEntry(element) &&
      scope.contains(element)
    ) {
      return element
    }
  }

  return container
}

/**
 * The closing panel's own check, once React has finished the commit.
 * If focus is lost, it sends focus back: to the element that opened
 * the panel, or else to the most recently focused element that is not
 * a text field. Each is tried in turn until one takes focus, so an
 * opener that can no longer hold focus, such as a link whose `href`
 * was removed, does not end the search.
 *
 * When no other overlay panel is open and shown, those elements are on
 * the page. When others are, only elements inside them, or inside a
 * popover one of them opened, are tried: modals open together without
 * an `OverlayStackProvider`, where the other panel never takes focus
 * itself. Focus is otherwise left for the other panel to take: a panel
 * left on a stack does (`focusInsidePanel`), and a panel that opened
 * in the same update moves focus to its initial focus. The document is
 * read rather than the stack, because there may be no stack, and a
 * stack can be a commit behind the page.
 */
export const restoreLostFocus = ({
  isOnStack,
  opener,
  panel,
}: {
  /** Whether the panel is on an `OverlayStackProvider`'s stack. */
  isOnStack: boolean
  opener: FocusTarget | null
  panel: HTMLElement | null
}): void => {
  // A panel that opened while nothing had focus leaves focus where it
  // is, as `findReturnFocusTarget` does.
  if (
    opener === null ||
    opener === opener.ownerDocument.body ||
    !isFocusLost(opener.ownerDocument)
  ) {
    return
  }

  const otherScopes = [
    ...opener.ownerDocument.querySelectorAll<HTMLElement>(
      "[data-overlay-panel]",
    ),
  ]
    .filter(
      (element) =>
        element !== panel &&
        isOpenPanel(element) &&
        // A panel kept in the page but not shown, under
        // `display: none` or `visibility: hidden`, cannot take focus.
        (typeof element.checkVisibility !== "function" ||
          element.checkVisibility({
            visibilityProperty: true,
          })),
    )
    .map(getPanelScope)

  const isAllowed = (element: FocusTarget) =>
    otherScopes.length === 0 ||
    otherScopes.some((scope) => scope.contains(element))

  const recent = history
    .map((entry) => entry.deref())
    .reverse()
    .filter(
      (element): element is FocusTarget =>
        element !== opener &&
        isReturnable(element, panel) &&
        !isTextEntry(element) &&
        isAllowed(element),
    )

  // An opener in a toast is where the user was, but only off a stack.
  // On a stack, focus goes into the panel left open instead, as
  // `findReturnFocusTarget` chooses, so it is not left on the toast
  // when the toast leaves on its own timer.
  focusFirstThatTakes(opener.ownerDocument, [
    isReturnable(opener, panel) &&
    (isAllowed(opener) || (!isOnStack && isInToast(opener)))
      ? opener
      : null,
    ...recent,
  ])
}
