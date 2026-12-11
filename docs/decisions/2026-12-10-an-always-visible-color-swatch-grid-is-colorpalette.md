# An always-visible color swatch grid is `ColorPalette`

Status: Accepted
Date: 2026-12-10
Type: API
Supersedes: None
Superseded by: None

## Decision

`ColorPalette` in `@charcuterie/ui` is the shared control for always-visible one-click color
selection, complementing `ColorPicker` (searchable dropdown `Combobox`) and `Swatch`
(display-only graphic):

- **The swatch grid is a `role="radiogroup"`** with roving focus (`ArrowLeft`, `ArrowRight`,
  `ArrowUp`, `ArrowDown`, `Home`, `End`, `Space`), reusing `ColorPreset` (`{ name, value }`)
  and `Swatch`.
- **`columns` is optional.** Passing a positive count lays out a fixed grid (stepping by row on
  `ArrowUp`/`ArrowDown`); omitting it wraps swatches naturally inside narrow containers.
- **`customColors` appends deduplicated `#RRGGBB` swatches** after `presets`, normalized via
  `parseHexColor`.
- **`isCustomAllowed` adds a trigger that opens `ColorPickerCustomPanel` inside a `Popover`**,
  reusing the shared custom color draft, wheel, hex input, and `getColorError` validation.
- **`actions` is an optional trailing slot** for companion tools such as a canvas eyedropper.

## Context

Building a drawing application with Floating Canvas required an always-visible color swatch grid
with one-click switching, custom colors, and an eyedropper beside it. `ColorPicker` intentionally
hides presets inside a searchable `Combobox` for form fields, and `Swatch` is non-interactive.
Without a shared palette control, drawing and toolbar consumers would hand-roll raw swatch button
grids and duplicate custom-color wiring.

## Why

Opening a dropdown before every stroke adds friction in a drawing tool, whereas keeping the
custom color mode shared through `ColorPickerCustomPanel` inside `Popover` preserves the single
controlled draft-and-apply model settled in the 2026-10-21 `ColorPicker` decision. Making the
grid a `radiogroup` with roving focus keeps keyboard, screen-reader, and agent-bridge semantics
consistent with `SegmentedControl` and `RadioGroup`.

## Evidence

- Drawing application requirements (2026-12-10): always-visible color swatch grid with custom
  color selection and eyedropper, built on Charcuterie with any missing reusable pieces added to
  the library first.
- Existing `ColorPicker` record ([2026-10-21](2026-10-21-a-color-picker-takes-the-apps-presets-and-allows-the-native-color-input-only-as-its-custom-mode.md))
  and `Swatch` component leave no interactive always-visible grid in `@charcuterie/ui`.
