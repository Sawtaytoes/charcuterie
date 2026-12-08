import { composeStories } from "@storybook/react"
import { useState } from "react"
import { flushSync } from "react-dom"
import { createRoot } from "react-dom/client"
import {
  expect,
  userEvent,
  type within,
} from "storybook/test"
import { test, vi } from "vitest"

import { expectNoAxeViolations } from "../expectNoAxeViolations.testHelpers.ts"
import { mountStory } from "../mountStory.testHelpers.ts"
import * as stories from "./ReorderList.stories.tsx"
import type { ReorderListItem } from "./ReorderList.tsx"
import { ReorderList } from "./ReorderList.tsx"

const { Playground, SingleItem } = composeStories(stories)

/**
 * The rows come back in the DOM order the list draws them, which is
 * the order under test. Reading the labels rather than the positions
 * is deliberate: the printed number is derived from the index, so
 * asserting on it would pass even if the rows had not moved.
 */
const getRowLabels = (canvas: ReturnType<typeof within>) =>
  canvas
    .getAllByRole("listitem")
    .map((row: HTMLElement) => row.textContent ?? "")
    .filter((text: string) => text !== "")

test("moves a row later with the button, and says where it went", async () => {
  const { canvas } = await mountStory(Playground)

  await userEvent.click(
    canvas.getByRole("button", {
      name: "Move Measure the alcove later",
    }),
  )

  expect(getRowLabels(canvas)[0]).toContain(
    "Cut the shelf to width",
  )

  expect(getRowLabels(canvas)[1]).toContain(
    "Measure the alcove",
  )

  /*
   * The POSITION, not just the fact of a move. "Moved" leaves a
   * screen-reader user unable to tell the top of a list from the
   * bottom of thirty.
   */
  expect(
    canvas.getByRole("status", {
      name: "Shelf build activity",
    }),
  ).toHaveTextContent(
    "Moved Measure the alcove to position 2 of 5.",
  )
})

test("moves a row earlier, and the ends stay disabled", async () => {
  const { canvas } = await mountStory(Playground)

  expect(
    canvas.getByRole("button", {
      name: "Move Measure the alcove earlier",
    }),
  ).toBeDisabled()

  expect(
    canvas.getByRole("button", {
      name: "Move Check it is level later",
    }),
  ).toBeDisabled()

  await userEvent.click(
    canvas.getByRole("button", {
      name: "Move Sand the cut edge earlier",
    }),
  )

  expect(getRowLabels(canvas)[1]).toContain(
    "Sand the cut edge",
  )
})

/**
 * The handle is a pointer enhancement, so it must never be the only
 * way to move a row — and on a list that cannot be reordered it must
 * not advertise a gesture that does nothing.
 */
test("a one-row list offers no drag handle", async () => {
  const { canvas } = await mountStory(SingleItem)

  expect(canvas.queryByTitle("Drag to reorder")).toBeNull()
})

test("the handle takes the gesture away from the browser's scroll", async () => {
  const { canvas } = await mountStory(Playground)

  const grip = canvas.getAllByTitle("Drag to reorder")[0]

  /*
   * `touch-action: none` is the whole difference between a drag
   * that works on a desktop and one that also works on the tablet
   * this component was built for. Without it the browser claims
   * the gesture for a scroll and the pointermove stream stops one
   * frame in.
   */
  expect(grip).toHaveStyle({ touchAction: "none" })
})

/**
 * The gesture itself, driven as a real pointer rather than as
 * dispatched `PointerEvent`s.
 *
 * A hand-built event is not enough here, and the difference is not
 * pedantry: `setPointerCapture` rejects an id that matches no
 * ACTIVE pointer, so a synthetic sequence dies inside the handler
 * before a single listener is registered — and the test then
 * passes or fails for a reason the component does not have.
 */
