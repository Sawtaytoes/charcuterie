import { useBuiltAgentEntry } from "@charcuterie/logic/agent/react"
import type { CSSProperties, ReactNode } from "react"
import { useRef, useState } from "react"

import {
  readRenderedName,
  toRenderedChoice,
  toRenderedValue,
} from "../agentNames.ts"
import { DisplayMapOption } from "./DisplayMapOption.tsx"

/** A monitor ready to draw: placed, named, and with its face. */
export type DisplayMapTile = {
  className: string
  face: ReactNode
  id: string
  style: CSSProperties
  title: string
}

export type DisplayMapPickerProps = {
  className: string
  isDisabled: boolean
  label: string
  onChoose: (displayId: string) => void
  selectedId: string | null
  style: CSSProperties
  /** In reading order, which is the order the arrow keys follow. */
  tiles: readonly DisplayMapTile[]
}

/** The map as a radio group: `DisplayMap` with an `onChoose`. */
export const DisplayMapPicker = ({
  className,
  isDisabled,
  label,
  onChoose,
  selectedId,
  style,
  tiles,
}: DisplayMapPickerProps): ReactNode => {
  const groupRef = useRef<HTMLDivElement>(null)
  const optionElements = useRef(
    new Map<string, HTMLButtonElement>(),
  )
  const checkedId = tiles.some(
    ({ id }) => id === selectedId,
  )
    ? selectedId
    : null
  // `Tab` enters the checked monitor, or the first one. The focused one
  // is the only stop until focus leaves, so `Tab` leaves the map even
  // from a choice the caller refused.
  const [focusedId, setFocusedId] = useState<string | null>(
    null,
  )

  // Neither one is sure to send a blur event.
  if (
    focusedId !== null &&
    (isDisabled ||
      !tiles.some(({ id }) => id === focusedId))
  ) {
    setFocusedId(null)
  }

  const tabbableId = focusedId ?? checkedId ?? tiles[0]?.id

  useBuiltAgentEntry(() => ({
    component: "DisplayMap",
    getChoices: () =>
      tiles.map(({ id }) =>
        toRenderedChoice({
          isDisabled,
          name: readRenderedName(
            optionElements.current,
            id,
          ),
          value: id,
        }),
      ),
    getElement: () => groupRef.current,
    getIsDisabled: () => isDisabled,
    kind: "singlePicker",
    label,
    ownership: "component",
    read: () =>
      toRenderedValue(optionElements.current, checkedId),
  }))

  const moveTo = (index: number) => {
    const tile = tiles.at(index % tiles.length)

    if (tile !== undefined) {
      onChoose(tile.id)
      optionElements.current.get(tile.id)?.focus()
    }
  }

  return (
    <div
      aria-disabled={isDisabled || undefined}
      aria-label={label}
      className={className}
      onBlur={() => {
        setFocusedId(null)
      }}
      onFocus={(focusEvent) => {
        setFocusedId(
          tiles.find(
            ({ id }) =>
              optionElements.current.get(id) ===
              (focusEvent.target as EventTarget),
          )?.id ?? null,
        )
      }}
      onKeyDown={(keyEvent) => {
        if (isDisabled) {
          return
        }

        const index = Math.max(
          0,
          tiles.findIndex(
            ({ id }) =>
              optionElements.current.get(id) ===
              keyEvent.target,
          ),
        )
        const commands: Record<string, () => void> = {
          ArrowDown: () => moveTo(index + 1),
          ArrowLeft: () => moveTo(index - 1),
          ArrowRight: () => moveTo(index + 1),
          ArrowUp: () => moveTo(index - 1),
          End: () => moveTo(-1),
          Home: () => moveTo(0),
        }
        const command = commands[keyEvent.key]

        if (command) {
          keyEvent.preventDefault()
          command()
        }
      }}
      ref={groupRef}
      role="radiogroup"
      style={style}
    >
      {tiles.map((tile) => (
        <DisplayMapOption
          className={tile.className}
          displayId={tile.id}
          isChecked={checkedId === tile.id}
          isDisabled={isDisabled}
          key={tile.id}
          onChoose={onChoose}
          style={tile.style}
          tabIndex={tabbableId === tile.id ? 0 : -1}
          title={tile.title}
          trackElement={(displayId, element) => {
            if (element) {
              optionElements.current.set(displayId, element)
            } else {
              optionElements.current.delete(displayId)
            }
          }}
        >
          {tile.face}
        </DisplayMapOption>
      ))}
    </div>
  )
}
