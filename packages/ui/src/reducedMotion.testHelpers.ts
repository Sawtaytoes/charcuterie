import { cdp } from "vitest/browser"

// The provider fills in the session; this is the one call used here.
declare module "vitest/browser" {
  interface CDPSession {
    send(
      method: string,
      params?: Record<string, unknown>,
    ): Promise<unknown>
  }
}

/**
 * Turn the browser's `prefers-reduced-motion` on, or end the
 * emulation, as a user does in the operating system's settings.
 *
 * This is the media feature itself, emulated through the Chrome
 * DevTools Protocol, not a stub of `matchMedia`: `styles.css` reads it
 * in a `@media` block, so the stylesheet's own reduced-motion rules
 * apply, and turning it on while an animation runs cancels that
 * animation exactly as the setting does. A test that turns it on must
 * turn it off again, because the emulation belongs to the page and
 * outlives the test.
 */
export const emulateReducedMotion = async (
  isReduced: boolean,
): Promise<void> => {
  await cdp().send("Emulation.setEmulatedMedia", {
    // An empty list ends the emulation, which leaves the headless
    // browser's own setting: no preference.
    features: isReduced
      ? [
          {
            name: "prefers-reduced-motion",
            value: "reduce",
          },
        ]
      : [],
  })
}
