---
"@charcuterie/ui": minor
---

Export `toDisclosureMotionClass(isExiting)`, beside `toFadeMotionClass` and `toOverlayMotionClass`. It names the classes that open and shut a disclosure's height, `charcuterie-disclosure-enter` and `charcuterie-disclosure-exit`, so an app's own expanding panel no longer writes those strings itself. `Accordion` uses it. Pair it with `usePresence`, and take the enter class off when the open is over, because both classes clip the panel's overflow while they are on: on `animationend`, and at once when the panel's computed `animation-name` does not name `charcuterie-disclosure-in` (under reduced motion no `animationend` comes).

`Accordion`: a section that opens under reduced motion (on every open, not only the first), or whose open reduced motion cancels part-way, now drops its open class at once. Before, the class came off only on `animationend`, so it stayed on: the open section kept `overflow: clip`, which clipped its content (a focus ring at the edge, for example), and turning reduced motion off later replayed the open.
