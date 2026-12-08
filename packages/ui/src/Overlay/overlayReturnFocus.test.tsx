import type { ReactNode } from "react"
import type { Root } from "react-dom/client"
import { createRoot } from "react-dom/client"
import { expect, userEvent, waitFor } from "storybook/test"
import { afterEach, beforeEach, test } from "vitest"
import {
  finishMotion,
  HELD_MOTION,
} from "../motion.testHelpers.ts"
import {
  ConfirmFromFieldRemoved,
  ConfirmRemovesOpenerBesideChart,
  DeleteRowWithConfirm,
  DetailsFromChartLink,
  LastTwoCloseAndOpenerLeavesTabOrder,
  LastTwoCloseTogether,
  MenuThenModal,
  ModalRemovedAfterClose,
  ModalRemovedBesideHiddenModal,
  ModalSavesToChart,
  ModalWithoutOpener,
  NestedDialogClosedFromPopover,
  NestedDialogClosesOuter,
  PopoverOpenerInModal,
  StackedConfirmRemovesOpener,
  StackedModals,
  StackedModalsOpenedTogether,
  StackReplacedByResult,
  SwappedModals,
  ThreeStackedModals,
  TwoLayersCloseTogether,
  UnstackedModals,
} from "./overlayReturnFocus.storyHelpers.tsx"

/**
 * About focus during the exit motion, so the suite's motion freeze is
 * lifted: frozen, a closed panel unmounts in the same commit, which is
 * the path that already worked.
 */
const FREEZE_ID = "charcuterie-freeze-motion"

let frozenStyle: HTMLElement | null = null

const mounted: { host: HTMLElement; root: Root }[] = []

/**
 * The text of each element that took focus, in order. A test reads
 * it to show that focus never passed through a place it should not
 * go, even for a moment: a `toHaveFocus` at the end cannot see that.
 */
let focusLog: string[] = []

const logFocus = (event: FocusEvent) => {
  const { target } = event

  if (target instanceof HTMLElement) {
    focusLog.push(target.textContent ?? "")
  }
}

beforeEach(() => {
  frozenStyle = document.getElementById(FREEZE_ID)

  frozenStyle?.remove()

  focusLog = []

  document.addEventListener("focusin", logFocus, true)
})

afterEach(() => {
  document.removeEventListener("focusin", logFocus, true)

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

  document.body.append(host)

  const root = createRoot(host)

  root.render(node)

  mounted.push({ host, root })

  return host
}

const getButton = (name: string) =>
  [...document.querySelectorAll("button")].find(
    (button) => button.textContent === name,
  ) as HTMLButtonElement

/**
 * Two animation frames. floating-ui moves a panel's initial focus on
 * the next frame, so a focus that is right only until then is caught
 * after this.
 */
const nextFrames = () =>
  new Promise<void>((resolve) => {
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        resolve()
      })
    })
  })

/** Opens the outer modal, then the inner one from inside it. */
const openStackedModals = async () => {
  mount(<StackedModals />)

  await waitFor(() => {
    expect(getButton("Open outer")).toBeDefined()
  })

  await userEvent.click(getButton("Open outer"))

  await waitFor(() => {
    expect(getButton("First in outer")).toHaveFocus()
  })

  await userEvent.click(getButton("Open inner"))

  await waitFor(() => {
    expect(getButton("Inside inner")).toHaveFocus()
  })
}

test("closing a modal that a stacked modal covered returns focus to the button that opened it", async () => {
  mount(<StackedModals />)

  await waitFor(() => {
    expect(getButton("Open outer")).toBeDefined()
  })

  const outerTrigger = getButton("Open outer")

  await userEvent.click(outerTrigger)

  await waitFor(() => {
    expect(getButton("Open inner")).toBeDefined()
  })

  await userEvent.click(getButton("Open inner"))

  await waitFor(() => {
    expect(getButton("Inside inner")).toBeDefined()
  })

  // The inner closes, and focus goes back to the button in the outer
  // that opened it.
  await userEvent.keyboard("{Escape}")

  await waitFor(() => {
    expect(getButton("Open inner")).toHaveFocus()
  })

  // The outer closes. Its focus manager was re-enabled when the inner
  // left, but focus still goes back to the button that opened the
  // OUTER, not to a button inside the outer, which is inert while it
  // leaves and cannot hold focus.
  await userEvent.keyboard("{Escape}")

  await waitFor(() => {
    expect(outerTrigger).toHaveFocus()
  })
})

