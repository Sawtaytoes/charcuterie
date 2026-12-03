import { expect, test } from "vitest"

import { expectedSettings, isCorrect } from "./task.ts"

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
