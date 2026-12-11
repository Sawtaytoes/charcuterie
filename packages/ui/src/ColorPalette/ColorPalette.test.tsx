import { composeStories } from "@storybook/react"
import { expect, userEvent, waitFor } from "storybook/test"
import { test } from "vitest"

import { expectNoAxeViolations } from "../expectNoAxeViolations.testHelpers.ts"
import { mountStory } from "../mountStory.testHelpers.ts"
import { expectAgentDrivable } from "../testing/index.ts"
import * as stories from "./ColorPalette.stories.tsx"

const {
  AllStates,
  AllVariants,
  CustomPopover,
  Interactive,
  Playground,
  Responsive,
} = composeStories(stories)

test("renders a named radiogroup of swatches with the active one checked", async () => {
  const { canvas, canvasElement } =
    await mountStory(Playground)

  expectAgentDrivable(canvas, {
    name: "Ink color",
    role: "radiogroup",
  })

  const activeSwatch = expectAgentDrivable(canvas, {
    name: "Cobalt Blue",
    role: "radio",
  })

  await expect(activeSwatch).toHaveAttribute(
    "aria-checked",
    "true",
  )

  expectAgentDrivable(canvas, {
    name: "Custom #0EA5E9",
    role: "radio",
  })

  await expectNoAxeViolations(canvasElement)
})

test("clicking a swatch changes the active value", async () => {
  const { canvas } = await mountStory(Interactive)

  const crimson = expectAgentDrivable(canvas, {
    name: "Crimson",
    role: "radio",
  })

  await userEvent.click(crimson)

  await expect(crimson).toHaveAttribute(
    "aria-checked",
    "true",
  )
  await expect(
    canvas.getByText("Value: #DC2626"),
  ).toBeInTheDocument()
})

test("arrow keys move focus and select swatches in the grid", async () => {
  const { canvas } = await mountStory(Playground)

  const cobalt = expectAgentDrivable(canvas, {
    name: "Cobalt Blue",
    role: "radio",
  })

  cobalt.focus()
  await userEvent.keyboard("{ArrowRight}")

  const violet = expectAgentDrivable(canvas, {
    name: "Violet",
    role: "radio",
  })

  await expect(violet).toHaveFocus()
  await expect(violet).toHaveAttribute(
    "aria-checked",
    "true",
  )
  await expect(
    canvas.getByText("Value: #7C3AED"),
  ).toBeInTheDocument()

  await userEvent.keyboard("{Home}")

  const inkBlack = expectAgentDrivable(canvas, {
    name: "Ink Black",
    role: "radio",
  })

  await expect(inkBlack).toHaveFocus()
  await expect(
    canvas.getByText("Value: #111827"),
  ).toBeInTheDocument()

  // Partial last row: 13 swatches in 6 columns (index 12 is Custom #0EA5E9 in col 0).
  await userEvent.keyboard("{ArrowUp}")
  const customSwatch = expectAgentDrivable(canvas, {
    name: "Custom #0EA5E9",
    role: "radio",
  })
  await expect(customSwatch).toHaveFocus()
  await expect(customSwatch).toHaveAttribute(
    "aria-checked",
    "true",
  )

  await userEvent.keyboard("{ArrowDown}")
  await expect(inkBlack).toHaveFocus()

  // Column 1 (Charcoal, index 1) has no swatch on row 2, so ArrowUp wraps to Kelly Green (row 1, col 1).
  await userEvent.keyboard("{ArrowRight}")
  const charcoal = expectAgentDrivable(canvas, {
    name: "Charcoal",
    role: "radio",
  })
  await expect(charcoal).toHaveFocus()

  await userEvent.keyboard("{ArrowUp}")
  const kellyGreen = expectAgentDrivable(canvas, {
    name: "Kelly Green",
    role: "radio",
  })
  await expect(kellyGreen).toHaveFocus()
  await expect(kellyGreen).toHaveAttribute(
    "aria-checked",
    "true",
  )

  await userEvent.keyboard("{ArrowDown}")
  await expect(charcoal).toHaveFocus()
})