test("closing a covering modal leaves focus on its opener, not on the first button of the modal under it", async () => {
  await openStackedModals()

  focusLog = []

  await userEvent.keyboard("{Escape}")

  await waitFor(() => {
    expect(getButton("Open inner")).toHaveFocus()
  })

  // The outer's focus manager is turned back on as the inner leaves.
  // It must not run its initial focus again a frame later.
  await nextFrames()

  expect(getButton("Open inner")).toHaveFocus()

  expect(focusLog).toEqual(["Open inner"])
})

test("a covering modal that closes later, from a timer, still returns focus to its opener", async () => {
  await openStackedModals()

  // Cleared before the click: the timer can close the inner before
  // `click` resolves.
  focusLog = []

  await userEvent.click(getButton("Save"))

  await waitFor(() => {
    expect(getButton("Open inner")).toHaveFocus()
  })

  await nextFrames()

  expect(getButton("Open inner")).toHaveFocus()

  expect(focusLog).toEqual(["Save", "Open inner"])
})

test("opening a modal over another does not move focus out to the page on the way", async () => {
  mount(<StackedModals />)

  await waitFor(() => {
    expect(getButton("Open outer")).toBeDefined()
  })

  await userEvent.click(getButton("Open outer"))

  await waitFor(() => {
    expect(getButton("First in outer")).toHaveFocus()
  })

  focusLog = []

  await userEvent.click(getButton("Open inner"))

  await waitFor(() => {
    expect(getButton("Inside inner")).toHaveFocus()
  })

  await nextFrames()

  // Not "Open outer", which is on the page behind both modals: the
  // outer's focus manager, turned off because the inner covers it,
  // must not return focus as though the outer had closed.
  expect(focusLog).toEqual(["Open inner", "Inside inner"])
})

for (const isConfirmFirst of [false, true]) {
  test(`when a covering modal's opener is removed, focus stays in the modal under it (confirm rendered ${isConfirmFirst ? "before" : "after"} the list)`, async () => {
    mount(
      <StackedConfirmRemovesOpener
        isConfirmFirst={isConfirmFirst}
      />,
    )

    await waitFor(() => {
      expect(getButton("Open list")).toBeDefined()
    })

    await userEvent.click(getButton("Open list"))

    await waitFor(() => {
      expect(getButton("Delete row")).toHaveFocus()
    })

    await userEvent.click(getButton("Delete row"))

    await waitFor(() => {
      expect(getButton("Confirm")).toHaveFocus()
    })

    focusLog = []

    await userEvent.click(getButton("Confirm"))

    // The row and its Delete button are gone. Focus goes to the
    // list's first button that is left, not out to "Open list" on the
    // page. Rendered first, the confirm picks its target before React
    // removes the row, so it picks the Delete button that is about to
    // go, and the list takes focus itself.
    await waitFor(() => {
      expect(getButton("Done")).toHaveFocus()
    })

    await nextFrames()

    expect(getButton("Done")).toHaveFocus()

    expect(focusLog).not.toContain("Open list")
  })
}

test("closing the top of two modals opened together sends focus into the one under it", async () => {
  mount(<StackedModalsOpenedTogether />)

  await waitFor(() => {
    expect(getButton("Open both")).toBeDefined()
  })

  await userEvent.click(getButton("Open both"))

  await waitFor(() => {
    expect(getButton("Inside upper")).toHaveFocus()
  })

  focusLog = []

  await userEvent.keyboard("{Escape}")

  await waitFor(() => {
    expect(getButton("First in lower")).toHaveFocus()
  })

  await nextFrames()

  expect(getButton("First in lower")).toHaveFocus()

  expect(focusLog).not.toContain("Open both")
})

