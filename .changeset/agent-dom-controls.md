---
"@charcuterie/logic": minor
"@charcuterie/ui": minor
---

The agent bridge reads the DOM-owned controls (phase 5b). Nothing acts yet.

- `@charcuterie/ui`: under an `AgentRegistryProvider`, `Button` and `IconButton` register as
  `button`, `Checkbox` and `Switch` as `checkbox`, `Slider` as `number`, `Field` around a
  native text or number control as `text` or `number`, by the type its clone renders as the
  browser reads it (ASCII case folding, and an unknown type is `text`), and
  `TextLink`, `ButtonLink`, `UnstyledLink`, and a routed `Tabs`'s tabs as `link`. Each entry
  reads its element when an agent reads. Its name is the element's accessible name as the page
  shows it, with hidden text removed, so a hidden `Field` label names nothing. A control inside
  `inert`, across shadow roots too, offers no verbs. `Field`'s and `Checkbox`'s description and
  `Field`'s error are read from the elements they render; a secret field reports only that it
  has an error. `Picker`'s and `CatalogPicker`'s triggers register nothing until their own
  entries arrive, since their names say the chosen value. Outside a provider, each control does
  no more than before, plus one seam hook: its caller's `ref` is passed through unchanged, and
  an injected router link gets exactly the props it got before, with a `ref` only when one was
  given. Inside a provider, a router link from `RouterLinkProvider` must pass `ref` to its
  `<a>`, or its entry is withheld. `Button.tsx` also exports `useButtonElement`, which
  `IconButton` and the picker triggers render through. Every published type is unchanged.
- `@charcuterie/logic/agent/react`: new `useAgentControl`, `useBuiltAgentControl`, and
  `useNativeAgentControl` register a control whose element holds its value, and return the ref
  to put on it; a `null` kind registers nothing. `trackAgentControlPart` holds a control's
  description, error, or label element; `AgentControlPart` adds `label`, the label a component
  renders for its control, which `Slider`, `Switch`, and `Field` pass. The code that reads the element arrives with the provider, so a
  page without one loads none of it.
- `@charcuterie/logic/agent`: a name's sources are its own or borrowed, by element identity.
  Its own content, `aria-label`, `<label>` elements, and label parts are its own, and keep
  phase 4's rules, leaving out text under `data-agent-secret`. Every other `aria-labelledby`
  target is borrowed. When a leaf entry's name borrows text from under `data-agent-secret`, a
  secret or hidden entry's element or parts, a masked place, or another entry's element, the
  whole name is withheld: `label` is `""` and `isNameWithheld` is `true`. An owner's name
  borrows nothing, so each of its callbacks runs once a read, and a page is read once whatever
  order it mounts in. Each source's exposure and privacy are sampled under separate keys, so
  overlapping sources no longer fail a read. `canRead` sees the page's own names, for the
  entry's `label` and for each place. A name that is all the element's own visible `<label>`
  text counts as its author's label, so a short secret typed elsewhere no longer blanks it. A
  `readAgentMark` answer, such as `inert`, is checked again when the read ends.