test("drags a row past the one below it", async () => {
  const { canvas } = await mountStory(Playground)

  const grip = canvas.getAllByTitle("Drag to reorder")[0]

  const secondRow = canvas.getAllByRole("listitem")[1]

  if (!grip || !secondRow) {
    throw new Error("The story drew no rows to drag.")
  }

  const to = secondRow.getBoundingClientRect()

  await userEvent.pointer([
    { keys: "[MouseLeft>]", target: grip },
    {
      coords: {
        x: to.x + to.width / 2,
        y: to.y + to.height - 2,
      },
    },
    { keys: "[/MouseLeft]" },
  ])

  expect(getRowLabels(canvas)[0]).toContain(
    "Cut the shelf to width",
  )

  expect(getRowLabels(canvas)[1]).toContain(
    "Measure the alcove",
  )
})

/**
 * A press that goes nowhere must move nothing.
 *
 * The movement threshold is the reason the position can be both a
 * printed number and a handle: without it, a handle is a control
 * you cannot press by accident and then change your mind about,
 * and every stray tap on a row reorders the list.
 */
test("a press with no movement reorders nothing", async () => {
  const { canvas } = await mountStory(Playground)

  const grip = canvas.getAllByTitle("Drag to reorder")[0]

  if (!grip) {
    throw new Error("The story drew no rows to drag.")
  }

  await userEvent.pointer([
    { keys: "[MouseLeft>]", target: grip },
    { keys: "[/MouseLeft]", target: grip },
  ])

  expect(getRowLabels(canvas)[0]).toContain(
    "Measure the alcove",
  )

  expect(
    canvas.getByRole("status", {
      name: "Shelf build activity",
    }),
  ).toHaveTextContent("")
})

test("has no axe violations", async () => {
  const { canvasElement } = await mountStory(Playground)

  await expectNoAxeViolations(canvasElement)
})

test("a leaving row keeps its position and reports both ends, so its move buttons stay disabled", () => {
  // About the motion, so the suite's freeze is lifted for this test.
  const frozenStyle = document.getElementById(
    "charcuterie-freeze-motion",
  )

  frozenStyle?.remove()

  const host = document.createElement("div")

  host.style.setProperty("--duration-fast", "600ms")
  host.style.setProperty("--duration-normal", "600ms")

  document.body.append(host)

  const root = createRoot(host)

  const toList = (items: ReorderListItem[]) => (
    <ReorderList
      elementType="ul"
      items={items}
      label="Rows"
      onReorder={() => {}}
      renderItem={({
        isExiting,
        isFirst,
        isLast,
        item,
        position,
      }) =>
        `${item.label}:${String(position)}:${String(isExiting)}:${String(isFirst)}:${String(isLast)}`
      }
    />
  )

  const rows = [
    { key: "a", label: "A" },
    { key: "b", label: "B" },
    { key: "c", label: "C" },
  ]

  try {
    flushSync(() => {
      root.render(toList(rows))
    })

    flushSync(() => {
      root.render(
        toList(rows.filter((row) => row.key !== "b")),
      )
    })

    expect(
      [...host.querySelectorAll("li")].map(
        (row) => row.textContent,
      ),
    ).toEqual([
      "A:1:false:true:false",
      "B:2:true:true:true",
      "C:2:false:false:true",
    ])
  } finally {
    root.unmount()

    host.remove()

    if (frozenStyle !== null) {
      document.head.append(frozenStyle)
    }
  }
})

/**
 * A list whose rows can be removed from outside it while a drag is
 * live, as a host's live data does. Motion is on, with the lengths
 * each test asks for, because what is under test is what the list
 * does while a removed row leaves and its gap closes.
 */
