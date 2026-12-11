import { playgroundParameters } from "@charcuterie/storybook-config/story-parameters"
import type { Meta, StoryObj } from "@storybook/react"
import type { ReactNode } from "react"
import { useState } from "react"
import { userEvent, within } from "storybook/test"

import {
  controlSizeArgType,
  placementArgType,
} from "../argTypes.storyHelpers.ts"
import { Button } from "../Button/Button.tsx"
import {
  ContainerBoard,
  StoryRow,
  StorySection,
} from "../board.storyHelpers.tsx"
import type { ColorPreset } from "../ColorPicker/ColorPicker.tsx"
import { parseHexColor } from "../ColorPicker/parseHexColor.ts"
import { ColorPalette } from "./ColorPalette.tsx"

const PALETTE_PRESETS: readonly ColorPreset[] = [
  { name: "Ink Black", value: "#111827" },
  { name: "Charcoal", value: "#4B5563" },
  { name: "Slate Gray", value: "#9CA3AF" },
  { name: "White", value: "#FFFFFF" },
  { name: "Crimson", value: "#DC2626" },
  { name: "Tangerine", value: "#EA580C" },
  { name: "Sun Yellow", value: "#EAB308" },
  { name: "Kelly Green", value: "#16A34A" },
  { name: "Teal", value: "#0F766E" },
  { name: "Cobalt Blue", value: "#2563EB" },
  { name: "Violet", value: "#7C3AED" },
  { name: "Coral Pink", value: "#FB7185" },
]

const getStoryColorError = (hex: string): null | string => {
  const digits = (parseHexColor(hex) ?? "").slice(1)
  const channels = [0, 2, 4].map(
    (start) =>
      Number.parseInt(digits.slice(start, start + 2), 16) /
      255,
  )
  const highest = Math.max(...channels)
  const lowest = Math.min(...channels)

  if (highest - lowest < 0.2) {
    return "Pick a color with more hue."
  }

  return null
}

const meta = {
  title: "Components/Controls/ColorPalette",
  component: ColorPalette,
  parameters: { layout: "padded" },
  argTypes: {
    customPanelPlacement: placementArgType,
    size: controlSizeArgType,
  },
  args: {
    isCustomAllowed: true,
    label: "Ink color",
    onChange: () => {},
    presets: PALETTE_PRESETS,
    value: "#2563EB",
  },
} satisfies Meta<typeof ColorPalette>

export default meta

type Story = StoryObj<typeof meta>