test("in a stack of three, focus goes to the modal left on the stack when the second closed while covered", async () => {
  mount(<ThreeStackedModals />)

  await waitFor(() => {
    expect(getButton("Open first")).toBeDefined()
  })

  await userEvent.click(getButton("Open first"))

  await waitFor(() => {
    expect(getButton("First in first")).toHaveFocus()
  })

  await userEvent.click(getButton("Open second"))

  await waitFor(() => {
    expect(
      getButton("Open third with nothing focused"),
    ).toHaveFocus()
  })

  await userEvent.click(
    getButton("Open third with nothing focused"),
  )

  await waitFor(() => {
    expect(getButton("Close the second")).toHaveFocus()
  })

  await userEvent.click(getButton("Close the second"))

  finishMotion(document.body)

  await waitFor(() => {
    expect(
      getButton("Open third with nothing focused"),
    ).toBeUndefined()
  })

  focusLog = []

  await userEvent.keyboard("{Escape}")

  await waitFor(() => {
    expect(getButton("First in first")).toHaveFocus()
  })

  await nextFrames()

  expect(getButton("First in first")).toHaveFocus()

  expect(focusLog).not.toContain("Open first")
})

test("when a covering modal's opener can no longer take focus, focus goes elsewhere in the modal under it", async () => {
  await openStackedModals()

  await userEvent.click(getButton("Hide the opener"))

  focusLog = []

  await userEvent.keyboard("{Escape}")

  // "Open inner" is under `visibility: hidden` and cannot take focus.
  // The outer's first button can.
  await waitFor(() => {
    expect(getButton("First in outer")).toHaveFocus()
  })

  await nextFrames()

  expect(getButton("First in outer")).toHaveFocus()

  expect(focusLog).not.toContain("Open outer")
})

for (const isUpperFirst of [false, true]) {
  test(`closing two modals of three in one update sends focus into the one left (upper rendered ${isUpperFirst ? "before" : "after"} the middle)`, async () => {
    mount(
      <TwoLayersCloseTogether
        isUpperFirst={isUpperFirst}
      />,
    )

    await waitFor(() => {
      expect(getButton("Open both")).toBeDefined()
    })

    await userEvent.click(getButton("Open both"))

    await waitFor(() => {
      expect(getButton("Open upper")).toHaveFocus()
    })

    await userEvent.click(getButton("Open upper"))

    await waitFor(() => {
      expect(getButton("Close two")).toHaveFocus()
    })

    focusLog = []

    await userEvent.click(getButton("Close two"))

    await waitFor(() => {
      expect(getButton("First in outer")).toHaveFocus()
    })

    await nextFrames()

    expect(getButton("First in outer")).toHaveFocus()

    // Never out to the page, and never through the middle modal,
    // which is closing.
    expect(focusLog).toEqual(["First in outer"])
  })
}

test("a modal opened from a popover inside another modal returns focus to the popover's button", async () => {
  mount(<PopoverOpenerInModal />)

  await waitFor(() => {
    expect(getButton("Open outer")).toBeDefined()
  })

  await userEvent.click(getButton("Open outer"))

  await waitFor(() => {
    expect(getButton("Options")).toHaveFocus()
  })

  await userEvent.click(getButton("Options"))

  // The popover's own initial focus, which floating-ui moves on the
  // next frame. Clicked sooner, it can land after the click.
  await waitFor(() => {
    expect(
      getButton("Open inner from popover"),
    ).toHaveFocus()
  })

  await userEvent.click(
    getButton("Open inner from popover"),
  )

  await waitFor(() => {
    expect(getButton("Inside inner")).toHaveFocus()
  })

  const opener = getButton("Open inner from popover")

  focusLog = []

  await userEvent.keyboard("{Escape}")

  // The popover stays open while the inner modal covers it, and its
  // button is still there, so it takes focus back, though it is
  // outside the outer modal's panel in the page.
  await nextFrames()

  expect(opener.isConnected).toBe(true)

  expect(opener).toHaveFocus()

  expect(focusLog).not.toContain("Open outer")
})

test("focus the user moved to a toast stays there when a covering modal closes", async () => {
  await openStackedModals()

  getButton("Save").click()

  // In the same task as the click, so before the Save's timer
  // closes the inner, focus moves to the toast's Undo.
  getButton("Undo").focus()

  await waitFor(() => {
    expect(getButton("Save")).toBeUndefined()
  })

  await nextFrames()

  expect(getButton("Undo")).toHaveFocus()
})

