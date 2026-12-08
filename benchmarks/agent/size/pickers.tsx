import { CatalogPicker, Picker } from "@charcuterie/ui"
import { useState } from "react"
import { createRoot } from "react-dom/client"

import "../src/styles.css"

/**
 * A size screen, not a benchmark task: the two pickers phase 5c of the
 * agent bridge registers, `Picker` and `CatalogPicker`, with no
 * `AgentRegistryProvider`, so a production build measures what they
 * cost an app that never uses the bridge. `size/measure.ts` builds it;
 * see the README.
 */
const PickersScreen = () => {
  const [region, setRegion] = useState("north")
  const [model, setModel] = useState("swift")

  return (
    <main className="flex flex-col gap-4 p-6">
      <Picker
        label="Region"
        onChange={setRegion}
        options={[
          { label: "North", value: "north" },
          { label: "South", value: "south" },
        ]}
        value={region}
      />
      <CatalogPicker
        groups={[
          { id: "fast", label: "Fast" },
          { id: "careful", label: "Careful" },
        ]}
        items={[
          {
            groupId: "fast",
            label: "Swift",
            value: "swift",
          },
          {
            groupId: "careful",
            label: "Steady",
            value: "steady",
          },
        ]}
        label="Model"
        onChange={setModel}
        value={model}
      />
    </main>
  )
}

const root = document.getElementById("root")

if (root === null) throw new Error("Missing pickers root")

createRoot(root).render(<PickersScreen />)
