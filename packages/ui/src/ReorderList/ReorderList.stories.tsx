import { useMediaQuery } from "@charcuterie/logic"
import { matchMediaMatcher } from "@charcuterie/logic/browser"
import { playgroundParameters } from "@charcuterie/storybook-config/story-parameters"
import type { Meta, StoryObj } from "@storybook/react"
import { useState } from "react"

import { toClassName } from "../toClassName.ts"
import type { ReorderListItem } from "./ReorderList.tsx"
import { ReorderList } from "./ReorderList.tsx"

/**
 * **Invented, all of it** — the same rule `Board.stories.tsx` and
 * `DropRail.stories.tsx` state, for the same reason. The lists this
 * component was built for are a real household's, a published repo
 * must never carry that, and a committed screenshot is worse than a
 * committed string because no text scrub can reach inside a PNG.
 */
const CHECKLIST: ReorderListItem[] = [
  { key: "measure", label: "Measure the alcove" },
  { key: "cut", label: "Cut the shelf to width" },
  { key: "sand", label: "Sand the cut edge" },
  { key: "mount", label: "Mount the brackets" },
  { key: "level", label: "Check it is level" },
]

/**
 * The two buttons and the handle, drawn the way a host draws them.
 *
 * The **position is the handle**, which is not a stylistic choice: a
 * list that is ordered wants its position printed anyway, so the
 * number costs the row nothing — and this library ships no icons, so
 * a `⠿` would render as an empty box in any font that lacks it.
 */
const StoryList = ({
  initialItems = CHECKLIST,
  isSingle = false,
}: {
  initialItems?: ReorderListItem[]
  isSingle?: boolean
}) => {
  const [items, setItems] = useState(
    isSingle ? initialItems.slice(0, 1) : initialItems,
  )

  return (
    <ReorderList
      className="flex max-w-md flex-col gap-1"
      items={items}
      itemClassName="list-none"
      label="Shelf build"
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
      renderItem={({
        gripProps,
        isDragged,
        isFirst,
        isLast,
        item,
        moveBy,
        position,
      }) => (
        <div
          className={toClassName(
            "flex items-center gap-2 rounded-md border border-border-subtle bg-surface-raised p-2",
            isDragged && "opacity-50",
          )}
        >
          <button
            aria-label={`Move ${item.label} earlier`}
            className="rounded-sm px-1 text-content-secondary hover:bg-surface-sunken disabled:opacity-40"
            disabled={isFirst}
            onClick={() => {
              moveBy(-1)
            }}
            type="button"
          >
            ↑
          </button>

          <span
            className="cursor-grab select-none rounded-sm px-1 text-content-muted text-xs tabular-nums"
            {...gripProps}
          >
            {position}
          </span>

          <button
            aria-label={`Move ${item.label} later`}
            className="rounded-sm px-1 text-content-secondary hover:bg-surface-sunken disabled:opacity-40"
            disabled={isLast}
            onClick={() => {
              moveBy(1)
            }}
            type="button"
          >
            ↓
          </button>

          <span className="text-content-primary text-sm">
            {item.label}
          </span>
        </div>
      )}
    />
  )
}

/** Invented, like the checklist. Seven, so the last row stops short. */
const PLOTS: ReorderListItem[] = [
  { key: "beans", label: "Runner beans" },
  { key: "chard", label: "Rainbow chard" },
  { key: "garlic", label: "Garlic" },
  { key: "leeks", label: "Leeks" },
  { key: "peas", label: "Sugar snap peas" },
  { key: "squash", label: "Winter squash" },
  { key: "kale", label: "Kale" },
]

/**
 * Cards in a wrapping grid, drawn the way a host draws them.
 *
 * On a fine pointer **the whole card is the handle**, and its two
 * buttons still work: a press on a control inside the card never
 * starts a drag. On a coarse pointer the handle is the printed
 * position, because a card spread with `touch-action: none` would
 * take the page's scroll away from the thumb.
 */
const StoryGrid = () => {
  const [items, setItems] = useState(PLOTS)

  const { isMatching: isFinePointer } = useMediaQuery({
    matcher: matchMediaMatcher("(pointer: fine)"),
  })

  return (
    <ReorderList
      className="grid max-w-3xl grid-cols-[repeat(auto-fill,minmax(10rem,1fr))] gap-3"
      items={items}
      itemClassName="list-none"
      label="Garden plots"
      layout="grid"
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
      renderItem={({
        gripProps,
        isDragged,
        isFirst,
        isLast,
        item,
        moveBy,
        position,
      }) => (
        <div
          className={toClassName(
            "flex h-full flex-col gap-2 rounded-md border border-border-subtle bg-surface-raised p-3",
            isFinePointer && "cursor-grab select-none",
            isDragged && "opacity-50",
          )}
          {...(isFinePointer ? gripProps : {})}
        >
          <span
            className="self-start rounded-sm px-1 text-content-muted text-xs tabular-nums"
            {...(isFinePointer ? {} : gripProps)}
          >
            {position}
          </span>

          <span className="text-content-primary text-sm">
            {item.label}
          </span>

          <div className="mt-auto flex gap-1">
            <button
              aria-label={`Move ${item.label} earlier`}
              className="rounded-sm px-1 text-content-secondary text-xs hover:bg-surface-sunken disabled:opacity-40"
              disabled={isFirst}
              onClick={() => {
                moveBy(-1)
              }}
              type="button"
            >
              Earlier
            </button>

            <button
              aria-label={`Move ${item.label} later`}
              className="rounded-sm px-1 text-content-secondary text-xs hover:bg-surface-sunken disabled:opacity-40"
              disabled={isLast}
              onClick={() => {
                moveBy(1)
              }}
              type="button"
            >
              Later
            </button>
          </div>
        </div>
      )}
    />
  )
}

const meta = {
  title: "Components/Layout/ReorderList",
  component: ReorderList,
  parameters: { layout: "padded" },
  args: {
    items: CHECKLIST,
    label: "Shelf build",
    onReorder: () => {},
    renderItem: ({ item }) => item.label,
  },
} satisfies Meta<typeof ReorderList<ReorderListItem>>

export default meta

type Story = StoryObj<typeof meta>

/**
 * A checklist in the order it will be worked through. Press ↑ or ↓,
 * or press and hold the position and drag it somewhere else.
 */
export const Playground: Story = {
  parameters: playgroundParameters,
  render: () => <StoryList />,
}

/**
 * **One row gets no controls at all.** A single item cannot be put
 * anywhere else, so the handle is inert and the buttons are both
 * disabled — the component says so through `gripProps` being empty,
 * rather than leaving each host to remember it. Every hand-rolled
 * copy of this shape forgot.
 */
export const SingleItem: Story = {
  render: () => <StoryList isSingle />,
}

/**
 * **Cards in a wrapping grid.** `layout="grid"` tells the drag to read
 * the rows: a card drops in reading order, before or after another by
 * its horizontal middle, and the indicator is an upright bar in the
 * gap beside the slot, as tall as the row. The grid itself is the
 * host's own classes on `className`.
 */
export const Grid: Story = {
  render: () => <StoryGrid />,
}
