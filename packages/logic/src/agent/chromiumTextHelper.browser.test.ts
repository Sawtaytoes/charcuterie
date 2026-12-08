/**
 * `readChromiumText`, the test helper that reads Chromium's own name
 * through the DevTools protocol, never reads the name of an element it
 * was not asked about: a search hit must carry the probe exactly.
 */

import { afterEach, expect, test, vi } from "vitest"
import { cdp } from "vitest/browser"

import { readChromiumText } from "../../testHelpers/chromiumText.ts"

/**
 * Nested slots in an open root, deeper than the protocol can send whole:
 * `DOM.getDocument` fails past about 135 levels. Checked, so a Chromium
 * that sends more turns the page shallow loudly, not quietly.
 */
const mountTooDeepToSend = async () => {
  let current: Element = document.body
    .appendChild(document.createElement("div"))
    .attachShadow({ mode: "open" })
    .appendChild(document.createElement("slot"))

  for (let index = 0; index < 300; index += 1) {
    current = current.appendChild(
      document.createElement("slot"),
    )
  }

  await expect(
    cdp().send("DOM.getDocument", {
      depth: -1,
      pierce: true,
    }),
  ).rejects.toThrow()
}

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

  // A page too deep for the protocol to send whole is searched.
  await mountTooDeepToSend()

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

test("the element itself is read, though the page copies anything set on it to an earlier element", async () => {
  const decoy = document.body.appendChild(
    document.createElement("button"),
  )

  decoy.textContent = "Different element"

  const subject = document.body.appendChild(
    document.createElement("button"),
  )

  subject.textContent = "Correct"

  // As a custom element might: each attribute set on the subject is
  // copied to the decoy, which comes first in the document.
  const observer = new MutationObserver((records) => {
    for (const { attributeName } of records) {
      if (attributeName) {
        decoy.setAttribute(
          attributeName,
          subject.getAttribute(attributeName) ?? "",
        )
      }
    }
  })

  observer.observe(subject, { attributes: true })

  try {
    expect((await readChromiumText(subject)).name).toBe(
      "Correct",
    )
  } finally {
    observer.disconnect()
  }
})

test("the element itself is read in a page too deep to send, though a text node spells its probe", async () => {
  vi.spyOn(crypto, "randomUUID").mockReturnValue(
    "1" as ReturnType<typeof crypto.randomUUID>,
  )

  document.body.append('[data-chromium-name-probe="1"]')

  await mountTooDeepToSend()

  const subject = document.body.appendChild(
    document.createElement("button"),
  )

  subject.textContent = "Correct"

  expect((await readChromiumText(subject)).name).toBe(
    "Correct",
  )
})

test("an element the page takes out of the document during the read throws, never gives an empty name", async () => {
  const button = document.body.appendChild(
    document.createElement("button"),
  )

  button.textContent = "Save"

  const read = readChromiumText(button)

  // The page runs while the protocol answers.
  setTimeout(() => {
    button.remove()
  }, 0)

  await expect(read).rejects.toThrow()
})

test("an element the page takes out of the document during the last protocol round trip throws", async () => {
  const button = document.body.appendChild(
    document.createElement("button"),
  )

  button.textContent = "Save"

  const session = cdp()

  const send = session.send.bind(session)

  let hasReadTree = false

  // Every call after the accessibility tree is read takes the button
  // out first, so the last round trip always runs without it.
  vi.spyOn(session, "send").mockImplementation(
    async (method, params) => {
      if (hasReadTree) {
        button.remove()
      }

      const result = await send(method, params)

      hasReadTree ||=
        method === "Accessibility.getPartialAXTree"

      return result
    },
  )

  await expect(readChromiumText(button)).rejects.toThrow()

  expect(button.isConnected).toBe(false)
})