const mountLiveList = ({
  exitMs,
  heights = {},
  slideMs,
}: {
  exitMs: number
  heights?: Record<string, number>
  slideMs: number
}) => {
  const frozenStyle = document.getElementById(
    "charcuterie-freeze-motion",
  )

  frozenStyle?.remove()

  const host = document.createElement("div")

  host.style.setProperty(
    "--duration-fast",
    `${String(exitMs)}ms`,
  )
  host.style.setProperty(
    "--duration-normal",
    `${String(slideMs)}ms`,
  )

  document.body.prepend(host)

  const root = createRoot(host)

  let removeRow: (key: string) => void = () => {}

  const LiveList = () => {
    const [items, setItems] = useState<ReorderListItem[]>([
      { key: "a", label: "A" },
      { key: "b", label: "B" },
      { key: "c", label: "C" },
      { key: "d", label: "D" },
      { key: "e", label: "E" },
    ])

    removeRow = (key) => {
      setItems((current) =>
        current.filter((one) => one.key !== key),
      )
    }

    return (
      <ReorderList
        elementType="ul"
        items={items}
        label="Rows"
        onReorder={(fromIndex, toIndex) => {
          setItems((current) => {
            const next = [...current]

            const [moved] = next.splice(fromIndex, 1)

            if (moved) {
              next.splice(toIndex, 0, moved)
            }

            return next
          })
        }}
        renderItem={({ gripProps, item }) => (
          <div
            style={{
              blockSize: `${String(heights[item.key] ?? 40)}px`,
            }}
          >
            <span {...gripProps}>{item.label}</span>
          </div>
        )}
      />
    )
  }

  flushSync(() => {
    root.render(<LiveList />)
  })

  const getRow = (key: string) => {
    const row = host.querySelector(
      `[data-motion-key="${key}"]`,
    )

    if (!(row instanceof HTMLElement)) {
      throw new Error(`The list drew no row ${key}.`)
    }

    return row
  }

  return {
    cleanup: () => {
      root.unmount()

      host.remove()

      if (frozenStyle !== null) {
        document.head.append(frozenStyle)
      }
    },
    getGrip: (key: string) => {
      const grip = getRow(key).querySelector("[title]")

      if (!(grip instanceof HTMLElement)) {
        throw new Error(`Row ${key} has no grip.`)
      }

      return grip
    },
    getOrder: () =>
      Array.from(
        host.querySelectorAll("[data-reorder-item]"),
        (row) => row.getAttribute("data-reorder-item"),
      ),
    getRow,
    host,
    removeRow: (key: string) => {
      flushSync(() => {
        removeRow(key)
      })
    },
  }
}

const waitForStillness = async (host: HTMLElement) => {
  await vi.waitFor(() => {
    expect(
      host.querySelector(".charcuterie-item-exit"),
    ).toBeNull()

    expect(
      host.getAnimations({ subtree: true }),
    ).toHaveLength(0)
  })
}

const nextFrame = () =>
  new Promise<void>((resolve) => {
    requestAnimationFrame(() => {
      resolve()
    })
  })

/**
 * A removed row stays in place while it fades, but it is no longer an
 * item. A drop measured against the rows as they were at grab counts
 * it as a slot, and lands one row too low.
 */
test("a row that is still leaving is not counted as a drop slot", async () => {
  const list = mountLiveList({ exitMs: 5000, slideMs: 50 })

  try {
    const user = userEvent.setup()

    const grip = list.getGrip("a")

    const start = grip.getBoundingClientRect()

    await user.pointer([
      { keys: "[MouseLeft>]", target: grip },
      { coords: { x: start.x + 2, y: start.y + 10 } },
    ])

    list.removeRow("c")

    await nextFrame()

    expect(
      list
        .getRow("c")
        .classList.contains("charcuterie-item-exit"),
    ).toBe(true)

    const to = list.getRow("d").getBoundingClientRect()

    await user.pointer([
      { coords: { x: to.x + 2, y: to.bottom - 2 } },
      { keys: "[/MouseLeft]" },
    ])

    expect(list.getOrder()).toEqual(["b", "d", "a", "e"])
  } finally {
    list.cleanup()
  }
})

