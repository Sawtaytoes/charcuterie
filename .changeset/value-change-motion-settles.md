---
"@charcuterie/ui": minor
---

`useValueChangeMotion` and `useListMotion` settle motion that did not run. Before, each took its class off only on `animationend`. Under reduced motion the class has no animation, so that event never came and the class stayed on; turning reduced motion off later then played a pop or an entrance for a change made long before. The same happened when reduced motion was turned on part-way through, because the browser cancels the animation instead of ending it, and when the element (or a list item's parent) was hidden with `display: none`, because then it runs no animation, and it played the stale pop or entrance when it was shown again.

Now each hook reads the element's computed style as the class goes on and removes the class before paint when no animation runs. It also removes the class when the browser cancels the animation, including a cancel before the first frame, for which Chromium sends no `animationcancel` event. A `0ms` run, on ePaper or in suites that freeze motion, is now settled at once as well; it already ended on its own. In a DOM with no CSS engine (jsdom, happy-dom), the pop and enter classes now come off in the same commit that adds them, so an app test there that looked for the class must look for the change some other way.

- **`useValueChangeMotion` now returns a `ref`.** Spread the props onto the element that shows the value, as before, and the ref comes with them. If the element has its own `ref`, merge the two with `mergeRefs` from `@charcuterie/logic`. Three cases change for TypeScript or behavior:
  - `<div ref={own} {...motion} />` is now a type error (TS2783, "'ref' is specified more than once"). Merge the refs instead.
  - In `<div {...motion} ref={own} />`, the later `ref` replaces the hook's, and the hook settles a pop only on `animationend`, as before.
  - A hand-built `ValueChangeMotionProps` object, such as a test stub, now needs a `ref`.
- **`useListMotion`** needs no change at a call site: `motionProps` already carries its ref.

An app that worked around this (by checking the computed `animationName` itself, or by sending the hook a synthetic `animationend`) can drop the workaround after it upgrades.
