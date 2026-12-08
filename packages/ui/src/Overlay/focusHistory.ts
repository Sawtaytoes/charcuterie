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

let history: WeakRef<HTMLElement>[] = []

const remember = (event: FocusEvent) => {
  const { target } = event

  if (
    !(target instanceof HTMLElement) ||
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

/**
 * Whether focus can land on `element` once `panel` has closed: it is
 * still in the page, enabled, and rendered; it is outside the closing
 * panel and outside any panel that is itself leaving; and it is not
 * inside anything else that is `inert`, such as a menu that is still
 * leaving.
 *
 * An `inert` overlay panel does not rule an element out: a lower panel
 * that the closing one covered is still `inert` at the moment this is
 * read, and is turned back on in the same commit.
 */
const isReturnable = (
  element: HTMLElement | null | undefined,
  panel: HTMLElement | null,
): element is HTMLElement => {
  if (
    element?.isConnected !== true ||
    element === element.ownerDocument.body ||
    (panel?.contains(element) ?? false) ||
    element.closest("[data-overlay-exiting]") !== null ||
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
const isTextEntry = (element: HTMLElement): boolean =>
  element instanceof HTMLTextAreaElement ||
  element.isContentEditable ||
  (element instanceof HTMLInputElement &&
    !KEYLESS_INPUT_TYPES.has(element.type))

/**
 * Whether `element` is an overlay panel that is still open: in the
 * page, and not leaving.
 */
const isOpenPanel = (element: HTMLElement): boolean =>
  element.isConnected &&
  element.hasAttribute("data-overlay-panel") &&
  element.closest("[data-overlay-exiting]") === null

/**
 * Elements that can take focus, before the checks only `focus()`
 * itself can make: disabled, hidden, `inert`, and the rest.
 */
const FOCUSABLE_SELECTOR = [
  "a[href]",
  "area[href]",
  "button",
  "input",
  "select",
  "textarea",
  "iframe",
  "summary",
  "[tabindex]",
  '[contenteditable]:not([contenteditable="false"])',
].join(",")

/**
 * Moves focus into `panel`, unless it is already there: to `preferred`
 * if that takes it, otherwise to the first element in the panel that
 * takes it in the tab order, otherwise to the panel itself.
 *
 * Each candidate is tried, not predicted. `focus()` does nothing on an
 * element that cannot hold focus, so whether `activeElement` moved is
 * the one answer that covers every reason it might not.
 */
export const focusInsidePanel = ({
  panel,
  preferred,
}: {
  panel: HTMLElement
  preferred: HTMLElement | null | undefined
}): void => {
  const { ownerDocument } = panel

  if (
    !panel.isConnected ||
    panel.contains(ownerDocument.activeElement)
  ) {
    return
  }

  const candidates = [
    ...(preferred != null && panel.contains(preferred)
      ? [preferred]
      : []),
    ...[
      ...panel.querySelectorAll<HTMLElement>(
        FOCUSABLE_SELECTOR,
      ),
    ].filter((element) => element.tabIndex >= 0),
    panel,
  ]

  for (const candidate of candidates) {
    candidate.focus({ preventScroll: true })

    if (ownerDocument.activeElement === candidate) {
      return
    }
  }
}

/**
 * Where a closing panel sends focus: the element that opened it if
 * that still can take focus; otherwise, if there was an opener, the
 * most recently focused element that can and is not a text field.
 *
 * A panel that opened while nothing had focus returns nothing, so
 * focus stays where it was, as before. The history is only for an
 * opener that has gone, not for a panel that never had one: sending
 * focus to a field the user left minutes ago would open the keyboard
 * on a phone.
 *
 * ### A panel that closes over another panel
 *
 * `below` is the panel that becomes the top of the stack once this one
 * has gone (`OverlayStack`'s `findPanelBelow`). It is where the user
 * goes back to, so the target must be inside it: the opener if it is
 * in there, then the history inside it, and last the panel itself,
 * which floating-ui turns into the panel's first tabbable element.
 * Focus never goes out to the page behind the stack, even when the
 * opener has gone, such as a confirm that deleted the row whose
 * button opened it.
 *
 * This is read before React has finished the commit, so a target can
 * still be removed, or stop taking focus, before focus is sent. The
 * panel below checks once focus has been sent, and takes it itself if
 * it did not arrive (`focusInsidePanel`).
 */
export const findReturnFocusTarget = ({
  below,
  opener,
  panel,
}: {
  below: HTMLElement | null
  opener: HTMLElement | null
  panel: HTMLElement | null
}): HTMLElement | null => {
  const container =
    below !== null && isOpenPanel(below) ? below : null

  const isInContainer = (element: HTMLElement) =>
    container === null || container.contains(element)

  if (
    opener === null ||
    opener === opener.ownerDocument.body
  ) {
    return container
  }

  if (
    isReturnable(opener, panel) &&
    isInContainer(opener)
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
      isInContainer(element)
    ) {
      return element
    }
  }

  return container
}
