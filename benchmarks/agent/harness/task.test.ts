import { expect, test } from "vitest"

import { expectedSettings, isCorrect } from "./task.ts"

test("matches the fixed project settings oracle", () => {
  expect(expectedSettings()).toEqual({
    name: "Northstar",
    visibility: "internal",
    members: [
      { id: "avery", name: "Avery Brooks", role: "admin" },
      {
        id: "camila",
        name: "Camila Torres",
        role: "editor",
      },
      { id: "devon", name: "Devon Bell", role: "viewer" },
      { id: "ellis", name: "Ellis Park", role: "editor" },
      { id: "imani", name: "Imani Reed", role: "viewer" },
      { id: "jordan", name: "Jordan Lee", role: "editor" },
      { id: "lea", name: "Lea Morgan", role: "viewer" },
      { id: "maya", name: "Maya Chen", role: "admin" },
      { id: "miles", name: "Miles Chen", role: "viewer" },
      { id: "noor", name: "Noor Patel", role: "editor" },
      { id: "robin", name: "Robin Cruz", role: "viewer" },
    ],
    email: {
      hasDeployFailures: true,
      hasWeeklyDigest: false,
      hasMentions: true,
    },
    chat: { hasDeployFailures: true, hasNewMembers: false },
  })
})

test("requires one complete save with exactly the requested changes", () => {
  const expected = expectedSettings()
  expect(isCorrect([expected])).toBe(true)
  expect(isCorrect([])).toBe(false)
  expect(isCorrect([expected, expected])).toBe(false)
  expect(isCorrect([null])).toBe(false)
  expect(
    isCorrect([{ ...expected, visibility: "private" }]),
  ).toBe(false)
  expect(
    isCorrect([
      { ...expected, members: expected.members.slice(1) },
    ]),
  ).toBe(false)
  expect(
    isCorrect([
      {
        ...expected,
        members: expected.members.map((member) =>
          member.id === "miles"
            ? { ...member, role: "admin" }
            : member,
        ),
      },
    ]),
  ).toBe(false)
  expect(
    isCorrect([
      {
        ...expected,
        email: { ...expected.email, hasMentions: false },
      },
    ]),
  ).toBe(false)
  expect(
    isCorrect([
      {
        ...expected,
        chat: {
          ...expected.chat,
          hasDeployFailures: false,
        },
      },
    ]),
  ).toBe(false)
})

test("rejects near misses and a correct second save", () => {
  const expected = expectedSettings()
  const unchangedName = { ...expected, name: "Observatory" }
  const [first, second, ...rest] = expected.members
  expect(
    isCorrect([
      {
        ...expected,
        members: [
          ...expected.members,
          { id: "sam", name: "Sam Rivera", role: "editor" },
        ],
      },
    ]),
  ).toBe(false)
  expect(isCorrect([unchangedName])).toBe(false)
  expect(
    isCorrect([
      { ...expected, members: [second, first, ...rest] },
    ]),
  ).toBe(false)
  expect(isCorrect([{ ...expected, extra: true }])).toBe(
    false,
  )
  expect(isCorrect([unchangedName, expected])).toBe(false)
})
