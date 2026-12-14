---
"@charcuterie/ui": patch
---

`ReorderList` with `layout="grid"` now switches to single-column vertical drop geometry and a horizontal indicator when a responsive grid wraps down to one column on a narrow screen, so dragging straight up from a right-edge grip lands before the card above it. `useBoardDrag` also ignores non-primary pointer buttons so right-click and middle-click gestures no longer start a drag.
