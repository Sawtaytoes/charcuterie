import {
  useLatestRef,
  useUniqueId,
} from "@charcuterie/logic"
import {
  FloatingFocusManager,
  FloatingPortal,
  useDismiss,
  useFloating,
  useInteractions,
  useMergeRefs,
  useRole,
} from "@floating-ui/react"
import type { ReactNode, RefObject } from "react"
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react"
import {
  toOverlayMotionClass,
  usePresence,
} from "../Motion/usePresence.ts"
import { toClassName } from "../toClassName.ts"
import {
  AnchoredOverlayScopeContext,
  useAnchoredOverlayScope,
} from "./AnchoredOverlayScope.ts"
import type { FocusTarget } from "./focusHistory.ts"
import {
  findReturnFocusTarget,
  focusInsidePanel,
  restoreLostFocus,
} from "./focusHistory.ts"
import { lockScrollBehind } from "./lockScrollBehind.ts"
import { useOverlayStack } from "./OverlayStack.tsx"
import { SharedBackdrop } from "./SharedBackdrop.tsx"

/**
 * The portalled, backdrop-backed, focus-trapping panel that `Modal`
 * renders. No chrome — that is `Dialog`'s job — only the four things
 * every backdrop overlay needs: it portals to `document.body`, a
 * scrim stands behind it, focus is trapped inside it, and Escape or an
 * outside press closes it.
 *
 * ### Portalled, and the top layer is gone on purpose
 *
 * This supersedes the `<dialog>.showModal()` top-layer approach. The
 * top layer paints above everything but cannot escape an
 * `overflow: hidden` ancestor's *clipping* in every case the fleet
 * hit; a portal to `document.body` does. The objection the old
 * decision raised — a portal moves the node out of a scoped query —
 * is answered by `useRole` writing `aria-controls`/`aria-labelledby`
 * so the trigger→panel link is followable across the boundary, and by
 * the stories scoping panels to `within(document.body)` while the
 * structural `expectAgentDrivable` needs no change.
 *
 * ### Only the top of the stack is live
 *
 * `useDismiss` (Escape + outside press) is enabled **only when this is
 * the top** of the stack, so an outside press or Escape closes the
 * innermost modal and nothing under it — the same rule the platform's
 * nested `<dialog>` gave for free, without a hand-rolled document
 * keydown racing the focus manager. Everything below the top is
 * `inert`, which is what `expectHiddenFromAgents` asserts and what
 * makes `FloatingFocusManager`'s trap unambiguous.
 *
 * ### One accessible name, required
 *
 * A `role="dialog"` takes no name from its content, so one of
 * `aria-label` / `aria-labelledby` must be present. Missing both is a
 * dev-time warning, not a throw — the lesson `Spinner`, `Popover`, and
 * `Modal` each learned, applied without breaking a render.
 *
 * ### It opens and closes with motion
 *
 * The panel scales and fades in, and on close it stays in the page
 * until its exit animation ends (`usePresence`). While it leaves it is
 * already closed to everything but the eye: it leaves the stack at
 * once, so the panel under it is live again; its focus manager is
 * disabled, which returns focus to the trigger immediately; and it is
 * `inert`, `aria-hidden`, and click-through. Under reduced motion and
 * in the automated suites the exit has no length, so it is removed in
 * the same commit exactly as before.
 *
 * ### Covering and uncovering keep focus where the user is
 *
 * A panel covered by another stays open, but its focus manager is
 * turned off. floating-ui treats turning off as closing, so this
 * panel's `returnFocus` answers `null` while it is covered, or focus
 * would go out to this panel's opener on the page for a moment before
 * the covering panel takes it.
 *
 * When the covering panel closes, it returns focus into this one
 * (`findReturnFocusTarget`), and this panel's manager is turned back
 * on with `initialFocus` of `-1`. Without that, the manager runs its
 * initial focus again a frame later and moves focus from the button
 * that opened the covering panel to this panel's first button. If the
 * returned focus does not arrive, because its target was removed or
 * cannot take focus, this panel takes it itself (`focusInsidePanel`).
 */
