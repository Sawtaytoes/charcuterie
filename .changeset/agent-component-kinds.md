---
"@charcuterie/logic": minor
"@charcuterie/ui": minor
---

`Tabs`, `SegmentedControl`, `RadioGroup`, and `Accordion` register with the agent bridge, under `AgentRegistryProvider`. This is phase 4 of the agent bridge design.

- **`Tabs`**, the panel bar, is a `singlePicker` whose value is the shown tab's `key`. Each tab is a choice, named by the text its button shows. Each panel is a place named by its tab, so a field inside says where it sits and whether its panel is shown. A routed `Tabs` registers nothing yet: its tabs are links, which come in phase 5.
- **`SegmentedControl`** and **`RadioGroup`** are `singlePicker` entries. A read-only `RadioGroup` offers no verbs.
- **`Accordion`** is a `visibilityGroup`, or a `multiplePicker` with `isMultiple`. Its value is the open sections' names. Each section is a place named by its header. `Accordion` gains an optional `label`. Given one, the sections sit in a named `role="group"`, and an agent finds the accordion by that name.
- **`@charcuterie/ui/testing`** gains `expectAgentReadable(bridge, { label, kind, actions })` and `expectAgentNamesUnique(bridge)`.
- **`@charcuterie/logic/agent/react`** gains `readAgentName(element, context?)`, which reads a control's name from the DOM with hidden text removed. Hidden text is checked along the composed tree, through slots, shadow hosts, and iframes. A component with a closed shadow root passes it in `context.roots`. Inside a read, every source of a name is checked again at the end of the read. The computation ships with the engine, `@charcuterie/logic/agent`, so a page without a bridge does not pay for it.
- **`useAgentEntry`** returns the entry's node. **`AgentPlaceScope`** takes it as `owner`, and it takes `getLabel` in place of `label` for a place named from the DOM.
- **The engine keeps an owned place under its owner's privacy.** An owner that is hidden, read-denied, or unreadable takes everything under its places with it. An owner whose value no output shows withholds its places' names (`isPlaceWithheld`), and no entry under them says whether its place is shown. This covers an owner that is secret, whose value is a hidden choice, or whose value could not be read.

Outside a provider, none of this runs. Measured on the agent benchmark's settings screen, which uses `Tabs` and `Accordion`, the seam adds 1,247 bytes gzip to an app that never opts in.
