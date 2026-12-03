export type Member = {
  id: string
  name: string
  role: string
}

export type Settings = {
  name: string
  visibility: string
  members: Member[]
  email: {
    hasDeployFailures: boolean
    hasWeeklyDigest: boolean
    hasMentions: boolean
  }
  chat: {
    hasDeployFailures: boolean
    hasNewMembers: boolean
  }
}

export function initialSettings(): Settings {
  return {
    name: "Observatory",
    visibility: "private",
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
      { id: "maya", name: "Maya Chen", role: "editor" },
      { id: "miles", name: "Miles Chen", role: "viewer" },
      { id: "noor", name: "Noor Patel", role: "editor" },
      { id: "robin", name: "Robin Cruz", role: "viewer" },
      { id: "sam", name: "Sam Rivera", role: "editor" },
    ],
    email: {
      hasDeployFailures: false,
      hasWeeklyDigest: true,
      hasMentions: true,
    },
    chat: {
      hasDeployFailures: true,
      hasNewMembers: false,
    },
  }
}