test("focus left on the page behind the modals comes back into the one left open", async () => {
  await openStackedModals()

  getButton("Save").click()

  // In the same task as the click, so before the Save's timer
  // closes the inner, focus moves to page content behind both
  // modals, as code can move it.
  getButton("Elsewhere").focus()

  await waitFor(() => {
    expect(getButton("Save")).toBeUndefined()
  })

  // The last control the user used in the outer.
  await waitFor(() => {
    expect(getButton("Open inner")).toHaveFocus()
  })

  await nextFrames()

  expect(getButton("Open inner")).toHaveFocus()
})

for (const isUpperFirst of [false, true]) {
  test(`closing the last two modals together returns focus to the page (upper rendered ${isUpperFirst ? "before" : "after"} the lower)`, async () => {
    mount(
      <LastTwoCloseTogether isUpperFirst={isUpperFirst} />,
    )

    await waitFor(() => {
      expect(getButton("Open lower")).toBeDefined()
    })

    await userEvent.click(getButton("Open lower"))

    await waitFor(() => {
      expect(getButton("Open upper")).toHaveFocus()
    })

    await userEvent.click(getButton("Open upper"))

    await waitFor(() => {
      expect(getButton("Close both")).toHaveFocus()
    })

    await userEvent.click(getButton("Close both"))

    // While both are still leaving: motion is not frozen here.
    await waitFor(() => {
      expect(getButton("Open lower")).toHaveFocus()
    })

    await nextFrames()

    expect(getButton("Open lower")).toHaveFocus()
  })
}

for (const isUpperFirst of [false, true]) {
  test(`removing the last two modals from the page together returns focus to the page (upper rendered ${isUpperFirst ? "before" : "after"} the lower)`, async () => {
    mount(
      <LastTwoCloseTogether
        isRemoved
        isUpperFirst={isUpperFirst}
      />,
    )

    await waitFor(() => {
      expect(getButton("Open lower")).toBeDefined()
    })

    await userEvent.click(getButton("Open lower"))

    await waitFor(() => {
      expect(getButton("Open upper")).toHaveFocus()
    })

    await userEvent.click(getButton("Open upper"))

    await waitFor(() => {
      expect(getButton("Close both")).toHaveFocus()
    })

    await userEvent.click(getButton("Close both"))

    // Neither modal closed first: both left the page while open.
    await waitFor(() => {
      expect(getButton("Close both")).toBeUndefined()
    })

    await waitFor(() => {
      expect(getButton("Open lower")).toHaveFocus()
    })

    await nextFrames()

    expect(getButton("Open lower")).toHaveFocus()
  })
}

test("a modal the page removes after it closed leaves focus where the user moved it", async () => {
  mount(<ModalRemovedAfterClose />)

  await waitFor(() => {
    expect(getButton("Open")).toBeDefined()
  })

  await userEvent.click(getButton("Open"))

  await waitFor(() => {
    expect(getButton("Close")).toHaveFocus()
  })

  // Held, so the modal is still leaving when the page removes it; see
  // `HELD_MOTION`.
  const rootStyle = document.documentElement.style

  rootStyle.setProperty("--duration-fast", HELD_MOTION)

  try {
    await userEvent.click(getButton("Close"))

    await waitFor(() => {
      expect(getButton("Open")).toHaveFocus()
    })

    // The user clicks something on the page that takes no focus, and
    // that removes the modal.
    getButton("Open").blur()

    focusLog = []

    getButton("Remove the modal").click()

    await waitFor(() => {
      expect(getButton("Close")).toBeUndefined()
    })

    await nextFrames()

    expect(document.activeElement).toBe(document.body)

    expect(focusLog).toEqual([])
  } finally {
    rootStyle.removeProperty("--duration-fast")
  }
})

