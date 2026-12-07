import {
  Button,
  ButtonLink,
  Checkbox,
  Field,
  IconButton,
  Slider,
  Switch,
  Tabs,
  TextLink,
  UnstyledLink,
} from "@charcuterie/ui"
import { useState } from "react"
import { createRoot } from "react-dom/client"

import "../src/styles.css"

/**
 * A size screen, not a benchmark task: one of every control phase 5b
 * of the agent bridge registers, with no `AgentRegistryProvider`, so a
 * production build measures what those controls cost an app that never
 * uses the bridge. `size/measure.ts` builds it; see the README.
 */
const ControlsScreen = () => {
  const [volume, setVolume] = useState(40)
  const [name, setName] = useState("Atlas")

  return (
    <main className="flex flex-col gap-4 p-6">
      <Tabs
        activeHref="/settings/general"
        label="Settings sections"
        tabs={[
          { href: "/settings/general", label: "General" },
          { href: "/settings/members", label: "Members" },
        ]}
      />
      <Field label="Project name">
        <input
          onChange={(event) => setName(event.target.value)}
          value={name}
        />
      </Field>
      <Field label="Retention days">
        <input defaultValue={30} type="number" />
      </Field>
      <Checkbox label="Email me about deploys" />
      <Switch label="Pause notifications" />
      <Slider
        label="Volume"
        onChange={setVolume}
        value={volume}
      />
      <TextLink href="/help">Read the help</TextLink>
      <ButtonLink href="/billing">Open billing</ButtonLink>
      <UnstyledLink href="/docs">Docs</UnstyledLink>
      <IconButton label="Refresh">R</IconButton>
      <Button onClick={() => setName("")}>Clear</Button>
    </main>
  )
}

const root = document.getElementById("root")

if (root === null) throw new Error("Missing controls root")

createRoot(root).render(<ControlsScreen />)