/**
 * When the leaving row is gone, the rows below it slide up into its
 * gap. The drop slots have to move with them: the pointer over the
 * bottom of D means "after D" wherever D now is.
 */
test("the drop slots follow the rows when a removed row's gap closes mid-drag", async () => {
  const list = mountLiveList({
    exitMs: 50,
    heights: { c: 120 },
    slideMs: 50,
  })

  try {
    const user = userEvent.setup()

    const grip = list.getGrip("a")

    const start = grip.getBoundingClientRect()

    await user.pointer([
      { keys: "[MouseLeft>]", target: grip },
      { coords: { x: start.x + 2, y: start.y + 10 } },
    ])

    list.removeRow("c")

    await waitForStillness(list.host)

    const to = list.getRow("d").getBoundingClientRect()

    await user.pointer([
      { coords: { x: to.x + 2, y: to.bottom - 2 } },
      { keys: "[/MouseLeft]" },
    ])

    expect(list.getOrder()).toEqual(["b", "d", "a", "e"])
  } finally {
    list.cleanup()
  }
})

/**
 * The dragged row's index changes when a row above it leaves. A drop
 * that still used the index from grab would move the row that took
 * its place.
 */
test("the dragged row is the one that moves when a row above it leaves", async () => {
  const list = mountLiveList({ exitMs: 50, slideMs: 50 })

  try {
    const user = userEvent.setup()

    const grip = list.getGrip("d")

    const start = grip.getBoundingClientRect()

    await user.pointer([
      { keys: "[MouseLeft>]", target: grip },
      { coords: { x: start.x + 2, y: start.y - 10 } },
    ])

    list.removeRow("b")

    await waitForStillness(list.host)

    const to = list.getRow("a").getBoundingClientRect()

    await user.pointer([
      { coords: { x: to.x + 2, y: to.top + 2 } },
      { keys: "[/MouseLeft]" },
    ])

    expect(list.getOrder()).toEqual(["d", "a", "c", "e"])
  } finally {
    list.cleanup()
  }
})

/**
 * A row removed while it is being dragged takes its drag with it.
 * Its drop would otherwise move whichever row now holds its index.
 */
test("removing the dragged row ends its drag and moves nothing", async () => {
  const list = mountLiveList({ exitMs: 50, slideMs: 50 })

  try {
    const user = userEvent.setup()

    const grip = list.getGrip("b")

    const start = grip.getBoundingClientRect()

    let pointerId = 0

    grip.addEventListener("pointerdown", (event) => {
      pointerId = event.pointerId
    })

    await user.pointer([
      { keys: "[MouseLeft>]", target: grip },
      { coords: { x: start.x + 2, y: start.y + 10 } },
    ])

    list.removeRow("b")

    await waitForStillness(list.host)

    const to = list.getRow("e").getBoundingClientRect()

    // Dispatched by hand: user-event cannot move a press whose
    // target has left the document. The hook listens on the window
    // for the pointer that pressed the grip.
    for (const type of ["pointermove", "pointerup"]) {
      globalThis.dispatchEvent(
        new PointerEvent(type, {
          bubbles: true,
          cancelable: true,
          clientX: to.x + 2,
          clientY: to.bottom - 2,
          pointerId,
        }),
      )
    }

    await nextFrame()

    expect(list.getOrder()).toEqual(["a", "c", "d", "e"])

    expect(
      list.host.querySelector('[role="status"]'),
    ).toHaveTextContent("")
  } finally {
    list.cleanup()
  }
})

/**
 * The drag that ended because its row left must not reach the next
 * one. The leaving row is still animating, and a watcher that kept
 * following that animation would end every drag started before the
 * animation finished.
 */
