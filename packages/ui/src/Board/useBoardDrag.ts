import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react"

import type {
  BoardDropLane,
  BoardDropTarget,
  BoardGridIndicator,
  BoardRect,
} from "./boardMove.ts"
import {
  chooseDropTarget,
  chooseGridSlot,
  getGridIndicator,
  getIsMultiColumnGrid,
} from "./boardMove.ts"

/**
 * Pointer dragging for the board — **on Pointer Events, with no
 * drag-and-drop dependency**, and the reasoning is written down in
 * `docs/decisions/2026-08-19-the-board-owns-the-move-and-takes-no-drag-and-drop-dependency.md`.
 *
 * The short version: a published design system's dependency list is
 * inherited by every consumer, `castkit/packages/slatecast` has 60 KB
 * gzipped to spend in total, and the two candidates cost 12–30 KB
 * before a card has been drawn. What they buy is sensors, collision
 * strategies, and sortable animation — a general solution to a
 * problem this component has a specific version of: one card, from
 * one lane, into one other lane.
 *
 * ### Pointer Events rather than HTML5 drag-and-drop
 *
 * `draggable="true"` is the zero-dependency instinct and it is the
 * wrong one. It does not fire on touch at all — so the Narrow View,
 * the kiosk density, and the tablet the owner actually reads this on
 * get nothing — its drag image is a browser-drawn ghost with no
 * styling hook worth using, and `dataTransfer` is readable only
 * inside a real `drop`, which makes a live drop indicator awkward.
 * Pointer Events are one code path for mouse, touch and pen, and
 * `setPointerCapture` means the drag survives the pointer leaving the
 * card, the lane, and the window.
 *
 * ### Every rectangle is measured at grab, and again when the lanes change
 *
 * Re-measuring on each `pointermove` reads more correct and is
 * worse. The drop indicator is a real element; inserting it moves
 * the cards below it; the next move measures the moved cards and
 * computes a different index; the indicator jumps back. That
 * feedback loop is why the indicator here is `position: absolute`
 * against a snapshot — the pointer moving never changes what was
 * measured, so the number the person sees and the number that gets
 * committed are the same number.
 *
 * The lanes themselves can change under a drag, though, and then the
 * snapshot is taken again: a host's live data removes a row, a
 * `ReorderList` row finishes leaving and the rows below slide up into
 * its gap, or a line wraps. `watchLayout` re-measures when a lane's
 * DOM or size changes, and every frame while a lane is animating, so
 * the slots follow the rows the person can see. The dragged card is
 * found again each time, because its index moves when a card above
 * it leaves, and a drop that kept the index from grab would move
 * whichever card took its place. A card that leaves while it is
 * dragged ends its drag.
 */

/**
 * How far the pointer has to travel before a press becomes a drag.
 *
 * Without it the handle is a button that cannot be clicked: every
 * mouse-down/up pair carries a pixel or two of movement, and a
 * "drag" of one pixel would commit a move and swallow the click that
 * was meant to open the move menu. Four device-independent pixels is
 * the usual figure and it is comfortably below a deliberate drag.
 */
const DRAG_THRESHOLD_PX = 4

export type BoardDragOrigin = {
  fromIndex: number
  fromLaneKey: string
  itemKey: string
}

export type BoardDragState = BoardDragOrigin & {
  /**
   * Where a grid's indicator is drawn: a bar in the gap beside the
   * slot, in the lane's own box. `null` in the `list` layout, and
   * while the pointer is over no lane the snapshot knows about.
   */
  gridIndicator: BoardGridIndicator | null
  /**
   * Where the indicator is drawn, in pixels from the top of the
   * target lane's list box. `null` while the pointer is over no
   * lane the snapshot knows about, and in the `grid` layout, which
   * draws `gridIndicator` instead.
   */
  indicatorOffset: number | null
  target: BoardDropTarget | null
}

type LaneSnapshot = BoardDropLane & {
  columnGap: number
  gap: number
  listTop: number
}

