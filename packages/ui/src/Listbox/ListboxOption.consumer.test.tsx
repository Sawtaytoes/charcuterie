/**
 * The selected option's check mark, as an app sees it: its component
 * from this package's packed `dist`, styled only by the CSS a
 * consumer's Tailwind builds by scanning `dist`, in a frame of its own,
 * apart from the stylesheet the stories build from `src`. A class whose
 * text the build changes, such as a `✓` the compiler escapes, generates
 * nothing there, and a mark drawn by it measures nothing.
 */

import { act, createElement } from "react"
import { createRoot } from "react-dom/client"
import { expect, test } from "vitest"

;(
  globalThis as unknown as Record<string, boolean>
).IS_REACT_ACT_ENVIRONMENT = true

/** Loaded by URL, so the compiler resolves no build output. */
const importBuilt = (path: string) =>
  import(
    /* @vite-ignore */ new URL(path, import.meta.url).href
  )

const noop = () => undefined

test("from the packed build, under the CSS a consumer's Tailwind builds from it, the selected option's check mark is visible", async () => {
  const { default: consumerCss } = await importBuilt(
    "../../fixtures/consumerStyles.css?inline",
  )

  const { ListboxOption } = await importBuilt(
    "../../dist/Listbox/ListboxOption.js",
  )

  const frame = document.createElement("iframe")

  document.body.append(frame)

  const frameDocument = frame.contentDocument

  if (!frameDocument) {
    throw new Error("The frame has no document.")
  }

  const style = frameDocument.createElement("style")

  style.textContent = consumerCss as string

  frameDocument.head.append(style)

  const container = frameDocument.createElement("div")

  frameDocument.body.append(container)

  const root = createRoot(container)

  await act(async () => {
    root.render(
      createElement(ListboxOption, {
        isSelected: true,
        item: { label: "Alpha", value: "alpha" },
        itemSize: "md",
        onSelect: noop,
        registerFocus: () => noop,
        registerSelection: () => noop,
        tabIndex: 0,
        trackElement: noop,
      }),
    )
  })

  const option = frameDocument.querySelector(
    '[role="option"]',
  ) as HTMLElement

  const check = option.querySelector(
    '[aria-hidden="true"]',
  ) as HTMLElement

  const view = frameDocument.defaultView as Window

  // A positive control: the consumer's CSS styles the packed option.
  expect(view.getComputedStyle(option).display).toBe("flex")

  const box = check.getBoundingClientRect()

  expect(box.width).toBeGreaterThan(0)

  expect(box.height).toBeGreaterThan(0)

  expect(check.textContent).toBe("✓")

  await act(async () => {
    root.unmount()
  })

  frame.remove()
})
