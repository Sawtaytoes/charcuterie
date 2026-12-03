---
"@charcuterie/logic": minor
---

Adds `@charcuterie/logic/agent/react`, the agent bridge's React seam. `AgentRegistryProvider` is the opt-in: below it, `useAgentEntry` registers what a component offers an agent, and `AgentPlaceScope`, `AgentRowScope`, `AgentCompositeScope`, and `AgentRegion` give each entry its place, its row, its one identity, and its marks. `getIsAgentChange()` lets an app's `onChange` tell an agent's change from a person's.

- Outside the provider, every piece is a no-op, and a server render registers nothing.
- The seam reaches `react` alone, and not the engine: an app can render the provider from the first paint and load `@charcuterie/logic/agent` only when an agent connects.
- The React kind hooks (`useVisibility`, `useVisibilityGroup`, `useSinglePicker`, `useMultiplePicker`, `useRovingFocus`, and `useStatus`) also return their core's `getState`, which reads a command's result before React re-renders. The Preact hooks are unchanged.
- The registry gains `createNode` and `registerRegion`, so a child can name its parent before the parent registers.

No `@charcuterie/ui` component registers yet.
