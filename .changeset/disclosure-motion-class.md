---
"@charcuterie/ui": minor
---

Export `toDisclosureMotionClass(isExiting)`, beside `toFadeMotionClass` and `toOverlayMotionClass`. It names the classes that open and shut a disclosure's height, `charcuterie-disclosure-enter` and `charcuterie-disclosure-exit`, so an app's own expanding panel no longer writes those strings itself. `Accordion` uses it. Pair it with `usePresence`, and take the enter class off when the open ends, because both classes clip the panel's overflow while they are on.
