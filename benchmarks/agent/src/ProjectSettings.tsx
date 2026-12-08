import {
  Accordion,
  Button,
  Checkbox,
  DataTable,
  type DataTableColumn,
  Dialog,
  Field,
  Picker,
  Tabs,
} from "@charcuterie/ui"
import { useState } from "react"

import { initialSettings, type Member } from "./settings.ts"

const visibilityOptions = [
  { value: "private", label: "Private" },
  { value: "internal", label: "Internal" },
  { value: "public", label: "Public" },
]

const roleOptions = [
  { value: "viewer", label: "Viewer" },
  { value: "editor", label: "Editor" },
  { value: "admin", label: "Admin" },
]

export function ProjectSettings() {
  const [settings, setSettings] = useState(initialSettings)
  const [memberToRemove, setMemberToRemove] =
    useState<Member | null>(null)
  const [isSaving, setIsSaving] = useState(false)
  const [status, setStatus] = useState("")

  const save = async () => {
    setIsSaving(true)
    setStatus("Saving…")
    try {
      const response = await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(settings),
      })
      setStatus(
        response.ok
          ? "Settings saved."
          : "Could not save settings.",
      )
    } catch {
      setStatus("Could not save settings.")
    } finally {
      setIsSaving(false)
    }
  }

  const columns: DataTableColumn<Member>[] = [
    {
      key: "name",
      header: "Name",
      renderCell: (member) => member.name,
    },
    {
      key: "role",
      header: "Role",
      renderCell: (member) => (
        <Picker
          label={`Role for ${member.name}`}
          onChange={(role) =>
            setSettings((draft) => ({
              ...draft,
              members: draft.members.map((row) =>
                row.id === member.id
                  ? { ...row, role }
                  : row,
              ),
            }))
          }
          options={roleOptions}
          value={member.role}
        />
      ),
    },
    {
      key: "actions",
      header: "Actions",
      renderCell: (member) => (
        <Button
          aria-label={`Remove ${member.name}`}
          appearance="ghost"
          onClick={() => setMemberToRemove(member)}
        >
          Remove
        </Button>
      ),
    },
  ]

  return (
    <main className="mx-auto grid max-w-4xl gap-6 px-4 py-8 sm:px-8">
      <header className="grid gap-2">
        <h1 className="font-bold text-2xl">
          Project settings
        </h1>
        <p className="text-content-muted">
          Manage access and notifications for this project.
        </p>
      </header>

      <Tabs
        label="Settings sections"
        tabs={[
          {
            key: "general",
            label: "General",
            content: (
              <div className="grid max-w-md justify-items-start gap-4 py-5">
                <Field
                  label="Project name"
                  className="w-full"
                >
                  <input
                    className="h-(--control-height-md) w-full rounded-md border border-border-subtle bg-surface-raised px-3"
                    onChange={(event) => {
                      const name = event.currentTarget.value
                      setSettings((draft) => ({
                        ...draft,
                        name,
                      }))
                    }}
                    type="text"
                    value={settings.name}
                  />
                </Field>
                <Picker
                  label="Visibility"
                  onChange={(visibility) =>
                    setSettings((draft) => ({
                      ...draft,
                      visibility,
                    }))
                  }
                  options={visibilityOptions}
                  value={settings.visibility}
                />
              </div>
            ),
          },
          {
            key: "members",
            label: "Members",
            content: (
              <div className="@container py-5">
                <DataTable
                  columns={columns}
                  getRowKey={(member) => member.id}
                  getRowLabel={(member) => member.name}
                  label="Project members"
                  rows={settings.members}
                />
              </div>
            ),
          },
          {
            key: "notifications",
            label: "Notifications",
            content: (
              <div className="py-5">
                <Accordion
                  items={[
                    {
                      key: "email",
                      label: "Email",
                      content: (
                        <div className="grid justify-items-start gap-3">
                          <Checkbox
                            isChecked={
                              settings.email
                                .hasDeployFailures
                            }
                            label="Deployment failures"
                            onChange={(hasDeployFailures) =>
                              setSettings((draft) => ({
                                ...draft,
                                email: {
                                  ...draft.email,
                                  hasDeployFailures,
                                },
                              }))
                            }
                          />
                          <Checkbox
                            isChecked={
                              settings.email.hasWeeklyDigest
                            }
                            label="Weekly digest"
                            onChange={(hasWeeklyDigest) =>
                              setSettings((draft) => ({
                                ...draft,
                                email: {
                                  ...draft.email,
                                  hasWeeklyDigest,
                                },
                              }))
                            }
                          />
                          <Checkbox
                            isChecked={
                              settings.email.hasMentions
                            }
                            label="Mentions"
                            onChange={(hasMentions) =>
                              setSettings((draft) => ({
                                ...draft,
                                email: {
                                  ...draft.email,
                                  hasMentions,
                                },
                              }))
                            }
                          />
                        </div>
                      ),
                    },
                    {
                      key: "chat",
                      label: "Team chat",
                      content: (
                        <div className="grid justify-items-start gap-3">
                          <Checkbox
                            isChecked={
                              settings.chat
                                .hasDeployFailures
                            }
                            label="Deployment failures"
                            onChange={(hasDeployFailures) =>
                              setSettings((draft) => ({
                                ...draft,
                                chat: {
                                  ...draft.chat,
                                  hasDeployFailures,
                                },
                              }))
                            }
                          />
                          <Checkbox
                            isChecked={
                              settings.chat.hasNewMembers
                            }
                            label="New members"
                            onChange={(hasNewMembers) =>
                              setSettings((draft) => ({
                                ...draft,
                                chat: {
                                  ...draft.chat,
                                  hasNewMembers,
                                },
                              }))
                            }
                          />
                        </div>
                      ),
                    },
                  ]}
                />
              </div>
            ),
          },
        ]}
      />

      <footer className="flex flex-wrap items-center gap-3 border-t border-border-subtle pt-5">
        <Button
          intent="accent"
          isDisabled={isSaving}
          onClick={() => void save()}
        >
          Save settings
        </Button>
        <output>{status}</output>
      </footer>

      <Dialog
        heading={
          memberToRemove
            ? `Remove ${memberToRemove.name}?`
            : "Remove member?"
        }
        isVisible={memberToRemove !== null}
        onClose={() => setMemberToRemove(null)}
        size="sm"
        footer={
          <>
            <Button onClick={() => setMemberToRemove(null)}>
              Cancel
            </Button>
            <Button
              intent="danger"
              onClick={() => {
                setSettings((draft) => ({
                  ...draft,
                  members: draft.members.filter(
                    (row) => row.id !== memberToRemove?.id,
                  ),
                }))
                setMemberToRemove(null)
              }}
            >
              Confirm removal
            </Button>
          </>
        }
      >
        The member will lose access when you save.
      </Dialog>
    </main>
  )
}
