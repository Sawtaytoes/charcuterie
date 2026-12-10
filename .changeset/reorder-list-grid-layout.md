---
"@charcuterie/ui": minor
---

`ReorderList` takes `layout="grid"` for cards in a wrapping CSS grid. A drag then drops in reading order — the row by the pointer's height, then before or after a card by its horizontal middle, right-to-left read from the container's `direction` — and the indicator is an upright bar in the gap beside the slot, as tall as the row. `list` stays the default, so existing lists are unchanged.

A press that starts on a button, link, field or other control inside the element carrying `gripProps` no longer starts a drag, so a host can spread `gripProps` on a whole card on a fine pointer and keep the card's own controls working. `Board`, whose handle is itself a button, drags as before.

