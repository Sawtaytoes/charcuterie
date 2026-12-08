---
"@charcuterie/ui": minor
"@charcuterie/logic": minor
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
    Inside a provider, the table calls `getRowLabel` while it renders, so one that throws
    breaks the table, as a `renderCell` that throws does.
  - Outside a provider, none of the four renders a row scope, and `DataTable` never calls
    `getRowLabel`. Each list reads one more React context.
  - A row's name is author text, like a `label` prop: every control in the row repeats it
    to the agent. Return text the row already shows, never a secret or text you hide from
    agents. Two rows with the same name are ambiguous.
  - Each list checks its rows' names, as a place's label is checked. A name that spells
    private text a control's name left out in the same read is left out of `row`, and the
    row's entries say `isRowWithheld: true`. The check does not search the rest of the
    page, so a row name must still never be private text. A row checkbox named by its
    own visible label keeps that name, as before.
- `@charcuterie/logic`: `AgentRowScope` and `AgentRowDescriptor` take a new optional
  `isLabelChecked`. With it, a row name that spells private text a control's name left
  out in the same read is withheld as a place's label is, and the snapshot entry gets a
  new optional `isRowWithheld: true`. `canRead` still sees the page's own name. A row
  without the flag reads as in 3.0.0; the next major checks every row.
- `@charcuterie/logic`: `AgentRowScope` now brings its work through the provider, as
  `AgentOwnedPlaceScope` does. Outside a provider, it reads one context and renders its
  children. Inside one, it registers the row as before. A page with no provider therefore
  loads none of the row's registration code. `useAgentRegistry` moved to a module of its
  own, so a component can ask whether a provider is there without loading the provider.
  Its type and `AgentRowScope`'s return type are unchanged. As with
  `AgentOwnedPlaceScope`, adding or removing a provider above a mounted `AgentRowScope`
  now remounts its children. The four lists wrap each row in one inside a provider, so
  adding or removing a provider above a mounted list remounts every row, with its focus
  and cell state. Render the provider from the first render.