for (const isUpperFirst of [false, true]) {
  test(`two modals replaced by a third in one update send focus straight into it (upper rendered ${isUpperFirst ? "before" : "after"} the lower)`, async () => {
    mount(
      <StackReplacedByResult isUpperFirst={isUpperFirst} />,
    )

    await waitFor(() => {
      expect(getButton("Open editor")).toBeDefined()
    })

    await userEvent.click(getButton("Open editor"))

    await waitFor(() => {
      expect(getButton("Open upper")).toHaveFocus()
    })

    await userEvent.click(getButton("Open upper"))

    await waitFor(() => {
      expect(getButton("Save")).toHaveFocus()
    })

    focusLog = []

    await userEvent.click(getButton("Save"))

    await waitFor(() => {
      expect(getButton("Result")).toHaveFocus()
    })

    await nextFrames()

    // Never "Open editor", on the page behind the modals.
    expect(focusLog).toEqual(["Result"])
  })
}

for (const isUpperFirst of [false, true]) {
  test(`when the page opener can no longer take focus, focus goes to the element the user focused before it (upper rendered ${isUpperFirst ? "before" : "after"} the lower)`, async () => {
    mount(
      <LastTwoCloseAndOpenerLeavesTabOrder
        isUpperFirst={isUpperFirst}
      />,
    )

    await waitFor(() => {
      expect(getButton("Earlier")).toBeDefined()
    })

    getButton("Earlier").focus()

    const editLink = [
      ...document.querySelectorAll("a"),
    ].find((link) => link.textContent === "Edit")

    if (editLink === undefined) {
      throw new Error("The Edit link is missing.")
    }

    await userEvent.click(editLink)

    await waitFor(() => {
      expect(getButton("Open upper")).toHaveFocus()
    })

    await userEvent.click(getButton("Open upper"))

    await waitFor(() => {
      expect(getButton("Close both")).toHaveFocus()
    })

    await userEvent.click(getButton("Close both"))

    await waitFor(() => {
      expect(getButton("Earlier")).toHaveFocus()
    })

    await nextFrames()

    expect(getButton("Earlier")).toHaveFocus()
  })
}

test("when a covering modal's opener is removed, focus goes to an SVG tab stop in the modal under it", async () => {
  mount(<ConfirmRemovesOpenerBesideChart />)

  await waitFor(() => {
    expect(getButton("Open list")).toBeDefined()
  })

  await userEvent.click(getButton("Open list"))

  const chartLink = document.querySelector(
    'svg[aria-label="Chart"] a',
  )

  await waitFor(() => {
    expect(chartLink).toHaveFocus()
  })

  await userEvent.click(getButton("Delete row"))

  await waitFor(() => {
    expect(getButton("Confirm")).toHaveFocus()
  })

  await userEvent.click(getButton("Confirm"))

  await waitFor(() => {
    expect(chartLink).toHaveFocus()
  })

  await nextFrames()

  expect(chartLink).toHaveFocus()
})

test("a covering modal removed from the page returns focus to the text field that opened it", async () => {
  mount(<ConfirmFromFieldRemoved />)

  await waitFor(() => {
    expect(getButton("Open editor")).toBeDefined()
  })

  await userEvent.click(getButton("Open editor"))

  await waitFor(() => {
    expect(getButton("Help")).toHaveFocus()
  })

  const summary = document.querySelector(
    'input[aria-label="Summary"]',
  )

  if (!(summary instanceof HTMLInputElement)) {
    throw new Error("The Summary field is missing.")
  }

  await userEvent.click(summary)

  await userEvent.keyboard("{Control>}{Enter}{/Control}")

  await waitFor(() => {
    expect(getButton("Discard")).toHaveFocus()
  })

  focusLog = []

  await userEvent.keyboard("{Escape}")

  await waitFor(() => {
    expect(getButton("Discard")).toBeUndefined()
  })

  await waitFor(() => {
    expect(summary).toHaveFocus()
  })

  await nextFrames()

  expect(summary).toHaveFocus()

  expect(focusLog).toEqual([""])
})

test("a modal kept open under display: none does not stop focus going back to the page", async () => {
  mount(<ModalRemovedBesideHiddenModal />)

  await waitFor(() => {
    expect(getButton("Open")).toBeDefined()
  })

  // From code: the hidden modal's scrim covers the page.
  getButton("Open").focus()

  getButton("Open").click()

  await waitFor(() => {
    expect(getButton("Remove")).toHaveFocus()
  })

  getButton("Remove").click()

  await waitFor(() => {
    expect(getButton("Remove")).toBeUndefined()
  })

  await waitFor(() => {
    expect(getButton("Open")).toHaveFocus()
  })
})