test("custom color popover applies a new hex color and adds a custom swatch", async () => {
  const { body, canvas } = await mountStory(Interactive)

  await userEvent.click(
    expectAgentDrivable(canvas, {
      name: "Custom",
      role: "button",
    }),
  )

  const hexInput = expectAgentDrivable(body, {
    name: "Hex code",
    role: "textbox",
  })

  await userEvent.clear(hexInput)
  await userEvent.type(hexInput, "ff00aa{Enter}")

  await waitFor(() => {
    expect(
      canvas.getByText("Value: #FF00AA"),
    ).toBeInTheDocument()
  })

  const addedCustom = expectAgentDrivable(canvas, {
    name: "Custom #FF00AA",
    role: "radio",
  })

  await expect(addedCustom).toHaveAttribute(
    "aria-checked",
    "true",
  )
})

test("custom popover enforces getColorError and has no axe violations", async () => {
  const { body, canvasElement } =
    await mountStory(CustomPopover)

  const hexInput = expectAgentDrivable(body, {
    name: "Hex code",
    role: "textbox",
  })

  await expect(hexInput).toHaveAttribute(
    "aria-invalid",
    "true",
  )
  await expect(
    body.getByText("Pick a color with more hue."),
  ).toBeInTheDocument()
  await expect(
    expectAgentDrivable(body, {
      name: "Use color",
      role: "button",
    }),
  ).toBeDisabled()

  await expectNoAxeViolations(canvasElement)
})

test("all states and variants render without axe violations", async () => {
  const statesMounted = await mountStory(AllStates)

  const presetGroup = expectAgentDrivable(
    statesMounted.canvas,
    {
      name: "Preset palette",
      role: "radiogroup",
    },
  )
  const checkedViolet = presetGroup.querySelector(
    '[role="radio"][aria-label="Violet"]',
  )

  await expect(checkedViolet).toHaveAttribute(
    "aria-checked",
    "true",
  )

  const presetsOnlyGroup = expectAgentDrivable(
    statesMounted.canvas,
    {
      name: "Presets-only palette",
      role: "radiogroup",
    },
  )
  const initialTangerine = presetsOnlyGroup.querySelector(
    '[role="radio"][aria-label="Tangerine"]',
  )
  const crimsonUncontrolled =
    presetsOnlyGroup.querySelector<HTMLButtonElement>(
      '[role="radio"][aria-label="Crimson"]',
    )

  await expect(initialTangerine).toHaveAttribute(
    "aria-checked",
    "true",
  )
  if (!crimsonUncontrolled) {
    throw new Error("Expected Crimson swatch")
  }
  await userEvent.click(crimsonUncontrolled)
  await expect(crimsonUncontrolled).toHaveAttribute(
    "aria-checked",
    "true",
  )

  const disabledGroup = expectAgentDrivable(
    statesMounted.canvas,
    {
      name: "Disabled palette",
      role: "radiogroup",
    },
  )
  const disabledRadios = disabledGroup.querySelectorAll(
    '[role="radio"]',
  )

  for (const radio of disabledRadios) {
    await expect(radio).toBeDisabled()
  }

  await expectNoAxeViolations(statesMounted.canvasElement)

  const presetCustomButton =
    presetGroup.parentElement?.querySelector<HTMLButtonElement>(
      "button[type='button']:not([role='radio'])",
    )
  if (!presetCustomButton) {
    throw new Error(
      "Expected Custom button in Preset palette",
    )
  }
  await userEvent.click(presetCustomButton)
  const uncontrolledHexInput = expectAgentDrivable(
    statesMounted.body,
    {
      name: "Hex code",
      role: "textbox",
    },
  )
  await userEvent.clear(uncontrolledHexInput)
  await userEvent.type(
    uncontrolledHexInput,
    "123456{Enter}",
  )
  await waitFor(() => {
    const addedSwatch = presetGroup.querySelector(
      '[role="radio"][aria-label="Custom #123456"]',
    )
    expect(addedSwatch).toHaveAttribute(
      "aria-checked",
      "true",
    )
  })

  const variantsMounted = await mountStory(AllVariants)

  await expectNoAxeViolations(variantsMounted.canvasElement)
})

test("wrapping palette stays inside narrow containers without horizontal overflow", async () => {
  const { canvas } = await mountStory(Responsive)

  const groups = canvas.getAllByRole("radiogroup", {
    name: /^Palette at /,
  })

  for (const group of groups) {
    await expect(group.scrollWidth).toBeLessThanOrEqual(
      group.clientWidth + 2,
    )
  }
})
