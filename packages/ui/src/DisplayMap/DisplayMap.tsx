import {
  type DisplayBounds,
  nameDisplayPositions,
} from "@charcuterie/logic"
import type { ReactNode } from "react"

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
  id: string
  isPrimary?: boolean
  /** The monitor's model, such as "U2723QE". */
  name: string
  /** A short state, such as "HDR on". Drawn when the monitor has room. */
  status?: ReactNode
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
  "@container [container-type:size] absolute flex flex-col items-center justify-center gap-0.5 overflow-hidden rounded-md border bg-surface-raised bg-clip-padding p-0.5 text-center"

const POINTED_DISPLAY_ATTRIBUTE = "data-display-map-id"

/**
 * The computer's monitors, drawn where they stand, each named by its
 * place: "Left", "Center", "Bottom right".
 *
 * It answers "which one is that?", which a list of model names cannot
 * when two monitors are the same model. The names come from
 * `nameDisplayPositions` in `@charcuterie/logic`, so an app's menus
 * can say the same words as its map.
 *
 * With `onChoose` it is a radio group: `Tab` enters it once, and the
 * arrow keys move and choose in reading order. Without it, it is a
 * list.
 *
 * It fills its container's width and takes its height from the
 * arrangement. Six monitors want about 30rem before the smallest
 * holds its name.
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
  const arrangement = getArrangementBounds(
    displays.map(({ bounds }) => bounds),
  )
  const displayById = new Map(
    displays.map((display) => [display.id, display]),
  )
  const tiles = nameDisplayPositions(displays).flatMap(
    ({ id, position }): DisplayMapTile[] => {
      const display = displayById.get(id)

      return display === undefined
        ? []
        : [
            {
              className: TILE_CLASS,
              face: (
                <span
                  className="contents"
                  {...{ [POINTED_DISPLAY_ATTRIBUTE]: id }}
                >
                  <DisplayMapFace
                    detail={display.detail}
                    name={display.name}
                    position={position}
                    status={display.status}
                  />
                </span>
              ),
              id,
              style: getDisplayStyle({
                arrangement,
                bounds: display.bounds,
              }),
              title: [
                `${position}: ${display.name}`,
                display.detail,
              ]
                .filter((part) => part !== undefined)
                .join(", "),
            },
          ]
    },
  )
  const mapClassName = "relative w-full"
  const mapStyle = {
    aspectRatio: `${arrangement.width} / ${arrangement.height}`,
  }

  return (
    <div
      className={toClassName("w-full", className)}
      onPointerLeave={() => {
        onPoint?.(null)
      }}
      onPointerOver={(pointerEvent) => {
        const { target } = pointerEvent
        const tile =
          target instanceof Element
            ? target.closest("li, [role=radio]")
            : null
        onPoint?.(
          tile
            ?.querySelector(
              `[${POINTED_DISPLAY_ATTRIBUTE}]`,
            )
            ?.getAttribute(POINTED_DISPLAY_ATTRIBUTE) ??
            null,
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
