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
- `@charcuterie/logic/agent`, a privacy tightening that changes output: DOM-derived agent text,
  an entry's name, a choice's label, a place's label, a description, and an error, comes only
  from the registering component's own sources, by element identity. They are the element's
  own content, `aria-label`, and `alt`, its `<label>` elements, the label, description, and
  error parts its component tracks, and, for a composite, each choice's own member element.
  Any other `aria-labelledby` target withholds a whole name, choice, or place: a name is `""`
  with `isNameWithheld: true`, a choice is hidden, and a place has no label and sets
  `isPlaceWithheld` or `isPlacePartlyWithheld`. A description or an error is the tracked
  part's own rendered text, and its naming attributes are ignored.
  Markup that named a control only through an external `aria-labelledby`, which phase 4 read,
  no longer gives the agent a name; the agent uses the ref and the place. An own `<label>` or
  part outside the control under `data-agent-secret` or `data-agent-hidden`, or inside a
  masked place, that the control is not under too, withholds the string the same way; masks
  are applied at final projection, so a place a later owner masks never makes a read retry.
  A tracked description or error is the part's own rendered text, judged from its control:
  no `aria-labelledby` or `aria-label` on it is followed, and a part marked secret, or marked
  text inside one, is left out. Text inside the element keeps phase 4's rules, leaving
  out text under `data-agent-secret`. Private text a read leaves out, and all of a secret
  entry's description and error, a composite's included, is withheld wherever else the page
  spells it: in a value, a choice's value or label, a description, an error, a place label, a
  computed name, or a joined place path. This echo check is a backstop. Plain text a name
  declined to borrow blanks nothing. `aria-describedby` is not read for output.
  `canRead` still sees the page's full names, borrowed and private text included, for owners
  and leaves, for the entry's `label` and for each place, even when the output form is empty.
  Each callback runs once a read, whatever order a page mounts in. A name that is all the element's own visible `<label>` text counts as its
  author's label, so a short secret typed elsewhere no longer blanks it. A `readAgentMark`
  answer, such as `inert`, is checked again when the read ends.
