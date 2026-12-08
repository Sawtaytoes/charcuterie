---
"@charcuterie/ui": patch
---

Stacked modals keep focus where the user is as one covers or uncovers another.

- Closing a modal that sits on top of another now leaves focus on the button that opened it. Before, the modal under it ran its initial focus again on the next frame and moved focus to its own first button, which in a `Dialog` is Close.
- Opening a modal over another no longer moves focus out to the page for a moment. Before, the covered modal returned focus to its own opener behind both modals, and that could start focus-driven UI such as a tooltip.
- When the button that opened the top modal is gone or cannot take focus, for example a confirm that deleted its row, focus goes into the modal that is left on top: to the most recent button the user used there, or else its first focusable element. That modal is found from the stack when the top one closes, so it is right for modals opened together and for a stack whose middle modal closed first. Before, focus could go out to the page behind the stack.
- A modal that closes from a timer or a finished request, rather than from a key or a click, now returns focus as one closed by a key does. A modal now joins and leaves the overlay stack in a layout effect, so the modal under it is no longer `inert` when focus arrives.
- If focus returned into the uncovered modal does not arrive, the modal takes it itself: first the control the user last used in it, then its `initialFocus`, then floating-ui's own tab order. It does this when focus is lost or is on page content behind the modal. Focus the user moved to a toast, or to a popover inside the modal, stays where it is. When the last modals close together and none is left, focus that did not arrive goes back to the page. The same check runs when the app stops rendering an open modal, so modals removed from the page together while open also send focus back to the page. Focus on an SVG element, such as a link in a chart, counts as focus the user can use and is left alone. `@charcuterie/ui` now lists `tabbable` as a dependency. It was already installed, because `@floating-ui/react` depends on it.
- A modal rendered inside another modal's content keeps focus while the modal around it closes. Before, the closing outer modal counted the inner one as closing too, and focus went out to the page.
