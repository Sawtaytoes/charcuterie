# A `CatalogPicker`'s row and trigger say their group in words

**Status:** Accepted
**Date:** 2026-12-01
**Type:** Component · Accessibility
**Supersedes:** —
**Superseded by:** —
**Extends:** [2026-11-28-a-large-catalog-is-a-catalog-picker-browsed-by-group-and-searched-across-groups.md](2026-11-28-a-large-catalog-is-a-catalog-picker-browsed-by-group-and-searched-across-groups.md) — every clause there stands except the trigger's name, `"<label>: <chosen label>"`, which now ends with the chosen item's group label when that label is not blank; this also adds the group to a row's name

## Decision

The group a row belongs to is part of its **accessible name**, wherever the row appears: on
its group's tab, on Favorites, and in search results.

- **A row** is named `"<label>"`, then `" <description>"` when it has one, then
  `", <group label>"` when it has a group whose label is not blank — for example
  `"Opus, Team Two"` or
  `"Lumen 4 Work account, Contoso (Work)"`.
- **The trigger** is named `"<label>: <chosen label>"`, then `", <group label>"` when the
  chosen item has a group whose label is not blank — for example `"Agent: Opus, Team Two"`. The dialog it opens is
  named by the trigger, so it carries the group too.
- **No group, no suffix.** An item with `groupId: null`, whose `groupId` names no group, or
  whose group's label is blank, is named exactly as before.
- **The row's name is an `aria-label`**, built from those same strings, not a
  `VisuallyHidden` suffix.

## Context

An independent review of a consumer app found the gap. The row's group badge is decorative
(`aria-hidden`), so a row's name was its label and description alone. Two accounts of one
provider that both star a model gave Favorites two options with the same name, and the
trigger read the same for either. A screen reader user, or an agent that drives the page by
accessible name, could not tell which account they were choosing or had chosen.

## Why

**The group is the part that tells the rows apart.** The row's mark (the group's badge or
icon, unless the item has its own) and accent ring say it to the eye; nothing said it to assistive technology. Putting it in the name, rather than in
`aria-describedby`, means that `getByRole("option", { name })` tells two accounts' "Opus"
apart, which is this library's agent-drivability rule. A query that matches the whole name
(Testing Library's default, or Playwright's `exact: true`) finds exactly one row when the
whole names differ; the Consequences name the cases where they do not. Playwright's default
substring match can also find a longer name, such as "Opus, Team Two Work".

**An `aria-label`, because a `VisuallyHidden` suffix leaves a stray space.** The first
version added `<VisuallyHidden>, Team Two</VisuallyHidden>` after the description. Tailwind's
`sr-only` is absolutely positioned, so the span is laid out as a block, and Chromium's own
accessibility tree, Playwright's `ariaSnapshot`, and Testing Library all named the row
`"Opus , Team Two"` — with a space before the comma. An agent that asked for
`"Opus, Team Two"` found nothing. The `aria-label` is the row's label and description, in
the order the row shows them, then the group's label; the mark beside them is decorative
(`aria-hidden`), whether it is the group's badge or icon or the item's own. The name still begins with the visible label (WCAG 2.5.3, Label in Name).

**The trigger and the row say the group the same way**: both names give the item's label and
end with `", <group label>"`. The row puts its description between the two; the trigger
puts its own label first and leaves the description out. So choosing
`"Lumen 4 ct-lumen-4, Contoso"` names the trigger `"Agent: Lumen 4, Contoso"`, and an agent
checks the trigger by the label and group, not by the row's whole name.

## Consequences

- A consumer test that queries the trigger, the dialog, or an option by its exact old name
  must add the group when the item's group has a label that is not blank; every other name
  is unchanged. A regular expression anchored at the start, such as `/^Agent: /`, still matches.
- The row's visible text is unchanged, so a test that reads `textContent` is unaffected,
  except for a description that is only whitespace: its empty span is no longer drawn.
- Trailing spaces before the group's comma go, so `"Preview "` in Team Two reads
  `"… Preview, Team Two"`.
- The group usually tells same-label rows in differently labelled groups apart; it does not
  make every name unique, and a catalog that needs unique names checks the whole names. Two
  names collide whenever their whole text matches, since a label, description, or group
  label can contain any text, commas included: two groups both
  labelled "Work" make two "Opus, Work" rows; "Opus" with the description "Preview" reads
  the same as "Opus Preview" with none; and an ungrouped "Opus, Team Two" reads the same as
  "Opus" in Team Two. No suffix can rule that out, since a label can contain any text. The
  trigger does not say the description, so the catalog gives such rows, or their groups,
  distinct labels.
- A blank group label or description adds nothing, so the comma the picker adds never
  stands alone or follows a space. A label or description that itself ends in a comma keeps
  it.
- It is a minor release: the trigger's documented name format changes.
- `CatalogPicker.test.tsx` covers two groups' same-label favorites, the trigger and dialog
  naming the chosen row's group, and rows with no group or a missing group.

## Evidence

A reviewer's finding on a consumer app's "Agent" picker, relayed in the implementation
brief: two accounts that both star "Opus" gave Favorites two options named "Opus", and the
trigger read "Agent: Opus" for either.
