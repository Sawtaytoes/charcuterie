import {
  type DisplayBounds,
  nameDisplayPositions,
} from "@charcuterie/logic"
import type { ReactNode } from "react"
import { useEffect, useRef } from "react"

import { toClassName } from "../toClassName.ts"
import { DisplayMapFace } from "./DisplayMapFace.tsx"
import type { DisplayMapTile } from "./DisplayMapPicker.tsx"
import { DisplayMapPicker } from "./DisplayMapPicker.tsx"
import {
  getArrangementBounds,
  getDisplayStyle,
} from "./displayMapGeometry.ts"

export type DisplayMapItem = {
  /** Where the monitor sits, in the operating system's own coordinates. */
  bounds: DisplayBounds
  /** Such as "3840 x 1600". Read aloud and shown on hover, never drawn. */
  detail?: string
  /** Different for every monitor; a repeated one is left out. */
  id: string
  isPrimary?: boolean
  /** The monitor's model, such as "U2723QE". */
  name: string
  /** A short state, such as "HDR on". Drawn when the monitor has room. */
  status?: string
}

export type DisplayMapProps = {
  className?: string
  displays: readonly DisplayMapItem[]
  isDisabled?: boolean
  /** The map's accessible name. Required. */
  label: string
  /**
   * Makes the monitors choices. Leave it out for a picture of the
   * arrangement that nobody can press.
   */
  onChoose?: (displayId: string) => void
  /**
   * The monitor under the pointer, and `null` when it leaves. An app
   * can frame the real monitor with it.
   */
  onPoint?: (displayId: string | null) => void
  /** The chosen monitor. The caller owns it. */
  selectedId?: string | null
}

const TILE_CLASS =
  "absolute flex flex-col items-center justify-center gap-0.5 overflow-hidden rounded-md border bg-surface-raised bg-clip-padding p-0.5 text-center text-xs"

/**
 * The computer's monitors, drawn where they stand, each named by its
 * place: "Left", "Center", "Bottom right".
 *
 * It answers "which one is that?", which a list of model names cannot
 * when two monitors are the same model. The names come from
 * `nameDisplayPositions` in `@charcuterie/logic/core`, so an app's
 * menus can say the same words as its map.
 *
 * With `onChoose` it is a radio group: `Tab` enters it once, and the
 * arrow keys move and choose in reading order. Without it, it is a
 * list.
 *
 * It fills its container's width and takes its height from the
 * arrangement. Six monitors want about 30rem before the smallest
 * holds its name. With no monitors it draws nothing.
 */
export const DisplayMap = ({
  className,
  displays,
  isDisabled = false,
  label,
  onChoose,
  onPoint,
  selectedId = null,
}: DisplayMapProps): ReactNode => {
  const pointedId = useRef<string | null>(null)
  // The first of any two with the same `id`.
  const uniqueDisplays = displays.filter(
    ({ id }, index) =>
      displays.findIndex((display) => display.id === id) ===
      index,
  )
  const displayById = new Map(
    uniqueDisplays.map((display) => [display.id, display]),
  )
  const arrangement = getArrangementBounds(
    uniqueDisplays.map(({ bounds }) => bounds),
  )
  const tiles = nameDisplayPositions(
    uniqueDisplays,
  ).flatMap(({ id, position }): DisplayMapTile[] => {
    const display = displayById.get(id)

    return display === undefined
      ? []
      : [
          {
            className: TILE_CLASS,
            face: (
              <DisplayMapFace
                detail={display.detail}
                name={display.name}
                position={position}
                status={display.status}
              />
            ),
            id,
            style: getDisplayStyle({
              arrangement,
              bounds: display.bounds,
            }),
            title: [
              `${position}: ${display.name}`,
              display.detail,
              display.status,
            ]
              .filter(Boolean)
              .join(", "),
          },
        ]
  })
  const mapClassName = "relative w-full"
  const mapStyle = {
    aspectRatio: `${arrangement.width} / ${arrangement.height}`,
  }

  const onPointRef = useRef(onPoint)
  onPointRef.current = onPoint

  const pointAt = (displayId: string | null) => {
    if (pointedId.current !== displayId) {
      pointedId.current = displayId
      onPointRef.current?.(displayId)
    }
  }

  // Nothing leaves a monitor that is unplugged under the pointer, or a
  // map that is closed under it, so neither sends a pointer event.
  useEffect(() => {
    if (
      pointedId.current !== null &&
      !displays.some(({ id }) => id === pointedId.current)
    ) {
      pointedId.current = null
      onPointRef.current?.(null)
    }
  }, [displays])

  useEffect(
    () => () => {
      if (pointedId.current !== null) {
        pointedId.current = null
        onPointRef.current?.(null)
      }
    },
    [],
  )

  if (tiles.length === 0) {
    return null
  }

  return (
    <div
      className={toClassName("w-full", className)}
      onPointerLeave={() => {
        pointAt(null)
      }}
      onPointerOver={(pointerEvent) => {
        const { target } = pointerEvent
        pointAt(
          target instanceof Element
            ? (target
                .closest("[data-display-map-id]")
                ?.getAttribute("data-display-map-id") ??
                null)
            : null,
        )
      }}
    >
      {onChoose ? (
        <DisplayMapPicker
          className={mapClassName}
          isDisabled={isDisabled}
          label={label}
          onChoose={onChoose}
          selectedId={selectedId}
          style={mapStyle}
          tiles={tiles}
        />
      ) : (
        <ul
          aria-label={label}
          className={toClassName(
            mapClassName,
            "m-0 list-none p-0",
          )}
          style={mapStyle}
        >
          {tiles.map((tile) => (
            <li
              className={toClassName(
                tile.className,
                "border-border-default",
              )}
              data-display-map-id={tile.id}
              key={tile.id}
              style={tile.style}
              title={tile.title}
            >
              {tile.face}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
