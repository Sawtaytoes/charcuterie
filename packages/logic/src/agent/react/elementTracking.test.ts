/**
 * The element tracking a provider installs, called as React calls a
 * ref callback. The callback returns no cleanup, so React 18 logs no
 * warning, and React 18 and React 19 both detach it with a call with
 * `null`. Each call with `null` removes only the attachment its own
 * callback made: never a newer one, even of the same element.
 */

import { expect, test } from "vitest"

import { createAgentRegistry } from "../createAgentRegistry.ts"
import { ELEMENT_TRACKING } from "./elementTracking.ts"

const { requireElement, trackElement } = ELEMENT_TRACKING

const createParts = () => ({
  element: {} as Element,
  node: createAgentRegistry().createNode(),
  other: {} as Element,
})

test("a callback returns no cleanup, and a call with null removes what it attached", () => {
  const { element, node } = createParts()

  const ref = trackElement(node, "one", "panel")

  expect(ref(element)).toBeUndefined()

  expect(requireElement(node, "one", "panel")).toBe(element)

  expect(ref(null)).toBeUndefined()

  expect(() =>
    requireElement(node, "one", "panel"),
  ).toThrow()
})

test("an older callback's detach leaves a newer callback's attachment of the same element", () => {
  const { element, node } = createParts()

  const older = trackElement(node, "one", "panel")

  const newer = trackElement(node, "one", "panel")

  older(element)

  newer(element)

  older(null)

  expect(requireElement(node, "one", "panel")).toBe(element)

  newer(null)

  expect(() =>
    requireElement(node, "one", "panel"),
  ).toThrow()
})

test("a newer callback attached before the older one detaches keeps its element, in either order of detaches", () => {
  const { element, node } = createParts()

  const older = trackElement(node, "one", "panel")

  older(element)

  const newer = trackElement(node, "one", "panel")

  newer(element)

  // The new attachment stays until its own callback detaches it.
  older(null)

  older(null)

  expect(requireElement(node, "one", "panel")).toBe(element)

  newer(null)

  expect(() =>
    requireElement(node, "one", "panel"),
  ).toThrow()
})

test("a detach removes only its own element, not another that took the key since", () => {
  const { element, node, other } = createParts()

  const first = trackElement(node, "one", "panel")

  first(element)

  trackElement(node, "one", "panel")(other)

  first(null)

  expect(requireElement(node, "one", "panel")).toBe(other)
})

test("a callback given a new element drops the one it attached before", () => {
  const { element, node, other } = createParts()

  const ref = trackElement(node, "one", "panel")

  ref(element)

  ref(other)

  expect(requireElement(node, "one", "panel")).toBe(other)

  ref(null)

  expect(() =>
    requireElement(node, "one", "panel"),
  ).toThrow()
})
