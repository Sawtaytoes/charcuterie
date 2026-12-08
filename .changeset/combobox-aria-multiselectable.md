---
"@charcuterie/ui": patch
---

`Combobox` with `isMultiple` now sets `aria-multiselectable="true"` on its
`role="listbox"` element, so a screen reader knows that more than one option can
be selected. A single-select `Combobox` leaves the attribute off.
