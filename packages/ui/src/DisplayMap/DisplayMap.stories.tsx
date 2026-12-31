import { playgroundParameters } from "@charcuterie/storybook-config/story-parameters"
import type { Meta, StoryObj } from "@storybook/react"
import { useState } from "react"

import {
  ContainerBoard,
  StorySection,
} from "../board.storyHelpers.tsx"
import {
  DisplayMap,
  type DisplayMapItem,
} from "./DisplayMap.tsx"

const SIX_DISPLAYS: readonly DisplayMapItem[] = [
  {
    bounds: { height: 1600, width: 3840, x: 128, y: -1600 },
    detail: "3840 x 1600",
    id: "wide",
    name: "Wide 38",
    status: "HDR off",
  },
  {
    bounds: { height: 1728, width: 4096, x: 0, y: 0 },
    detail: "4096 x 1728",
    id: "main",
    isPrimary: true,
    name: "Main 45",
    status: "HDR on",
  },
  {
    bounds: { height: 600, width: 1024, x: 2560, y: 1728 },
    detail: "1024 x 600",
    id: "small-right",
    name: "Panel 10",
  },
  {
    bounds: { height: 1920, width: 1080, x: -1080, y: 40 },
    detail: "1080 x 1920",
    id: "tall-left",
    name: "Portrait 22",
  },
  {
    bounds: { height: 1920, width: 1080, x: 4096, y: 40 },
    detail: "1080 x 1920",
    id: "tall-right",
    name: "Portrait 22",
  },
  {
    bounds: { height: 600, width: 1024, x: 768, y: 1728 },
    detail: "1024 x 600",
    id: "small-left",
    name: "Panel 10",
  },
]

const TWO_DISPLAYS: readonly DisplayMapItem[] = [
  {
    bounds: { height: 1080, width: 1920, x: 0, y: 0 },
    id: "first",
    isPrimary: true,
    name: "Office 24",
  },
  {
    bounds: { height: 1080, width: 1920, x: 1920, y: 0 },
    id: "second",
    name: "Office 24",
  },
]

const LAPTOP: readonly DisplayMapItem[] = [
  {
    bounds: { height: 982, width: 1512, x: 0, y: 0 },
    id: "laptop",
    isPrimary: true,
    name: "Built-in display",
  },
  {
    bounds: {
      height: 1440,
      width: 2560,
      x: -524,
      y: -1440,
    },
    id: "monitor",
    name: "Desk 27",
    status: "HDR off",
  },
]

/** Narrow portraits, short strips, and words too long for their monitor. */
const HARD_TO_FIT: readonly {
  displays: readonly DisplayMapItem[]
  label: string
  widthClass: string
}[] = [
  {
    displays: [
      {
        bounds: { height: 3840, width: 5120, x: 0, y: 0 },
        id: "main",
        isPrimary: true,
        name: "Main 57",
      },
      {
        bounds: {
          height: 1920,
          width: 1080,
          x: -1080,
          y: 0,
        },
        id: "upper",
        name: "Portrait 22",
      },
      {
        bounds: {
          height: 1920,
          width: 1080,
          x: -1080,
          y: 1920,
        },
        id: "lower",
        name: "Portrait 22",
      },
    ],
    label: "Stacked portraits",
    widthClass: "max-w-60",
  },
  {
    displays: [
      {
        bounds: { height: 2160, width: 3840, x: 0, y: 0 },
        id: "main",
        isPrimary: true,
        name: "Main 32",
      },
      {
        bounds: { height: 200, width: 1920, x: 0, y: 2160 },
        id: "strip-left",
        name: "Strip",
      },
      {
        bounds: {
          height: 200,
          width: 1920,
          x: 1920,
          y: 2160,
        },
        id: "strip-right",
        name: "Strip",
      },
    ],
    label: "Short strips",
    widthClass: "max-w-56",
  },
  {
    displays: [
      {
        bounds: { height: 1080, width: 1920, x: 0, y: 0 },
        id: "first",
        isPrimary: true,
        name: "Office 24",
        status: "Disconnected (no signal)",
      },
      {
        bounds: {
          height: 1080,
          width: 1920,
          x: 1920,
          y: 0,
        },
        id: "second",
        name: "Office 24",
        status: "1920x1080@144Hz-HDR",
      },
    ],
    label: "Long states",
    widthClass: "max-w-64",
  },
  {
    displays: Array.from({ length: 6 }, (_, index) => ({
      bounds: {
        height: 1920,
        width: 1080,
        x: index * 1080,
        y: 0,
      },
      id: `portrait-${index}`,
      isPrimary: index === 0,
      name: "Portrait 24",
    })),
    label: "Portraits in a row",
    widthClass: "max-w-80",
  },
  {
    displays: [
      {
        bounds: { height: 1728, width: 4096, x: 0, y: 0 },
        id: "main",
        isPrimary: true,
        name: "Main 57",
        status: "HDR on",
      },
      ...Array.from({ length: 4 }, (_, index) => ({
        bounds: {
          height: 768,
          width: 1024,
          x: index * 1024,
          y: 1728,
        },
        id: `panel-${index}`,
        name: "Panel 10",
        status: "HDR off",
      })),
    ],
    label: "Four small panels",
    widthClass: "max-w-56",
  },
]

