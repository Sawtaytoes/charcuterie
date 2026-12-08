---
"@charcuterie/ui": patch
---

`Board` and `ReorderList`: a drag now measures the rows again when they change under it.
Before, the drop slots were measured once, when the drag started.

- A `ReorderList` row that is removed during a drag is no longer counted as a drop slot
  while it leaves, and the slots move with the rows below it when they slide up into its
  gap. Before, the drop could land one row away from the pointer.
- When a row above the dragged row is removed, the drop now moves the dragged row. Before,
  it moved the row that took the dragged row's old index.
- When the dragged row itself is removed, its drag ends and the drop moves nothing.
- A line that wraps, or a card that is added, during a drag also updates the slots.
