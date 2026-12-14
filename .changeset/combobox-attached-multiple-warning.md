---
"@charcuterie/ui": patch
---

`Combobox` logs a `console.warn` when `isMultiple` and `inputRef` are passed together. Attached-input mode is single-select only, so that combination toggled several values without showing any chips. Behavior is otherwise unchanged.
