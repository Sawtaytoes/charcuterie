---
"@charcuterie/ui": minor
"@charcuterie/logic": patch
---

The agent bridge reads the rows of `DataTable`, `GroupedList`, `Board`, and `ReorderList`
(phase 5d). Nothing acts yet.

- `@charcuterie/ui`: inside an `AgentRegistryProvider`, each of these four lists makes
  every row an `AgentRowScope`. Every control in a row then carries `row`, the row's name,
  so an agent can tell ten "Remove" buttons apart. The row's key is the item's key, so a
  row whose key changes is a new row, and its controls get new refs.
  - `GroupedList` and `ReorderList` name a row by its item's `label`. `Board` names a card
    by its `title`.
  - `DataTable` takes a new optional `getRowLabel` prop. Without it, the table uses
    `selection.getRowLabel`. A table with neither gives each row a key and no name.
  - Outside a provider, none of the four renders a row scope, and `DataTable` never calls
    `getRowLabel`. Each list reads one more React context.
  - A row's name is author text, like a `label` prop: every control in the row repeats it
    to the agent. Return text the row already shows, never a secret or text you hide from
    agents. Two rows with the same name are ambiguous.
- `@charcuterie/logic`: `AgentRowScope` now brings its work through the provider, as
  `AgentOwnedPlaceScope` does. Outside a provider, it reads one context and renders its
  children. Inside one, it registers the row as before. A page with no provider therefore
  loads none of the row's registration code. `useAgentRegistry` moved to a module of its
  own, so a component can ask whether a provider is there without loading the provider.
  Neither change alters a type.
