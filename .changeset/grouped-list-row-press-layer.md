---
"@charcuterie/ui": patch
---

`GroupedList`: a selectable row sinks when it is pressed while it is still entering, and
eases into its press while it slides. The press moved off the row's `<li>`, which
`useListMotion` animates, onto a new surface `div` inside it. That `div` now holds the row's
layout, padding, muted background, and highlight ring, and the `<li>` holds only the motion
and the divider. The resting and pressed rows look the same as before, except that the
divider no longer shrinks with a pressed row.