/**
 * The controls a press inside a whole-card handle belongs to rather
 * than to the drag.
 *
 * A host may spread the grip onto a whole card, and a card holds
 * buttons, links and fields. A press on one of those starting a drag
 * would capture the pointer onto the card, so the control's own
 * click never arrives, and a field could never be selected into.
 * Checked only BETWEEN the press and the handle: a handle that is
 * itself a button, as `Board`'s is, still drags.
 */
const INTERACTIVE_SELECTOR = [
  "a[href]",
  "area[href]",
  "audio[controls]",
  "button",
  "input",
  "label",
  "select",
  "summary",
  "textarea",
  "video[controls]",
  "[contenteditable]:not([contenteditable='false'])",
  "[role='button']",
  "[role='checkbox']",
  "[role='combobox']",
  "[role='link']",
  "[role='menuitem']",
  "[role='menuitemcheckbox']",
  "[role='menuitemradio']",
  "[role='option']",
  "[role='radio']",
  "[role='searchbox']",
  "[role='slider']",
  "[role='spinbutton']",
  "[role='switch']",
  "[role='tab']",
  "[role='textbox']",
  "[role='treeitem']",
].join(",")

/**
 * Whether a press began on a control inside the handle, rather than
 * on the handle itself.
 */
export const getIsPressOnInnerControl = (
  target: EventTarget | null | undefined,
  handle: Element,
): boolean => {
  if (!(target instanceof Element)) {
    return false
  }

  const control = target.closest(INTERACTIVE_SELECTOR)

  return (
    control !== null &&
    control !== handle &&
    handle.contains(control)
  )
}

/**
 * Calls `onChange` when anything in the lanes changes the layout a
 * drag measured: their DOM (a card added, removed, or no longer
 * matching the item selector), their size (a line that wraps), and
 * each frame of a finite animation inside them (a removed row's exit,
 * then the slide of the rows below it into its gap).
 *
 * The frame loop stops on the first frame with nothing animating, and
 * it measures that frame too, so its last measure is the settled
 * layout. An infinite animation, such as a pulsing status dot, is not
 * followed: it would re-measure every frame for the whole drag, and it
 * does not move a card.
 */
const watchLayout = (
  lanes: readonly HTMLElement[],
  onChange: () => void,
): (() => void) => {
  let frame: number | null = null

  // A change can stop the watcher from inside `onChange` (the dragged
  // card left, so the drag ended), and the loop must not schedule
  // another frame after that: nothing would hold its id to cancel it.
  let isStopped = false

  const getIsAnimating = () =>
    lanes.some((lane) =>
      (lane.getAnimations?.({ subtree: true }) ?? []).some(
        (animation) =>
          animation.playState === "running" &&
          Number.isFinite(
            animation.effect?.getComputedTiming().endTime ??
              Number.POSITIVE_INFINITY,
          ),
      ),
    )

  const followAnimations = () => {
    if (isStopped || frame !== null || !getIsAnimating()) {
      return
    }

    frame = globalThis.requestAnimationFrame(() => {
      frame = null

      onChange()

      followAnimations()
    })
  }

  const update = () => {
    onChange()

    followAnimations()
  }

  const mutationObserver = new MutationObserver(update)

  const resizeObserver = new ResizeObserver(update)

  for (const lane of lanes) {
    mutationObserver.observe(lane, {
      attributes: true,
      characterData: true,
      childList: true,
      subtree: true,
    })

    resizeObserver.observe(lane)
  }

  return () => {
    isStopped = true

    mutationObserver.disconnect()

    resizeObserver.disconnect()

    if (frame !== null) {
      globalThis.cancelAnimationFrame(frame)
    }
  }
}

const toRect = (element: Element): BoardRect => {
  const rect = element.getBoundingClientRect()

  return {
    height: rect.height,
    left: rect.left,
    top: rect.top,
    width: rect.width,
  }
}

