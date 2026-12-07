---
"@charcuterie/logic": minor
"@charcuterie/ui": minor
---

The agent bridge reads `Picker` and `CatalogPicker` (phase 5c). Nothing acts yet.

- `@charcuterie/ui`: under an `AgentRegistryProvider`, each picker is one `singlePicker`
  entry, owned by its caller, with component `Picker` or `CatalogPicker`. It is anchored on
  the trigger and named by its `label` prop. The trigger's own name, `"<label>: <chosen>"`,
  says the chosen value, so it never names the entry. The value is the caller's `value` prop,
  or `null` when no member matches it. While the panel is open, each member it renders is a
  choice, named by its own element: an option's name in `Picker`, and a row's label,
  description, and group in `CatalogPicker`. While the panel is closed, or when it does not
  render the chosen member, the chosen choice is named by the text the trigger shows, read as
  a choice, never as a name. A chosen member whose text is all hidden is a hidden choice, and
  the value is withheld. The portaled panel anchors its own part: under `data-agent-hidden` it
  gives no choices, and under `data-agent-secret` it makes the whole entry secret. Outside a
  provider, a picker calls one seam hook and builds nothing; its trigger keeps the ref it had
  before. `Button.tsx` also exports `renderButtonElement`, the same `<button>` with no hook.
  `CatalogPickerPanel` takes an optional `trackChoice`, and `CatalogPickerOption` takes an
  optional `ref`.
- `@charcuterie/ui`, a fix for people: inside `Picker`, the list shows the accepted value.
  The selected option, and the option the list opens on, come from the picker's `value`
  prop. So when a parent ignores a choice, the reopened list no longer shows that choice as
  selected. A standalone `Listbox` keeps its behavior.
- `@charcuterie/logic/agent/react`: new `readAgentMark(element, selectors)` says whether an
  element renders under a selector in the composed tree, as the engine's own mark checks read.
  It is for a composite whose part sits outside its anchor, such as a portaled panel. Call it
  only from a descriptor callback. Until a bridge exists it returns `true`.