export type OverlayPanelProps = {
  "aria-label"?: string
  "aria-labelledby"?: string
  children: ReactNode
  className?: string
  /**
   * Which element takes the caret when the panel opens.
   *
   * Without it the focus manager takes the first tabbable element,
   * which for anything with chrome is the **Close button** — so a
   * panel wrapping a form opens with the caret on "Close" and the
   * first thing typed goes nowhere. A consumer cannot fix that from
   * outside: focusing in its own effect races the manager, and the
   * manager wins, which reads as the app ignoring you.
   */
  initialFocus?: RefObject<HTMLElement | null>
  /**
   * `false` only for a caller that animates the panel itself, as
   * `TableViewport` does when it grows a table out of the page. Every
   * other panel keeps the library's enter and exit motion.
   */
  hasMotion?: boolean
  /** Escape and an outside press both close. */
  isDismissable?: boolean
  isVisible: boolean
  onClose: () => void
  role?: "alertdialog" | "dialog"
}

export const OverlayPanel = ({
  "aria-label": ariaLabel,
  "aria-labelledby": ariaLabelledBy,
  children,
  className,
  hasMotion = true,
  initialFocus,
  isDismissable = true,
  isVisible,
  onClose,
  role = "dialog",
}: OverlayPanelProps): ReactNode => {
  const stack = useOverlayStack()

  const id = useUniqueId()

  // A stable close, so registering it does not churn the stack as the
  // caller's `onClose` closure changes identity between renders.
  const onCloseRef = useLatestRef(onClose)

  const stableOnClose = useCallback(() => {
    onCloseRef.current()
  }, [onCloseRef])

  const { isExiting, isMounted, presenceRef } =
    usePresence(isVisible)

  // Where focus goes when the panel closes: the element that had focus
  // when it opened, or, if that has gone, the most recently focused
  // element that is still there (`findReturnFocusTarget` inside a
  // panel left open below, `restoreLostFocus` on the page).
  //
  // The focus manager's own memory is not enough. When a panel stacked
  // on this one closes, this one's manager is enabled again and
  // remembers whatever had focus then, which is a button INSIDE this
  // panel. Unmounted at once, that button was gone and floating-ui fell
  // back further; kept in the page for the exit motion, it is still
  // there, but inert, so focus landed nowhere.
  //
  // Recorded in a layout effect, which never runs on the server, and
  // which runs before the focus manager moves focus inside: it does
  // that in a microtask.
  const openerRef = useRef<FocusTarget | null>(null)

  const panelElementRef = useRef<HTMLElement | null>(null)

  useLayoutEffect(() => {
    if (!isVisible) {
      return
    }

    const focused = document.activeElement

    openerRef.current =
      focused instanceof HTMLElement ||
      focused instanceof SVGElement
        ? focused
        : null
  }, [isVisible])

  // Stable in a provider, and read as the panel closes: the stack's
  // entries then, not when this panel opened, decide which panel is
  // under it. A no-op without a provider.
  const findPanelsBelowRef = useLatestRef(
    stack.findPanelsBelow,
  )

  // Read by the checks below, one of which runs as this panel leaves
  // the page, after its last render.
  const isOnStackRef = useLatestRef(stack.isProvided)

  // The return to the page once this panel has closed, when no panel
  // is left open below it. It runs once React has finished the commit,
  // so a modal that opened in the same update is already in the page
  // and takes focus itself. It also catches a return into a panel that
  // closed in the same update before React marked it as closing.
  //
  // A microtask queued here runs after the focus manager's own: that
  // one is queued in the cleanup React runs while it writes the page,
  // and this layout effect runs after that, in the same commit.
  useLayoutEffect(() => {
    if (isVisible) {
      return
    }

    const opener = openerRef.current

    const panel = panelElementRef.current

    queueMicrotask(() => {
      restoreLostFocus({
        isOnStack: isOnStackRef.current,
        opener,
        panel,
      })
    })
  }, [isOnStackRef, isVisible])

  // `isVisible` as of the last commit, for the cleanup below, which
  // runs after the last render and must not see a newer one.
  const isVisibleRef = useRef(isVisible)

  useLayoutEffect(() => {
    isVisibleRef.current = isVisible
  }, [isVisible])

  // Counts this effect's setups, so a cleanup that React follows with
  // a new setup, as StrictMode does, drops the check it queued.
  const setupCountRef = useRef(0)

  // The same check for a panel removed from the page while open, as
  // when the app stops rendering it, which never sets `isVisible` to
  // `false`. A panel that had already closed sent focus back then, and
  // the user may have moved it since, so it is left alone.
  //
  // React runs this cleanup before the focus manager's, which is
  // inside this component and queues its return then, so this waits
  // one microtask more to run after it.
  useLayoutEffect(() => {
    setupCountRef.current += 1

    const setupCount = setupCountRef.current

    return () => {
      if (!isVisibleRef.current) {
        return
      }

      const opener = openerRef.current

      const panel = panelElementRef.current

      queueMicrotask(() => {
        queueMicrotask(() => {
          if (setupCountRef.current !== setupCount) {
            return
          }

          restoreLostFocus({
            isOnStack: isOnStackRef.current,
            opener,
            panel,
          })
        })
      })
    }
  }, [isOnStackRef.current])

  // After the checks above, which read the opener in the commit that
  // closes the panel: with no exit motion, the panel leaves the page in
  // that same commit.
  useLayoutEffect(() => {
    if (!isMounted) {
      openerRef.current = null
    }
  }, [isMounted])

  // The manager reads `returnFocus.current` as it is turned off, so a
  // getter decides then, with the page as it is at that moment, rather
  // than in an earlier render. It answers only when a panel is left
  // open below this one; a return to the page is the checks' above,
  // once the commit has finished.
  //
  // ⚠️ It is also turned off when another panel covers this one, and
  // then this panel has not closed: the getter answers `null`, and
  // focus stays put until the covering panel takes it. It reads
  // `data-overlay-covered` from the panel element, not a ref written
  // in an effect. The manager reads the getter in its layout-effect
  // cleanup, which React runs after it has written the panel's new
  // attributes and before any layout effect of this component, so an
  // effect-written ref still holds the previous render's answer.
  const returnFocus = useMemo(
    () => ({
      get current() {
        const panel = panelElementRef.current

        if (panel?.hasAttribute("data-overlay-covered")) {
          return null
        }

        const target = findReturnFocusTarget({
          belowPanels:
            findPanelsBelowRef.current?.(id) ?? [],
          opener: openerRef.current,
          panel,
        })

        // floating-ui focuses only an HTML element. An SVG target, such
        // as a link in a chart, is left to the uncovered panel, which
        // finds it in the focus history (`focusInsidePanel`).
        return target instanceof HTMLElement ? target : null
      },
    }),
    [findPanelsBelowRef, id],
  )

  const isTop =
    !isExiting && (!stack.isProvided || stack.topId === id)
  const anchors = useAnchoredOverlayScope()
  const hasOpenAnchor = anchors.topId !== null

  const { context, refs } = useFloating({
    open: isVisible,
    onOpenChange: (isNextVisible) => {
      if (!isNextVisible) {
        onClose()
      }
    },
  })

  const { getFloatingProps } = useInteractions([
    useDismiss(context, {
      escapeKey: isDismissable && isTop && !hasOpenAnchor,
      // The top's outside press is the backdrop click. A per-panel
      // `outsidePress` on a *lower* modal would close it too, so it is
      // scoped to the top — which is also why the scrim needs no click
      // handler of its own.
      outsidePress: (event) => {
        if (!isDismissable || !isTop || hasOpenAnchor)
          return false
        /*
         * ⚠️ A press on a toast is NOT an outside press.
         *
         * A `ToastRegion` renders in the page, so floating-ui sees a
         * press on its Undo as a press outside the floating element
         * — and closing the modal on the way to taking an action
         * back is the opposite of what the button says. The region
         * marks itself with `data-charcuterie-toast-region`; nothing
         * else in the fleet carries that attribute.
         *
         * ⚠️ Do not delete this on the evidence of a small story.
         * floating-ui has a *second*, accidental guard that hides
         * this one: `closeOnPressOutside` bails out early when the
         * press target's body-level ancestor contains none of the
         * `[data-floating-ui-inert]` markers `markOthers` left
         * behind, on the theory that such an element was injected
         * after the panel opened. A page that is nothing but a
         * region takes that branch and never reaches this predicate
         * at all. A page with content beside the region — every real
         * app — does reach it. `Toast.stories.tsx`'s
         * `OverStackedModals` carries a heading and a paragraph for
         * exactly that reason, and `ToastRegion.test.tsx` fails
         * without this predicate only because they are there.
         */
        const target = event.target as Element | null
        return (
          target?.closest?.(
            "[data-charcuterie-toast-region]",
          ) == null
        )
      },
    }),
    useRole(context, { role }),
  ])

  const { register, unregister } = stack

  /**
   * Where this panel sits in the stack, and therefore how far above
   * `--layer-modal` it paints. `0` when unprovided — a lone `Modal`
   * is the only thing open.
   */
  const registeredIndex = stack.orderedIds.indexOf(id)

  // On the stack, still open, and not the top: another panel covers
  // it. A panel that has just opened and is not on the stack yet is not
  // covered, so this stays `false` until it has been the top once.
  const isCovered =
    isVisible && registeredIndex >= 0 && !isTop

  // Whether this panel has been covered since it opened. When the
  // covering panel closes, focus goes back to the button that opened
  // it, and this panel must not run its initial focus again. A
  // render-phase update, like `lastStackIndex` below, so the render
  // that turns the manager back on already has it.
  const [hasBeenCovered, setHasBeenCovered] =
    useState(false)

  if (isCovered && !hasBeenCovered) {
    setHasBeenCovered(true)
  }

  if (!isVisible && hasBeenCovered) {
    setHasBeenCovered(false)
  }

  const isUncovered = isTop && hasBeenCovered

  const initialFocusRef = useLatestRef(initialFocus)

  // The check after the covering panel has sent focus back. Its target
  // is picked inside this panel, but it is picked before React has
  // finished the commit: the opener can still be removed, by a sibling
  // that renders later, or stop taking focus. With this panel's own
  // initial focus turned off, nothing else would bring focus back, so
  // this does, as the initial focus would have. It acts only when focus
  // is lost: focus the user moved to a toast, or to a popover this
  // panel opened, stays there.
  //
  // A microtask queued here runs after the covering panel's: that one
  // is queued in the cleanup React runs while it writes the page, and
  // this layout effect runs after that, in the same commit or a later
  // one.
  useLayoutEffect(() => {
    if (!isUncovered) {
      return
    }

    const panel = panelElementRef.current

    queueMicrotask(() => {
      if (panel !== null) {
        focusInsidePanel({
          panel,
          preferred: initialFocusRef.current?.current,
        })
      }
    })
  }, [initialFocusRef, isUncovered])

  // A closing panel has already left the stack, so its own index is
  // gone. It keeps the layer it had, or the panel it is leaving would
  // be drawn under the one it was covering for the length of its exit.
  // State with a render-phase update, not a ref written during render,
  // so a render React throws away cannot leave a layer behind.
  const [lastStackIndex, setLastStackIndex] = useState(0)

  if (
    registeredIndex >= 0 &&
    registeredIndex !== lastStackIndex
  ) {
    setLastStackIndex(registeredIndex)
  }

  const stackIndex =
    registeredIndex >= 0
      ? registeredIndex
      : isExiting
        ? lastStackIndex
        : 0

  const setPanelRef = useMergeRefs([
    refs.setFloating,
    presenceRef,
    panelElementRef,
  ])

  // A layout effect, so the stack's update renders before any focus
  // moves. A closing panel returns focus in a microtask, often to a
  // button in the panel under it, and that panel must already be off
  // `inert` by then. From a passive effect that held only for a close
  // from a key or a click, which React renders at once; a close from a
  // timer or a finished request left the panel under it `inert` when
  // focus arrived, and focus was lost.
  useLayoutEffect(() => {
    if (!isVisible) {
      return
    }

    register({
      id,
      onClose: stableOnClose,
      panelRef: panelElementRef,
    })

    return () => {
      unregister(id)
    }
  }, [id, isVisible, register, stableOnClose, unregister])

  // Ref-counted through `lockScrollBehind`'s module scope, so N
  // stacked panels lock the page once and free it only when the last
  // closes — with or without a provider.
  //
  // Held while the panel is mounted, not only while it is visible, so
  // the page's scrollbar does not come back, and shift the page
  // sideways, while the panel is still fading out over it.
  useEffect(
    () => (isMounted ? lockScrollBehind() : undefined),
    [isMounted],
  )

  useEffect(() => {
    if (
      isVisible &&
      ariaLabel === undefined &&
      ariaLabelledBy === undefined
    ) {
      console.warn(
        'OverlayPanel: a modal needs an accessible name. Pass `aria-label` or `aria-labelledby` — a `role="dialog"` takes none from its content and is announced as just "dialog".',
      )
    }
  }, [ariaLabel, ariaLabelledBy, isVisible])

  if (!isMounted) {
    return null
  }

  return (
    <>
      {/* A self-hosting `Modal` renders its own scrim; under a
          provider the shared one already stands behind every panel. */}
      {stack.isProvided ? null : (
        <SharedBackdrop isVisible={isVisible} />
      )}

      <FloatingPortal>
        <div
          className={toClassName(
            "fixed inset-0 flex items-center justify-center",
            // The centring layer covers the viewport. While the panel
            // leaves, a press must reach the page under it.
            isExiting && "pointer-events-none",
          )}
          /*
           * ⚠️ Cascading, not one shared layer.
           *
           * Every panel used to render at the one `--layer-modal`, and
           * which of two open modals painted on top fell out of the
           * order their portals happened to be appended in. A modal
           * opened from inside another is the case that made this
           * visible. The index in the stack is the answer the stack
           * already knows.
           *
           * The scale's gaps are 100, so a cascade this deep is
           * arithmetic nobody has to think about — and the toast sits
           * at `--layer-toast` plus the same depth, above all of it.
           */
          style={{
            zIndex: `calc(var(--layer-modal) + ${stackIndex})`,
          }}
        >
          <FloatingFocusManager
            context={context}
            // `undefined` keeps the manager's own default (the first
            // tabbable), so nothing changes for a panel that does not
            // ask. `-1` skips it when the panel is turned back on after
            // being covered: focus is already back where it was.
            initialFocus={
              hasBeenCovered
                ? -1
                : (initialFocus ?? undefined)
            }
            // Only the top traps focus; a lower panel is `inert`
            // anyway, and two live traps fight over one caret.
            disabled={!isTop}
            modal
            returnFocus={returnFocus}
          >
            <div
              {...getFloatingProps()}
              // Spread rather than written as literal attributes:
              // both `dialog` and `alertdialog` take a name, but the
              // role arrives as a variable and a static a11y linter
              // cannot confirm that through it. `useRole` supplies the
              // role itself; these are the accessible name.
              {...{
                "aria-label": ariaLabel,
                "aria-labelledby": ariaLabelledBy,
              }}
              aria-hidden={isExiting ? true : undefined}
              className={toClassName(
                className,
                hasMotion &&
                  toOverlayMotionClass(isExiting),
              )}
              // Both read by `findReturnFocusTarget`: a closing panel
              // does not send focus into another that is leaving, and
              // an `inert` overlay panel, unlike other `inert` content,
              // can still receive it once it is turned back on.
              // Read by this panel's own `returnFocus`; see there.
              data-overlay-covered={
                isCovered ? "" : undefined
              }
              data-overlay-exiting={
                isExiting ? "" : undefined
              }
              data-overlay-panel=""
              // The fallback the plan calls for: `inert` on every panel
              // but the top, so a lower modal is unreachable across the
              // portal boundary even where `FloatingFocusManager`'s
              // outside-hiding does not reach a sibling portal.
              inert={isTop ? undefined : true}
              ref={setPanelRef}
              role={role}
            >
              <AnchoredOverlayScopeContext.Provider
                value={anchors}
              >
                {children}
              </AnchoredOverlayScopeContext.Provider>
            </div>
          </FloatingFocusManager>
        </div>
      </FloatingPortal>
    </>
  )
}