/**
 * Where the line goes for a given insertion index — the midpoint of
 * the gap the card would be dropped into, in the list's own
 * coordinates.
 *
 * Split out and exported because it is the one piece of this file
 * that is pure arithmetic over the snapshot, and the three cases
 * (before everything, between two, after everything) are exactly
 * where an off-by-one lives.
 */
export const getIndicatorOffset = (
  lane: LaneSnapshot,
  index: number,
): number => {
  const { cardRects, gap, listTop } = lane

  if (cardRects.length === 0) {
    return 0
  }

  const previous = cardRects[index - 1]

  const next = cardRects[index]

  if (!previous) {
    return (
      (cardRects[0]?.top ?? listTop) - listTop - gap / 2
    )
  }

  if (!next) {
    return (
      previous.top + previous.height - listTop + gap / 2
    )
  }

  return (
    (previous.top + previous.height + next.top) / 2 -
    listTop
  )
}

/**
 * Swallows the one synthetic `click` that a finished drag produces.
 *
 * Swallowed in the **capture** phase, so it consumes the click this
 * gesture produced before the handle's own listener sees it. A
 * `hasDragged` flag on the card would be the same idea with a
 * lifetime nobody owns.
 *
 * The blocker must not outlive that click, and a drag does not
 * always produce one: a touch that travelled is not a tap, and a
 * `pointerup` outside the handle without pointer capture lands its
 * click on an ancestor or nowhere. So it also disarms on the next
 * `pointerdown` or `keydown` (a new gesture has begun, and the old
 * one's click would already have arrived) and after a short timer
 * (for a click with no gesture in front of it, such as a screen
 * reader's activation).
 *
 * And it swallows only a click that could be the gesture's own: one
 * on the handle (where pointer capture sends it), or on an ancestor
 * of the handle (where a `pointerup` that left the handle without
 * capture sends it). A click on any other control passes, so a
 * bystander is never the one that pays.
 */
const CLICK_BLOCK_MS = 400

const blockNextClick = (handle: Element) => {
  const swallow = (clickEvent: MouseEvent) => {
    const { target } = clickEvent

    if (
      !(target instanceof Node) ||
      !target.contains(handle)
    ) {
      return
    }

    clickEvent.preventDefault()

    clickEvent.stopPropagation()

    disarm()
  }

  const timer = globalThis.setTimeout(() => {
    disarm()
  }, CLICK_BLOCK_MS)

  function disarm() {
    globalThis.clearTimeout(timer)

    globalThis.removeEventListener("click", swallow, {
      capture: true,
    })

    globalThis.removeEventListener("pointerdown", disarm, {
      capture: true,
    })

    globalThis.removeEventListener("keydown", disarm, {
      capture: true,
    })
  }

  globalThis.addEventListener("click", swallow, {
    capture: true,
  })

  globalThis.addEventListener("pointerdown", disarm, {
    capture: true,
  })

  globalThis.addEventListener("keydown", disarm, {
    capture: true,
  })
}

