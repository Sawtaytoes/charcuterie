import { isDeepStrictEqual } from "node:util"

import {
  initialSettings,
  type Settings,
} from "../src/settings.ts"

export const task = `In Project settings, rename the project to Northstar and set its visibility to Internal.
Make Maya Chen an Admin. Remove Sam Rivera and confirm the removal.
In Email notifications, enable Deployment failures and disable Weekly digest.
Leave all other settings as they are, and save once.`

export const systemPrompt = `You operate a web app for the user. Use only the provided tools and interact only with the project settings interface at the given URL. Do not inspect source code or call APIs directly. Use the tool schemas exactly. If an action does not return the updated interface inline, refresh the interface with a tool before acting on newly displayed controls. After saving, give a short report of the outcome and any difficulty.`

export function expectedSettings(): Settings {
  const settings = initialSettings()
  return {
    ...settings,
    name: "Northstar",
    visibility: "internal",
    members: settings.members
      .filter(({ id }) => id !== "sam")
      .map((member) =>
        member.id === "maya"
          ? { ...member, role: "admin" }
          : member,
      ),
    email: {
      ...settings.email,
      hasDeployFailures: true,
      hasWeeklyDigest: false,
    },
  }
}

export function isCorrect(
  saves: readonly unknown[],
): boolean {
  return (
    saves.length === 1 &&
    isDeepStrictEqual(saves[0], expectedSettings())
  )
}
