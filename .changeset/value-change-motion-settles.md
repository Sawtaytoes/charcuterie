---
"@charcuterie/ui": minor
---

`useValueChangeMotion` and `useListMotion` settle motion that did not run. Before, each took its class off only on `animationend`. Under reduced motion, on ePaper, and in suites that freeze motion, the animation never runs, so that event never came and the class stayed on. Turning reduced motion off later then played a pop or an entrance for a change made long before. The same happened when reduced motion was turned on part-way through, because the browser cancels the animation instead of ending it.

Now each hook reads the element's computed style as the class goes on and removes the class before paint when no animation runs. It also removes the class when the browser cancels the animation, including a cancel before the first frame, for which Chromium sends no `animationcancel` event. A value that changes while its element is hidden no longer pops when the element is shown again.

- **`useValueChangeMotion` now returns a `ref`.** Spread the props onto the element that shows the value, as before, and the ref comes with them. If the element has its own `ref`, merge the two with `mergeRefs` from `@charcuterie/logic`. Without the ref, the hook behaves as before: only `animationend` settles a pop.
- **`useListMotion`** needs no change at a call site: `motionProps` already carries its ref.

An app that worked around this (by checking the computed `animationName` itself, or by sending the hook a synthetic `animationend`) can drop the workaround after it upgrades.
