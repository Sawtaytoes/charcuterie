/**
 * `readChromiumText`, the test helper that reads Chromium's own name
 * through the DevTools protocol, never reads the name of an element it
 * was not asked about: a search hit must carry the probe exactly.
 */

import { afterEach, expect, test, vi } from "vitest"

import { readChromiumText } from "../../testHelpers/chromiumText.ts"

afterEach(() => {
  vi.restoreAllMocks()

  document.body.replaceChildren()
})

test("a probe no element in the page carries exactly throws, though another attribute spells it, and a deep page's one exact hit is read", async () => {
  // The value each probe takes, spelled out by a decoy attribute.
  vi.spyOn(crypto, "randomUUID").mockReturnValue(
    "1" as ReturnType<typeof crypto.randomUUID>,
  )

  const decoy = document.body.appendChild(
    document.createElement("button"),
  )

  decoy.textContent = "Different element"

  decoy.dataset.sample =
    'before [data-chromium-name-probe="1"] after'

  const detached = document.createElement("button")

  detached.textContent = "Correct"

  await expect(readChromiumText(detached)).rejects.toThrow()

  // A page too deep for the protocol to send whole is searched: here,
  // thousands of nested slots in a shadow root.
  let current: Element = document.body
    .appendChild(document.createElement("div"))
    .attachShadow({ mode: "open" })
    .appendChild(document.createElement("slot"))

  for (let index = 0; index < 4200; index += 1) {
    current = current.appendChild(
      document.createElement("slot"),
    )
  }

  await expect(readChromiumText(detached)).rejects.toThrow()

  const connected = document.body.appendChild(
    document.createElement("button"),
  )

  connected.textContent = "Correct"

  decoy.remove()

  expect((await readChromiumText(connected)).name).toBe(
    "Correct",
  )
})
