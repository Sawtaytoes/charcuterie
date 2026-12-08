import type { ReactNode } from "react"
import { useState } from "react"
import { flushSync } from "react-dom"
import type { Root } from "react-dom/client"
import { createRoot } from "react-dom/client"
import { expect, userEvent, waitFor } from "storybook/test"
import { afterEach, beforeEach, test } from "vitest"

import {
  finishMotion,
  HELD_MOTION,
} from "../motion.testHelpers.ts"
import { emulateReducedMotion } from "../reducedMotion.testHelpers.ts"
import { useValueChangeMotion } from "./useValueChangeMotion.ts"

/**
 * As in `usePresence.test.tsx`: the class must come off when its
 * animation ends, and that needs the animation, so these tests lift
 * the suite's motion freeze.
 */
const FREEZE_ID = "charcuterie-freeze-motion"

let frozenStyle: HTMLElement | null = null

const mounted: { host: HTMLElement; root: Root }[] = []

beforeEach(() => {
  frozenStyle = document.getElementById(FREEZE_ID)

  frozenStyle?.remove()
})

afterEach(async () => {
  await emulateReducedMotion(false)

  for (const { host, root } of mounted.splice(0)) {
    root.unmount()

    host.remove()
  }

  if (frozenStyle !== null && !frozenStyle.isConnected) {
    document.head.append(frozenStyle)
  }
})

const mount = (node: ReactNode) => {
  const host = document.createElement("div")

  // Held, so no pop can end between two lines of a test however long
  // a click takes; see `HELD_MOTION`.
  host.style.setProperty("--duration-slow", HELD_MOTION)

  document.body.append(host)

  const root = createRoot(host)

  root.render(node)

  mounted.push({ host, root })

  return host
}

const Balance = ({
  hasSwappingElement = false,
}: {
  /**
   * Show odd values in a `span` and even ones in an `output`, so a
   * change that pops also replaces the element that shows it.
   */
  hasSwappingElement?: boolean
}): ReactNode => {
  const [value, setValue] = useState<number | null>(null)

  const changeMotion = useValueChangeMotion(value)

  return (
    <div>
      <button
        onClick={() => {
          setValue((previous) => (previous ?? 0) + 1)
        }}
        type="button"
      >
        Change
      </button>

      {hasSwappingElement && (value ?? 0) % 2 === 1 ? (
        <span {...changeMotion}>{value}</span>
      ) : (
        <output {...changeMotion}>{value}</output>
      )}
    </div>
  )
}

const mountBalance = async (hasSwappingElement = false) => {
  const host = mount(
    <Balance hasSwappingElement={hasSwappingElement} />,
  )

  const button = await waitFor(() => {
    const found = host.querySelector("button")

    if (found === null) {
      throw new Error("not mounted yet")
    }

    return found
  })

  const output = host.querySelector("output") as HTMLElement

  return { button, output }
}

test("a value pops on each change, but not on arrival", async () => {
  const { button, output } = await mountBalance()

  // null → 1 is data arriving.
  await userEvent.click(button)

  expect(output.className).toBe("")

  await userEvent.click(button)

  expect(output).toHaveClass("charcuterie-value-changed")

  // A change during the pop swaps the name, which restarts it.
  await userEvent.click(button)

  expect(output).toHaveClass(
    "charcuterie-value-changed-again",
  )
})

test("the pop class comes off when the pop ends", async () => {
  const { button, output } = await mountBalance()

  await userEvent.click(button)

  await userEvent.click(button)

  expect(output).toHaveClass("charcuterie-value-changed")

  finishMotion(output)

  await waitFor(() => {
    expect(output.className).toBe("")
  })
})

/** Two frames: long enough for a cancel the browser queued to arrive. */
const nextFrames = () =>
  new Promise<void>((resolve) => {
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        resolve()
      })
    })
  })

test("under reduced motion, a pop that does not run is settled at once, and turning reduced motion off does not replay it", async () => {
  await emulateReducedMotion(true)

  const { button, output } = await mountBalance()

  await userEvent.click(button)

  await userEvent.click(button)

  // No animation runs for the class, so no `animationend` will come.
  expect(output.className).toBe("")

  await emulateReducedMotion(false)

  await nextFrames()

  expect(output.className).toBe("")
  expect(output.getAnimations()).toHaveLength(0)
})

test("a pop that reduced motion cancels part-way is settled", async () => {
  const { button, output } = await mountBalance()

  await userEvent.click(button)

  await userEvent.click(button)

  // Started, so the browser sends `animationcancel`, not
  // `animationend`, when it stops.
  await nextFrames()

  expect(output).toHaveClass("charcuterie-value-changed")
  expect(output.getAnimations()).toHaveLength(1)

  await emulateReducedMotion(true)

  await waitFor(() => {
    expect(output.className).toBe("")
  })

  await emulateReducedMotion(false)

  await nextFrames()

  expect(output.getAnimations()).toHaveLength(0)
})

test("a pop cancelled before its first frame is settled, though the browser sends no event for it", async () => {
  const { button, output } = await mountBalance()

  await userEvent.click(button)

  // The change commits synchronously, and the element is hidden in
  // the same task, so no frame runs between them: the pop is cancelled
  // before it starts. Chromium sends no `animationcancel` for that.
  flushSync(() => {
    button.click()
  })

  expect(output).toHaveClass("charcuterie-value-changed")

  output.style.display = "none"

  output.getBoundingClientRect()

  await waitFor(() => {
    expect(output.className).toBe("")
  })

  // Shown again, the value does not pop for the old change.
  output.style.display = ""

  output.getBoundingClientRect()

  expect(output.getAnimations()).toHaveLength(0)
})

test("a value that changes while its element is hidden does not pop when it is shown", async () => {
  const { button, output } = await mountBalance()

  await userEvent.click(button)

  output.style.display = "none"

  await userEvent.click(button)

  // Hidden elements run no animation, so none would end.
  expect(output.className).toBe("")

  output.style.display = ""

  output.getBoundingClientRect()

  expect(output.getAnimations()).toHaveLength(0)
})

test("a change during a pop keeps its own pop when the browser cancels the one before it", async () => {
  const { button, output } = await mountBalance()

  await userEvent.click(button)

  await userEvent.click(button)

  await nextFrames()

  expect(output).toHaveClass("charcuterie-value-changed")

  // Swapping the class cancels the first pop as the second starts.
  await userEvent.click(button)

  await nextFrames()

  expect(output).toHaveClass(
    "charcuterie-value-changed-again",
  )
  expect(
    output
      .getAnimations()
      .map(
        (animation) =>
          (animation as CSSAnimation).animationName,
      ),
  ).toEqual(["charcuterie-value-pop-again"])
})

test("a change that also replaces the element pops the new element", async () => {
  const { button } = await mountBalance(true)

  // null → 1 is data arriving, shown in a `span`.
  await userEvent.click(button)

  // 1 → 2 pops, and moves the value into a new `output`.
  await userEvent.click(button)

  await nextFrames()

  const output = button.parentElement?.querySelector(
    "output",
  ) as HTMLElement

  expect(output).toHaveClass("charcuterie-value-changed")
  expect(output.getAnimations()).toHaveLength(1)
})

// A guard, not a fix: a `0s` animation still sends `animationend`.
test("with motion frozen, the pop class comes off", async () => {
  // The suite's own freeze, put back: every animation is `0s`.
  if (frozenStyle !== null) {
    document.head.append(frozenStyle)
  }

  const { button, output } = await mountBalance()

  await userEvent.click(button)

  await userEvent.click(button)

  await waitFor(() => {
    expect(output.className).toBe("")
  })
})
