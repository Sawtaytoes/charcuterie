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

  if (
    typeof element.checkVisibility === "function" &&
    !element.checkVisibility()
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
 * The overlay panel the user is working in, other than `panel`: the
 * open panel that is not `inert`. Under an `OverlayStackProvider`
 * only the top of the stack is not `inert`, and a panel that is
 * opening is not on the stack yet, so this is the panel it is about
 * to cover. `null` when no other panel is open.
 */
export const findLivePanel = (
  panel: HTMLElement | null,
): HTMLElement | null =>
  [
    ...document.querySelectorAll<HTMLElement>(
      "[data-overlay-panel]:not([inert])",
    ),
  ]
    .filter(
      (element) =>
        element !== panel && isOpenPanel(element),
    )
    .at(-1) ?? null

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
 * ### A panel opened over another panel
 *
 * `covered` is the panel that was live when this one opened. If it is
 * still open, it is where the user goes back to, so the target must
 * be inside it: the opener if it is in there, then the history inside
 * it, and last the panel itself, which floating-ui turns into the
 * panel's first tabbable element. Focus never goes out to the page
 * behind the stack, even when the opener has gone, such as a confirm
 * that deleted the row whose button opened it.
 *
 * The covered panel is turned back on without running its own initial
 * focus (`OverlayPanel`), so nothing else would bring focus back into
 * it.
 */
export const findReturnFocusTarget = ({
  covered,
  opener,
  panel,
}: {
  covered: HTMLElement | null
  opener: HTMLElement | null
  panel: HTMLElement | null
}): HTMLElement | null => {
  const container =
    covered !== null && isOpenPanel(covered)
      ? covered
      : null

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
