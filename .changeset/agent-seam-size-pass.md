---
"@charcuterie/logic": minor
"@charcuterie/ui": patch
---

The agent bridge's seam costs a page that renders no `AgentRegistryProvider` 1,018 bytes gzip
instead of 1,724, measured on the agent benchmark's settings screen.

- `@charcuterie/logic/agent/react`: the provider now brings the live descriptor, the node
  bookkeeping, the owned place scope, and the element maps, so a page without one never loads
  them. `useAgentEntry` and `useAgentEntryNode` also take a function that returns the
  descriptor, which only a provider calls. New `trackAgentElement` and `requireAgentElement`
  hold an element a component renders by ref, inside a provider. `AgentOwnedPlaceScope`
  remounts its children when a provider is added or removed above it.
- `@charcuterie/logic/agent`: a control that cannot be named keeps each name source as its own
  hidden piece, so a value that repeats one `aria-labelledby` target, or an overridden
  `aria-label`, is withheld. A secret entry and a masked place keep the hidden text inside
  their elements, so a value elsewhere that spells it is withheld.
- `@charcuterie/ui`: `Tabs`, `Accordion`, `RadioGroup`, and `SegmentedControl` build their agent
  descriptors only inside a provider, and use the seam's element tracking.