test("a modal opened from an SVG link in the modal under it returns focus to that link", async () => {
  mount(<DetailsFromChartLink />)

  await waitFor(() => {
    expect(getButton("Open chart")).toBeDefined()
  })

  await userEvent.click(getButton("Open chart"))

  await waitFor(() => {
    expect(getButton("Chart help")).toHaveFocus()
  })

  const detailsLink = document.querySelector(
    'svg[aria-label="Plot"] a',
  )

  if (!(detailsLink instanceof SVGAElement)) {
    throw new Error("The Details link is missing.")
  }

  detailsLink.focus()

  await userEvent.click(detailsLink)

  await waitFor(() => {
    expect(getButton("Inside details")).toHaveFocus()
  })

  await userEvent.keyboard("{Escape}")

  await waitFor(() => {
    expect(detailsLink).toHaveFocus()
  })

  await nextFrames()

  expect(detailsLink).toHaveFocus()
})

for (const { isNested, isRemoved, name } of [
  {
    isNested: false,
    isRemoved: false,
    name: "side by side",
  },
  { isNested: true, isRemoved: false, name: "nested" },
  {
    isNested: false,
    isRemoved: true,
    name: "side by side, removed on close",
  },
  {
    isNested: true,
    isRemoved: true,
    name: "nested, removed on close",
  },
]) {
  test(`without a stack provider, closing the second of two modals returns focus to its opener in the first (${name})`, async () => {
    mount(
      <UnstackedModals
        isNested={isNested}
        isRemoved={isRemoved}
      />,
    )

    await waitFor(() => {
      expect(getButton("Open list")).toBeDefined()
    })

    await userEvent.click(getButton("Open list"))

    await waitFor(() => {
      expect(getButton("First in list")).toHaveFocus()
    })

    await userEvent.click(getButton("Rename"))

    await waitFor(() => {
      expect(getButton("Cancel")).toHaveFocus()
    })

    focusLog = []

    await userEvent.click(getButton("Cancel"))

    await waitFor(() => {
      expect(getButton("Rename")).toHaveFocus()
    })

    await nextFrames()

    expect(getButton("Rename")).toHaveFocus()

    expect(focusLog).toEqual(["Rename"])

    await userEvent.click(getButton("Rename"))

    await waitFor(() => {
      expect(getButton("Cancel")).toHaveFocus()
    })

    focusLog = []

    await userEvent.keyboard("{Escape}")

    await waitFor(() => {
      expect(getButton("Rename")).toHaveFocus()
    })

    await nextFrames()

    expect(focusLog).toEqual(["Rename"])
  })
}

test("without a stack provider, a modal opened from a toast returns focus to the toast", async () => {
  mount(<UnstackedModals hasToastOpener />)

  await waitFor(() => {
    expect(getButton("Open list")).toBeDefined()
  })

  await userEvent.click(getButton("Open list"))

  await waitFor(() => {
    expect(getButton("First in list")).toHaveFocus()
  })

  await userEvent.click(getButton("Edit from toast"))

  await waitFor(() => {
    expect(getButton("Cancel")).toHaveFocus()
  })

  focusLog = []

  await userEvent.keyboard("{Escape}")

  await waitFor(() => {
    expect(getButton("Edit from toast")).toHaveFocus()
  })

  await nextFrames()

  expect(focusLog).toEqual(["Edit from toast"])
})

test("on a stack, a modal opened from a toast returns focus into the modal left open, not to the toast", async () => {
  mount(<UnstackedModals hasProvider hasToastOpener />)

  await waitFor(() => {
    expect(getButton("Open list")).toBeDefined()
  })

  await userEvent.click(getButton("Open list"))

  await waitFor(() => {
    expect(getButton("First in list")).toHaveFocus()
  })

  await userEvent.click(getButton("Edit from toast"))

  await waitFor(() => {
    expect(getButton("Cancel")).toHaveFocus()
  })

  focusLog = []

  await userEvent.keyboard("{Escape}")

  // The toast leaves on its own timer, and focus left on it would
  // fall to the page while the list is still open.
  await waitFor(() => {
    expect(getButton("First in list")).toHaveFocus()
  })

  await nextFrames()

  expect(focusLog).toEqual(["First in list"])
})

