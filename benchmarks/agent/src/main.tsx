import { createRoot } from "react-dom/client"

import { ProjectSettings } from "./ProjectSettings.tsx"
import "./styles.css"

const root = document.getElementById("root")
if (root === null)
  throw new Error("Missing project settings root")
createRoot(root).render(<ProjectSettings />)
