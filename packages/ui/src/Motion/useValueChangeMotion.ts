import type { AnimationEvent } from "react"
import {
  useCallback,
  useLayoutEffect,
  useState,
} from "react"

import { watchAnimationSettled } from "./usePresence.ts"

const POP_CLASS = "charcuterie-value-changed"

const POP_AGAIN_CLASS = "charcuterie-value-changed-again"

/** The animation each pop class runs, in `styles.css`. */
const POP_ANIMATION_BY_CLASS_NAME = {
  [POP_AGAIN_CLASS]: "charcuterie-value-pop-again",
  [POP_CLASS]: "charcuterie-value-pop",
} as const

const POP_ANIMATIONS = new Set<string>(
  Object.values(POP_ANIMATION_BY_CLASS_NAME),
)

export type ValueChangeMotionProps = {
  /** The pop class while the pop runs; `undefined` otherwise. */
  className: string | undefined
  onAnimationEnd: (
    event: AnimationEvent<HTMLElement>,
  ) => void
  /**
   * The element that shows the value. With it, the hook settles a pop
   * that never runs or that the browser cancels; without it, only
   * `animationend` settles one.
   */
  ref: (element: HTMLElement | null) => void
}

/**
 * Props that make an element pop briefly each time `value` changes: a
 * balance after a purchase, a count after an add, a status after a
 * save. They show the user which part of the screen their action
 * changed.
 *
 * ```tsx
 * const changeMotion = useValueChangeMotion(balance.spendable)
 *
 * <div
 *   {...changeMotion}
 *   className={toClassName("inline-block text-3xl tabular-nums", changeMotion.className)}
 * >
 *   {formatPoints(balance.spendable)}
 * </div>
 * ```
 *
 * ### What counts as a change
 *
 * The first value does not pop, and neither does the first real value
 * after `null` or `undefined` — that is data arriving, not an action
 * changing it. Values are compared with `Object.is`, so pass the
 * number or string that is shown, not a fresh object.
 *
 * ### Why the class comes off, and why there are two
 *
 * The class is removed when its animation ends. An element that goes
 * from `display: none` back to shown restarts its CSS animation, so a
 * class left on would pop again each time a hidden tab is shown, for
 * a change made long ago.
 *
 * It is also removed when the pop does not run, because then no
 * `animationend` comes. Under reduced motion the class has no
 * animation, and a hidden element runs none, so the hook reads the
 * element's computed style as the class goes on and removes the class
 * before paint, as `usePresence` does for an exit. (A `0ms` pop, on
 * ePaper or in the frozen suites, is settled the same way, though it
 * would also have ended.) A pop the browser cancels part-way (reduced
 * motion turned on, or the element hidden) is settled when its
 * animation's `finished` promise rejects; see `watchAnimationSettled`.
 * Otherwise the class would stay on, and turning reduced motion off
 * later would pop the value for a change made long before.
 *
 * A CSS animation restarts only when its name changes. A change that
 * arrives while the last pop is still running switches to a second
 * class, with identical keyframes under another name, so two
 * purchases in a row pop twice.
 *
 * ### On the element
 *
 * Spread the props onto the element that shows the value. If it has
 * its own `onAnimationEnd`, call both; if it has its own `ref`, merge
 * the two (`mergeRefs` from `@charcuterie/logic`). A `ref` written
 * after the spread replaces the hook's, and the hook then settles a
 * pop only on `animationend`, as it did before it took a ref. The pop animates
 * the `scale` property, which does nothing on a plain inline element:
 * give the element `inline-block` or `block` layout. Under reduced
 * motion the class has no animation and the new value is simply
 * shown.
 */
export const useValueChangeMotion = (
  value: unknown,
): ValueChangeMotionProps => {
  const [state, setState] = useState({
    changeCount: 0,
    settledCount: 0,
    value,
  })

  if (!Object.is(state.value, value)) {
    const isArrival =
      state.value === null || state.value === undefined

    setState({
      changeCount: isArrival
        ? state.changeCount
        : state.changeCount + 1,
      settledCount: isArrival
        ? state.changeCount
        : state.settledCount,
      value,
    })
  }

  // In state, not a ref, so an element that mounts while a pop is on
  // is checked too.
  const [element, setElement] =
    useState<HTMLElement | null>(null)

  const onAnimationEnd = useCallback(
    (event: AnimationEvent<HTMLElement>) => {
      if (
        event.target === event.currentTarget &&
        POP_ANIMATIONS.has(event.animationName)
      ) {
        setState((previous) => ({
          ...previous,
          settledCount: previous.changeCount,
        }))
      }
    },
    [],
  )

  const isPopping = state.changeCount !== state.settledCount

  const className = isPopping
    ? state.changeCount % 2 === 1
      ? POP_CLASS
      : POP_AGAIN_CLASS
    : undefined

  const { changeCount } = state

  // Settle a pop that will send no `animationend`: one that does not
  // run, and one the browser cancels.
  useLayoutEffect(() => {
    // A change that also replaced the element leaves the old one here
    // for one commit. It is out of the page and runs no animation, so
    // it would settle the new element's pop; the commit that stores the
    // new element runs this again.
    if (
      className === undefined ||
      element === null ||
      !element.isConnected
    ) {
      return
    }

    // Only this change's pop. A change made while a pop runs swaps
    // the class, and the browser cancels the old pop as the new one
    // starts; that cancel must not settle the new pop.
    return watchAnimationSettled(
      element,
      POP_ANIMATION_BY_CLASS_NAME[className],
      () => {
        setState((previous) =>
          previous.changeCount === changeCount
            ? { ...previous, settledCount: changeCount }
            : previous,
        )
      },
    )
  }, [changeCount, className, element])

  return {
    className,
    onAnimationEnd,
    ref: setElement,
  }
}