test("on a stack, when the return into the modal left open fails, focus still does not go to the toast that opened the top one", async () => {
  mount(
    <UnstackedModals
      hasChartLink
      hasProvider
      hasToastOpener
    />,
  )

  await waitFor(() => {
    expect(getButton("Open list")).toBeDefined()
  })

  await userEvent.click(getButton("Open list"))

  await waitFor(() => {
    expect(getButton("First in list")).toHaveFocus()
  })

  const chartLink = document.querySelector(
    'svg[aria-label="List chart"] a',
  )

  if (!(chartLink instanceof SVGAElement)) {
    throw new Error("The chart link is missing.")
  }

  // The last control used in the list is an SVG link, which
  // floating-ui does not return focus to.
  chartLink.focus()

  await userEvent.click(getButton("Edit from toast"))

  await waitFor(() => {
    expect(getButton("Cancel")).toHaveFocus()
  })

  focusLog = []

  await userEvent.keyboard("{Escape}")

  await waitFor(() => {
    expect(chartLink).toHaveFocus()
  })

  await nextFrames()

  expect(chartLink).toHaveFocus()

  expect(focusLog).not.toContain("Edit from toast")
})

test("a nested dialog keeps focus while the dialog around it closes", async () => {
  mount(<NestedDialogClosesOuter />)

  await waitFor(() => {
    expect(getButton("Open outer")).toBeDefined()
  })

  await userEvent.click(getButton("Open outer"))

  await waitFor(() => {
    expect(getButton("Open nested")).toHaveFocus()
  })

  await userEvent.click(getButton("Open nested"))

  await waitFor(() => {
    expect(getButton("First in nested")).toHaveFocus()
  })

  focusLog = []

  // The panels are portalled to the body, so the exit is held from
  // the root; see `HELD_MOTION`.
  const rootStyle = document.documentElement.style

  rootStyle.setProperty("--duration-fast", HELD_MOTION)

  try {
    await userEvent.click(getButton("Close outer"))

    await waitFor(() => {
      expect(
        document.querySelector(
          '[aria-label="Outer"][data-overlay-exiting]',
        ),
      ).not.toBeNull()
    })

    // The outer is leaving, and the nested dialog inside it is still
    // open on top.
    await nextFrames()

    expect(getButton("Close outer")).toHaveFocus()

    expect(focusLog).toEqual(["Close outer"])
  } finally {
    rootStyle.removeProperty("--duration-fast")

    finishMotion(document.body)
  }
})

test("focus moved to an SVG element on the page stays there when a modal closes", async () => {
  mount(<ModalSavesToChart />)

  await waitFor(() => {
    expect(getButton("Edit")).toBeDefined()
  })

  await userEvent.click(getButton("Edit"))

  await waitFor(() => {
    expect(getButton("Save")).toHaveFocus()
  })

  await userEvent.click(getButton("Save"))

  const chart = document.querySelector(
    'svg[aria-label="Chart"] a',
  )

  await waitFor(() => {
    expect(chart).toHaveFocus()
  })

  await waitFor(() => {
    expect(getButton("Save")).toBeUndefined()
  })

  await nextFrames()

  expect(chart).toHaveFocus()
})

test("a nested dialog closed from its own popover sends focus back into the dialog around it", async () => {
  mount(<NestedDialogClosedFromPopover />)

  await waitFor(() => {
    expect(getButton("Open outer")).toBeDefined()
  })

  await userEvent.click(getButton("Open outer"))

  await waitFor(() => {
    expect(getButton("First in outer")).toHaveFocus()
  })

  await userEvent.click(getButton("Open nested"))

  await waitFor(() => {
    expect(getButton("More")).toHaveFocus()
  })

  await userEvent.click(getButton("More"))

  // The popover's own initial focus, which floating-ui moves on the
  // next frame. Clicked sooner, it can land after the click and pull
  // focus back into the leaving popover.
  await waitFor(() => {
    expect(getButton("Close dialog")).toHaveFocus()
  })

  await userEvent.click(getButton("Close dialog"))

  // While the nested dialog and its popover are still leaving, focus
  // is already back on the button that opened the nested dialog.
  await waitFor(() => {
    expect(getButton("Open nested")).toHaveFocus()
  })

  await nextFrames()

  expect(getButton("Open nested")).toHaveFocus()
})

