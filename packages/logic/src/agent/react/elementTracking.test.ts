/**
 * The element tracking a provider installs, called as React calls a
 * ref callback. React 19 calls the cleanup the callback returns when
 * it detaches the element; React 18 ignores that cleanup and calls the
 * callback with `null`. Either detach must leave nothing behind.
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

test("React 18: a call with null removes the element the callback kept", () => {
  const { element, node } = createParts()

  const ref = trackElement(node, "one", "panel")

  ref(element)

  expect(requireElement(node, "one", "panel")).toBe(element)

  expect(ref(null)).toBeUndefined()

  expect(() =>
    requireElement(node, "one", "panel"),
  ).toThrow()
})

test("React 19: the returned cleanup removes the element the callback kept", () => {
  const { element, node } = createParts()

  const cleanup = trackElement(
    node,
    "one",
    "panel",
  )(element)

  expect(requireElement(node, "one", "panel")).toBe(element)

  cleanup?.()

  expect(() =>
    requireElement(node, "one", "panel"),
  ).toThrow()
})

test("a detach removes only its own element, not one another callback kept under the key since", () => {
  const { element, node, other } = createParts()

  const first = trackElement(node, "one", "panel")

  const cleanup = first(element)

  const second = trackElement(node, "one", "panel")

  second(other)

  // React 18 detaches the old callback after the new one attached.
  first(null)

  expect(requireElement(node, "one", "panel")).toBe(other)

  // A cleanup run after that changes nothing either.
  cleanup?.()

  expect(requireElement(node, "one", "panel")).toBe(other)
})

test("a callback given a new element drops the one it kept before", () => {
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