const ColorPaletteHarness = ({
  columns,
  hasActions = false,
  hasColorRule = false,
  initialCustomColors = [],
  initialValue = "#2563EB",
  isCustomAllowed = true,
  label,
}: {
  columns?: number
  hasActions?: boolean
  hasColorRule?: boolean
  initialCustomColors?: readonly string[]
  initialValue?: string
  isCustomAllowed?: boolean
  label: string
}): ReactNode => {
  const [value, setValue] = useState(initialValue)
  const [customColors, setCustomColors] = useState<
    readonly string[]
  >(initialCustomColors)
  const [isEyedropperActive, setIsEyedropperActive] =
    useState(false)

  const handleSelect = (hex: string) => {
    setValue(hex)

    const isPreset = PALETTE_PRESETS.some(
      (preset) =>
        preset.value.toUpperCase() === hex.toUpperCase(),
    )

    if (
      !isPreset &&
      !customColors.some(
        (existing) =>
          existing.toUpperCase() === hex.toUpperCase(),
      )
    ) {
      setCustomColors((current) =>
        [hex, ...current].slice(0, 6),
      )
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <ColorPalette
        actions={
          hasActions ? (
            <Button
              appearance={
                isEyedropperActive ? "soft" : "outline"
              }
              intent={
                isEyedropperActive ? "accent" : "neutral"
              }
              onClick={() => {
                setIsEyedropperActive(
                  (isActive) => !isActive,
                )
              }}
              size="sm"
              type="button"
            >
              Pick
            </Button>
          ) : undefined
        }
        columns={columns}
        customColors={customColors}
        getColorError={
          hasColorRule ? getStoryColorError : undefined
        }
        isCustomAllowed={isCustomAllowed}
        label={label}
        onChange={handleSelect}
        presets={PALETTE_PRESETS}
        value={value}
      />
      <p className="text-content-muted text-xs">
        Value: {value}
      </p>
    </div>
  )
}

/** Always-visible swatch grid with custom color popover and companion action. */
export const Playground: Story = {
  parameters: playgroundParameters,
  render: () => (
    <ColorPaletteHarness
      columns={6}
      hasActions
      initialCustomColors={["#0EA5E9"]}
      label="Ink color"
    />
  ),
}

/** Swatch sizes and fixed-column vs wrapping layouts. */
export const AllVariants: Story = {
  render: () => (
    <div className="flex flex-col gap-6">
      <StorySection title="Swatch sizes">
        <StoryRow>
          {(["sm", "md", "lg"] as const).map(
            (swatchSize) => (
              <ColorPalette
                key={swatchSize}
                label={`Palette ${swatchSize}`}
                onChange={() => {}}
                presets={PALETTE_PRESETS.slice(0, 6)}
                swatchSize={swatchSize}
                value="#DC2626"
              />
            ),
          )}
        </StoryRow>
      </StorySection>

      <StorySection title="Fixed six-column grid">
        <StoryRow>
          <ColorPalette
            columns={6}
            isCustomAllowed
            label="Fixed grid palette"
            onChange={() => {}}
            presets={PALETTE_PRESETS}
            value="#16A34A"
          />
        </StoryRow>
      </StorySection>
    </div>
  ),
}

/** Selected preset, custom swatch selected, presets only, and disabled. */
export const AllStates: Story = {
  render: () => (
    <div className="flex flex-col gap-6">
      <StorySection title="Preset selected">
        <StoryRow>
          <ColorPalette
            isCustomAllowed
            label="Preset palette"
            onChange={() => {}}
            presets={PALETTE_PRESETS}
            value="#7C3AED"
          />
        </StoryRow>
      </StorySection>

      <StorySection title="Custom swatch selected">
        <StoryRow>
          <ColorPalette
            customColors={["#C2185B"]}
            isCustomAllowed
            label="Custom swatch palette"
            onChange={() => {}}
            presets={PALETTE_PRESETS}
            value="#C2185B"
          />
        </StoryRow>
      </StorySection>

      <StorySection title="Presets only">
        <StoryRow>
          <ColorPalette
            label="Presets-only palette"
            onChange={() => {}}
            presets={PALETTE_PRESETS.slice(0, 6)}
            value="#EA580C"
          />
        </StoryRow>
      </StorySection>

      <StorySection title="Disabled">
        <StoryRow>
          <ColorPalette
            isCustomAllowed
            isDisabled
            label="Disabled palette"
            onChange={() => {}}
            presets={PALETTE_PRESETS.slice(0, 6)}
            value="#2563EB"
          />
        </StoryRow>
      </StorySection>
    </div>
  ),
}

/** The custom color popover opened beside the palette. */
export const CustomPopover: Story = {
  render: () => (
    <div className="pt-48">
      <ColorPaletteHarness
        hasColorRule
        initialValue="#808080"
        label="Rule palette"
      />
    </div>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)

    await userEvent.click(
      canvas.getByRole("button", { name: "Custom" }),
    )
  },
}

/** Click swatches, move with arrow keys, or apply a custom hex color. */
export const Interactive: Story = {
  render: () => (
    <ColorPaletteHarness
      columns={6}
      hasActions
      hasColorRule
      initialValue="#2563EB"
      label="Interactive palette"
    />
  ),
}

/** Wrapping swatches fit inside narrow containers without overflowing. */
export const Responsive: Story = {
  render: () => (
    <ContainerBoard>
      {(width) => (
        <ColorPalette
          isCustomAllowed
          label={`Palette at ${width}`}
          onChange={() => {}}
          presets={PALETTE_PRESETS}
          value="#0F766E"
        />
      )}
    </ContainerBoard>
  ),
}
