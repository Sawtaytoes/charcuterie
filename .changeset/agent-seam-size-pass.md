---
"@charcuterie/logic": minor
"@charcuterie/ui": patch
---

The agent bridge's seam costs a page that renders no `AgentRegistryProvider` 1,014 bytes gzip
instead of 1,724, measured on the agent benchmark's settings screen.

- `@charcuterie/logic/agent/react`: the provider now brings the live descriptor, the node
  bookkeeping, the owned place scope, and the element maps, so a page without one never loads
  them. New `useBuiltAgentEntry` and `useBuiltAgentEntryNode` take a function that returns
  the descriptor, which only a provider calls. `useAgentEntry` and `useAgentEntryNode` keep
  their signatures and never call their descriptor. New `trackAgentElement` and
  `requireAgentElement` hold an element a component renders by ref, inside a provider. Each
  ref callback releases only its own attachment, on React's call with `null`, and returns no
  cleanup. `AgentOwnedPlaceScope`
  remounts its children when a provider is added or removed above it. A server render inside
  a provider no longer throws in development: an entry's node is no longer kept on its ref,
  which React's development server renderer seals.
- `@charcuterie/logic/agent`: a control that cannot be named keeps each name source as its own
  hidden piece, so a value that repeats one `aria-labelledby` target, or an overridden
  `aria-label`, is withheld. A secret entry and a masked place keep the hidden text inside
  their elements, so a value elsewhere that spells it is withheld. That covers a masked place
  with no entry under it, and hidden text under a descendant with its own `aria-label`.
- `@charcuterie/ui`: `Tabs`, `Accordion`, `RadioGroup`, and `SegmentedControl` build their agent
  descriptors only inside a provider, and use the seam's element tracking. `src/agentNames.ts`
  still exports `trackAgentElement` and `requireAgentElement`, with their 4.32.0 signatures,
  working with no provider, and sharing one element store with the stock controls through
  the new `attachAgentElement` and `findAgentElement`.