test("a drag started while an earlier dragged row is still leaving is not ended by it", async () => {
  const list = mountLiveList({ exitMs: 5000, slideMs: 50 })

  try {
    const grip = list.getGrip("b")

    const start = grip.getBoundingClientRect()

    let pointerId = 0

    grip.addEventListener("pointerdown", (event) => {
      pointerId = event.pointerId
    })

    await userEvent
      .setup()
      .pointer([
        { keys: "[MouseLeft>]", target: grip },
        { coords: { x: start.x + 2, y: start.y + 10 } },
      ])

    list.removeRow("b")

    await nextFrame()

    globalThis.dispatchEvent(
      new PointerEvent("pointerup", {
        bubbles: true,
        clientX: start.x + 2,
        clientY: start.y + 10,
        pointerId,
      }),
    )

    expect(
      list
        .getRow("b")
        .classList.contains("charcuterie-item-exit"),
    ).toBe(true)

    const user = userEvent.setup()

    const nextGrip = list.getGrip("d")

    const nextStart = nextGrip.getBoundingClientRect()

    await user.pointer([
      { keys: "[MouseLeft>]", target: nextGrip },
      {
        coords: { x: nextStart.x + 2, y: nextStart.y - 10 },
      },
    ])

    await nextFrame()

    await nextFrame()

    const to = list.getRow("a").getBoundingClientRect()

    await user.pointer([
      { coords: { x: to.x + 2, y: to.top + 2 } },
      { keys: "[/MouseLeft]" },
    ])

    expect(list.getOrder()).toEqual(["d", "a", "c", "e"])
  } finally {
    list.cleanup()
  }
})

/**
 * Escape ends a drag, and moving on starts it again. The first start's
 * watcher must go with it, or it stays on the list and acts on every
 * drag after it.
 */
test("a drag abandoned with Escape leaves nothing watching the list", async () => {
  const list = mountLiveList({ exitMs: 50, slideMs: 50 })

  // Each observer that started watching inside the list and has not
  // disconnected. A drag order alone cannot show a leak: a leaked
  // watcher does nothing visible until it is handed another drag.
  const watching = new Set<MutationObserver>()

  const { disconnect, observe } = MutationObserver.prototype

  const observeSpy = vi
    .spyOn(MutationObserver.prototype, "observe")
    .mockImplementation(function observeAndCount(
      this: MutationObserver,
      target,
      options,
    ) {
      if (list.host.contains(target)) {
        watching.add(this)
      }

      observe.call(this, target, options)
    })

  const disconnectSpy = vi
    .spyOn(MutationObserver.prototype, "disconnect")
    .mockImplementation(function disconnectAndCount(
      this: MutationObserver,
    ) {
      watching.delete(this)

      disconnect.call(this)
    })

  try {
    const user = userEvent.setup()

    const grip = list.getGrip("a")

    const start = grip.getBoundingClientRect()

    await user.pointer([
      { keys: "[MouseLeft>]", target: grip },
      { coords: { x: start.x + 2, y: start.y + 10 } },
    ])

    await user.keyboard("{Escape}")

    await user.pointer([
      { coords: { x: start.x + 2, y: start.y + 2 } },
      { keys: "[/MouseLeft]" },
    ])

    expect(list.getOrder()).toEqual([
      "a",
      "b",
      "c",
      "d",
      "e",
    ])

    expect(watching.size).toBe(0)

    const nextGrip = list.getGrip("d")

    const nextStart = nextGrip.getBoundingClientRect()

    await user.pointer([
      { keys: "[MouseLeft>]", target: nextGrip },
      {
        coords: { x: nextStart.x + 2, y: nextStart.y - 10 },
      },
    ])

    list.removeRow("a")

    await waitForStillness(list.host)

    const to = list.getRow("b").getBoundingClientRect()

    await user.pointer([
      { coords: { x: to.x + 2, y: to.top + 2 } },
      { keys: "[/MouseLeft]" },
    ])

    expect(list.getOrder()).toEqual(["d", "b", "c", "e"])

    expect(watching.size).toBe(0)
  } finally {
    observeSpy.mockRestore()

    disconnectSpy.mockRestore()

    list.cleanup()
  }
})