test("a modal opened from a menu item returns focus to the menu's trigger, once the item has gone", async () => {
  mount(<MenuThenModal />)

  await waitFor(() => {
    expect(getButton("Actions")).toBeDefined()
  })

  await userEvent.click(getButton("Actions"))

  const item = await waitFor(() => {
    const found = document.querySelector<HTMLElement>(
      '[role="menuitem"]',
    )

    expect(found).not.toBeNull()

    return found as HTMLElement
  })

  await userEvent.click(item)

  await waitFor(() => {
    expect(getButton("Inside rename")).toHaveFocus()
  })

  // The menu has finished leaving, so the item that opened the modal
  // is gone from the page. Ended here rather than waited for: the
  // test is about focus after the exit, not about how long it takes.
  finishMotion(document.body)

  await waitFor(() => {
    expect(item.isConnected).toBe(false)
  })

  await userEvent.keyboard("{Escape}")

  await waitFor(() => {
    expect(getButton("Actions")).toHaveFocus()
  })
})

test("a modal that replaced another returns focus to the first one's opener", async () => {
  mount(<SwappedModals />)

  await waitFor(() => {
    expect(getButton("Open first")).toBeDefined()
  })

  await userEvent.click(getButton("Open first"))

  await waitFor(() => {
    expect(getButton("Next")).toHaveFocus()
  })

  const next = getButton("Next")

  focusLog = []

  await userEvent.click(next)

  await waitFor(() => {
    expect(getButton("Inside second")).toHaveFocus()
  })

  await nextFrames()

  // Never "Open first", on the page behind the modals.
  expect(focusLog).toEqual(["Inside second"])

  // The first modal has finished leaving, and "Next" with it.
  finishMotion(document.body)

  await waitFor(() => {
    expect(next.isConnected).toBe(false)
  })

  await userEvent.keyboard("{Escape}")

  await waitFor(() => {
    expect(getButton("Open first")).toHaveFocus()
  })
})

test("a modal that opened while nothing had focus leaves focus where it was when it closes", async () => {
  mount(<ModalWithoutOpener />)

  const search = await waitFor(() => {
    const found = document.querySelector<HTMLInputElement>(
      'input[aria-label="Search"]',
    )

    expect(found).not.toBeNull()

    return found as HTMLInputElement
  })

  // Focused once, then left, so it is in the focus history.
  search.focus()

  search.blur()

  expect(document.activeElement).toBe(document.body)

  // Opened the way a timer opens it, without moving focus first.
  getButton("Open from a timer").click()

  await waitFor(() => {
    expect(getButton("Inside timer")).toHaveFocus()
  })

  await userEvent.keyboard("{Escape}")

  finishMotion(document.body)

  await waitFor(() => {
    expect(getButton("Inside timer")).toBeUndefined()
  })

  expect(search).not.toHaveFocus()
})

test("when the opener is removed, focus does not go back to a text field the user left", async () => {
  mount(<DeleteRowWithConfirm />)

  const filter = await waitFor(() => {
    const found = document.querySelector<HTMLInputElement>(
      'input[aria-label="Filter"]',
    )

    expect(found).not.toBeNull()

    return found as HTMLInputElement
  })

  await userEvent.click(getButton("Sort"))

  await userEvent.click(filter)

  await userEvent.keyboard("ab")

  await userEvent.click(getButton("Delete row"))

  await waitFor(() => {
    expect(getButton("Confirm")).toHaveFocus()
  })

  await userEvent.click(getButton("Confirm"))

  // The row and its Delete button are gone. The newest button the
  // user pressed that is still there takes focus, not the field.
  await waitFor(() => {
    expect(getButton("Sort")).toHaveFocus()
  })

  expect(filter).not.toHaveFocus()
})