export const useBoardDrag = ({
  itemSelector = "[data-board-card]",
  layout = "list",
  onDrop,
}: {
  /**
   * How a registered list's draggable children are found, so a
   * consumer that is not a board can reuse this geometry instead
   * of forking it. `ReorderList` passes `[data-reorder-item]` and
   * registers a single lane; the default is the board's own
   * marker, so `Board` reads exactly as it did before this
   * parameter existed.
   *
   * It is a `data-` attribute on both sides rather than a class,
   * for the reason `BoardCard` already gives: a class is a style
   * and a consumer's tooling may rename it, and this is a
   * contract with a hit test.
   */
  itemSelector?: string
  /**
   * `grid` when the items wrap into rows, as in a multi-column CSS
   * grid: the drop index then follows reading order through the
   * rows, and the indicator is `gridIndicator`, a bar beside the
   * slot. `list`, the default, is one column, which every lane
   * `Board` draws.
   */
  layout?: "grid" | "list"
  onDrop: (
    origin: BoardDragOrigin,
    target: BoardDropTarget,
  ) => void
}): {
  drag: BoardDragState | null
  registerLane: (
    laneKey: string,
  ) => (element: HTMLElement | null) => void
  startDrag: (
    pointerEvent: {
      button?: number
      clientX: number
      clientY: number
      currentTarget: EventTarget & Element
      pointerId: number
      target?: EventTarget | null
    },
    origin: BoardDragOrigin,
  ) => void
} => {
  const laneElements = useRef(
    new Map<string, HTMLElement>(),
  )

  const snapshot = useRef<LaneSnapshot[]>([])

  /**
   * The drop handler of the latest render. A gesture outlives the
   * render that started it, and a row removed mid-drag re-renders the
   * host, so a handler captured at grab would commit against the
   * host's old items.
   *
   * Refreshed in a layout effect, not `useLatestRef`'s passive one:
   * the dragged item's index is corrected by a `MutationObserver`
   * callback right after the host's commit, and a release before a
   * passive effect ran would pair the new index with the handler of
   * the old items.
   */
  const onDropRef = useRef(onDrop)

  useLayoutEffect(() => {
    onDropRef.current = onDrop
  })

  const [drag, setDrag] = useState<BoardDragState | null>(
    null,
  )

  /**
   * The live drag, readable from a listener that was registered
   * once. The listeners below are attached for the whole life of the
   * component rather than added and removed per drag — re-attaching
   * on every state change is how a `pointerup` gets missed — so they
   * cannot close over `drag` itself.
   */
  const dragRef = useRef<BoardDragState | null>(null)

  /**
   * Removes the listeners of the gesture in progress, if there is
   * one. Kept in a ref so an unmount can call it: the pointer
   * listeners live on `globalThis`, and a component that unmounts
   * mid-drag (a route change, a lane that closes) would otherwise
   * leave them there, and the next `pointerup` anywhere on the page
   * would commit a drop for a board that no longer exists.
   */
  const stopGestureRef = useRef<(() => void) | null>(null)

  const setDragState = useCallback(
    (next: BoardDragState | null) => {
      dragRef.current = next

      setDrag(next)
    },
    [],
  )

  const registerLane = useCallback(
    (laneKey: string) => (element: HTMLElement | null) => {
      if (element) {
        laneElements.current.set(laneKey, element)

        return
      }

      laneElements.current.delete(laneKey)
    },
    [],
  )

  const takeSnapshot = useCallback(() => {
    snapshot.current = Array.from(
      laneElements.current,
      ([key, element]) => {
        const cardElements = Array.from(
          element.querySelectorAll(itemSelector),
        )

        const cardRects = cardElements.map(toRect)

        const style = globalThis.getComputedStyle(element)

        return {
          cardRects,
          columnGap:
            Number.parseFloat(style.columnGap) || 0,
          gap: Number.parseFloat(style.rowGap) || 0,
          isGrid:
            layout === "grid" &&
            getIsMultiColumnGrid(cardRects),
          isRightToLeft: style.direction === "rtl",
          key,
          listTop: element.getBoundingClientRect().top,
          rect: toRect(element),
        }
      },
    )
  }, [itemSelector, layout])

  /**
   * Where the item is now: its lane, and its index among that lane's
   * items. `null` when it is in no registered lane, or no longer
   * matches the item selector (a `ReorderList` row that is leaving).
   */
  const locateItem = useCallback(
    (item: Element) => {
      for (const [
        laneKey,
        element,
      ] of laneElements.current) {
        const index = Array.from(
          element.querySelectorAll(itemSelector),
        ).indexOf(item)

        if (index >= 0) {
          return { index, laneKey }
        }
      }

      return null
    },
    [itemSelector],
  )

  const moveTo = useCallback(
    (point: { x: number; y: number }) => {
      const origin = dragRef.current

      if (!origin) {
        return
      }

      const target = chooseDropTarget(
        snapshot.current,
        point,
      )

      const lane = snapshot.current.find(
        (one) => one.key === target?.laneKey,
      )

      const indicatorOffset =
        lane && target && !lane.isGrid
          ? getIndicatorOffset(lane, target.index)
          : null

      const gridIndicator =
        lane && target && lane.isGrid
          ? getGridIndicator(
              lane,
              chooseGridSlot(
                lane.cardRects,
                point,
                lane.isRightToLeft,
              ),
            )
          : null

      // The layout watcher calls this after every DOM change, and the
      // drag's own render is one, so an unchanged result must not
      // render again.
      if (
        indicatorOffset === origin.indicatorOffset &&
        gridIndicator?.blockOffset ===
          origin.gridIndicator?.blockOffset &&
        gridIndicator?.blockSize ===
          origin.gridIndicator?.blockSize &&
        gridIndicator?.inlineOffset ===
          origin.gridIndicator?.inlineOffset &&
        target?.index === origin.target?.index &&
        target?.laneKey === origin.target?.laneKey
      ) {
        return
      }

      setDragState({
        ...origin,
        gridIndicator,
        indicatorOffset,
        target,
      })
    },
    [setDragState],
  )

  const startDrag = useCallback(
    (
      pointerEvent: {
        button?: number
        clientX: number
        clientY: number
        currentTarget: EventTarget & Element
        pointerId: number
        target?: EventTarget | null
      },
      origin: BoardDragOrigin,
    ) => {
      if (
        pointerEvent.button !== undefined &&
        pointerEvent.button !== 0
      ) {
        return
      }

      const handle = pointerEvent.currentTarget

      if (
        getIsPressOnInnerControl(
          pointerEvent.target,
          handle,
        )
      ) {
        return
      }

      const startX = pointerEvent.clientX

      const startY = pointerEvent.clientY

      // The card being dragged, so it can be found again when the
      // lanes change. A host whose handle is outside its item keeps
      // the index it passed at grab.
      const draggedItem = handle.closest(itemSelector)

      const grabbedAt =
        draggedItem === null
          ? null
          : locateItem(draggedItem)

      let lastPoint = { x: startX, y: startY }

      let stopWatching: (() => void) | null = null

      const remeasure = () => {
        const live = dragRef.current

        // Only the gesture in progress may touch the drag state. A
        // gesture replaced by a second press has stopped watching, but
        // a callback already queued must not act on the new drag.
        if (
          !live ||
          stopGestureRef.current !== stopGesture
        ) {
          return
        }

        takeSnapshot()

        if (draggedItem !== null && grabbedAt !== null) {
          const now = locateItem(draggedItem)

          // Gone, no longer an item, or in another lane. React does
          // not move an element between parents, so a card that a
          // host moved to another lane is a new element, and the one
          // being dragged has left.
          if (
            now === null ||
            now.laneKey !== grabbedAt.laneKey
          ) {
            stopGesture()

            setDragState(null)

            return
          }

          // Moved by the cards that came and went above it. The
          // difference, rather than the new index, so a host whose
          // own index was never the DOM's is not re-numbered.
          const fromIndex =
            origin.fromIndex + now.index - grabbedAt.index

          if (fromIndex !== live.fromIndex) {
            setDragState({
              ...live,
              fromIndex,
            })
          }
        }

        moveTo(lastPoint)
      }

      // The capture goes on the handle, so `pointermove` keeps
      // arriving after the pointer has left it — which it does
      // immediately, because the card it is dragging moves out from
      // under it.
      if (handle instanceof HTMLElement) {
        handle.setPointerCapture?.(pointerEvent.pointerId)
      }

      const onPointerMove = (moveEvent: PointerEvent) => {
        if (
          moveEvent.pointerId !== pointerEvent.pointerId
        ) {
          return
        }

        if (
          !dragRef.current &&
          Math.hypot(
            moveEvent.clientX - startX,
            moveEvent.clientY - startY,
          ) < DRAG_THRESHOLD_PX
        ) {
          return
        }

        if (!dragRef.current) {
          takeSnapshot()

          setDragState({
            ...origin,
            gridIndicator: null,
            indicatorOffset: null,
            target: null,
          })

          // Escape clears the drag but not the gesture, so moving on
          // starts the drag again; the watcher of the first start goes.
          stopWatching?.()

          stopWatching = watchLayout(
            Array.from(laneElements.current.values()),
            remeasure,
          )
        }

        // A touch drag scrolls the page unless something says
        // otherwise, and `touch-action: none` on the handle only
        // covers the handle. This covers the rest of the gesture.
        moveEvent.preventDefault()

        lastPoint = {
          x: moveEvent.clientX,
          y: moveEvent.clientY,
        }

        moveTo(lastPoint)
      }

      function stopGesture() {
        stopWatching?.()

        stopWatching = null

        globalThis.removeEventListener(
          "pointermove",
          onPointerMove,
        )

        globalThis.removeEventListener("pointerup", onUp)

        globalThis.removeEventListener(
          "pointercancel",
          onCancel,
        )

        if (stopGestureRef.current === stopGesture) {
          stopGestureRef.current = null
        }
      }

      const finish = (isCommitted: boolean) => {
        stopGesture()

        const live = dragRef.current

        setDragState(null)

        if (!live) {
          return
        }

        /**
         * A pointer sequence that ends on the element it started
         * from still fires a `click`, and the element it started
         * from is a button that opens the move menu. Without this,
         * every completed drag lands the card and then opens a menu
         * on top of it.
         *
         * Only a `pointerup` gets the blocker. A `pointercancel`
         * produces no `click` at all — the browser took the
         * gesture — so a blocker installed there waits for the
         * next REAL click, anywhere on the page, and eats it.
         */
        if (isCommitted) {
          blockNextClick(handle)
        }

        if (isCommitted && live.target) {
          onDropRef.current(
            {
              fromIndex: live.fromIndex,
              fromLaneKey: live.fromLaneKey,
              itemKey: live.itemKey,
            },
            live.target,
          )
        }
      }

      const onUp = (upEvent: PointerEvent) => {
        if (upEvent.pointerId === pointerEvent.pointerId) {
          finish(true)
        }
      }

      const onCancel = (cancelEvent: PointerEvent) => {
        if (
          cancelEvent.pointerId === pointerEvent.pointerId
        ) {
          finish(false)
        }
      }

      // A second press while a gesture is live (another finger, or
      // a pointer whose `pointerup` never arrived) replaces the
      // first gesture rather than stacking listeners beside it. Its
      // drag state goes with it: otherwise this press, released
      // without moving, would drop ITS card on the first gesture's
      // target.
      if (stopGestureRef.current) {
        stopGestureRef.current()

        setDragState(null)
      }

      stopGestureRef.current = stopGesture

      globalThis.addEventListener(
        "pointermove",
        onPointerMove,
        { passive: false },
      )

      globalThis.addEventListener("pointerup", onUp)

      globalThis.addEventListener("pointercancel", onCancel)
    },
    [
      itemSelector,
      locateItem,
      moveTo,
      setDragState,
      takeSnapshot,
    ],
  )

  /**
   * Escape abandons the drag, and it is registered for the life of
   * the component rather than for the life of a drag. A listener
   * added when a drag starts is a listener that leaks when the
   * component unmounts mid-drag — which is exactly what a route
   * change during a drag does.
   */
  useEffect(
    () => () => {
      stopGestureRef.current?.()
    },
    [],
  )

  useEffect(() => {
    const onKeyDown = (keyEvent: KeyboardEvent) => {
      if (keyEvent.key === "Escape" && dragRef.current) {
        keyEvent.preventDefault()

        setDragState(null)
      }
    }

    globalThis.addEventListener("keydown", onKeyDown)

    return () => {
      globalThis.removeEventListener("keydown", onKeyDown)
    }
  }, [setDragState])

  return { drag, registerLane, startDrag }
}