const meta = {
  title: "Components/Controls/DisplayMap",
  component: DisplayMap,
  parameters: { layout: "padded" },
  args: {
    displays: SIX_DISPLAYS,
    label: "Open on",
    onChoose: () => {},
    selectedId: "main",
  },
} satisfies Meta<typeof DisplayMap>

export default meta

type Story = StoryObj<typeof meta>

/** Six monitors, with one chosen. */
export const Playground: Story = {
  parameters: playgroundParameters,
  render: (args) => (
    <div className="max-w-xl">
      <DisplayMap {...args} />
    </div>
  ),
}

/** Choices, and a picture nobody can press. */
export const AllVariants: Story = {
  render: () => (
    <div className="flex max-w-xl flex-col gap-6">
      <StorySection title="Choices">
        <DisplayMap
          displays={SIX_DISPLAYS}
          label="Open on"
          onChoose={() => {}}
          selectedId="tall-left"
        />
      </StorySection>
      <StorySection title="Picture">
        <DisplayMap
          displays={SIX_DISPLAYS}
          label="Monitors"
        />
      </StorySection>
    </div>
  ),
}

/** Smaller arrangements, nothing chosen, and disabled. */
export const AllStates: Story = {
  render: () => (
    <div className="flex max-w-md flex-col gap-6">
      <StorySection title="Two the same, nothing chosen">
        <DisplayMap
          displays={TWO_DISPLAYS}
          label="Two monitors"
          onChoose={() => {}}
        />
      </StorySection>
      <StorySection title="A monitor above a laptop">
        <DisplayMap
          displays={LAPTOP}
          label="Laptop and monitor"
          onChoose={() => {}}
          selectedId="monitor"
        />
      </StorySection>
      <StorySection title="Disabled">
        <DisplayMap
          displays={TWO_DISPLAYS}
          isDisabled
          label="Disabled monitors"
          onChoose={() => {}}
          selectedId="first"
        />
      </StorySection>
      {HARD_TO_FIT.map(
        ({ displays, label, widthClass }) => (
          <StorySection key={label} title={label}>
            <div className={widthClass}>
              <DisplayMap
                displays={displays}
                label={label}
                onChoose={() => {}}
              />
            </div>
          </StorySection>
        ),
      )}
    </div>
  ),
}

/** The map keeps the arrangement's shape at every width. */
export const Responsive: Story = {
  render: () => (
    <ContainerBoard>
      {(width) => (
        <DisplayMap
          displays={SIX_DISPLAYS}
          label={`Monitors at ${width}`}
          onChoose={() => {}}
          selectedId="main"
        />
      )}
    </ContainerBoard>
  ),
}

const InteractiveMap = () => {
  const [selectedId, setSelectedId] = useState("main")
  const [pointedId, setPointedId] = useState<string | null>(
    null,
  )

  return (
    <div className="flex max-w-xl flex-col gap-2">
      <DisplayMap
        displays={SIX_DISPLAYS}
        label="Open on"
        onChoose={setSelectedId}
        onPoint={setPointedId}
        selectedId={selectedId}
      />
      <p className="text-content-secondary text-sm">
        Chosen: {selectedId}. Pointed at:{" "}
        {pointedId ?? "none"}.
      </p>
    </div>
  )
}

/** Arrow keys, Home, End, clicks, and the monitor under the pointer. */
export const Interactive: Story = {
  render: () => <InteractiveMap />,
}
