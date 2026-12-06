---
"@charcuterie/logic": minor
"@charcuterie/ui": minor
---

The agent bridge reads the DOM-owned controls (phase 5b). Nothing acts yet.

- `@charcuterie/ui`: under an `AgentRegistryProvider`, `Button` and `IconButton` register as
  `button`, `Checkbox` and `Switch` as `checkbox`, `Slider` as `number`, `Field` around a
  native text or number control as `text` or `number`, and `TextLink`, `ButtonLink`,
  `UnstyledLink`, and a routed `Tabs`'s tabs as `link`. Each entry reads its element when an
  agent reads, with hidden text removed from its name. `Field`'s and `Checkbox`'s description
  and `Field`'s error are read from the elements they render; a secret field reports only that
  it has an error. Outside a provider, each control does no more than before, plus one seam
  hook, and its caller's `ref` is passed through unchanged. A router link from
  `RouterLinkProvider` must pass `ref` to its `<a>`, or its entry is withheld. `Button.tsx`
  also exports `useButtonElement`, which `IconButton` renders through. Every published type is
  unchanged.
- `@charcuterie/logic/agent/react`: new `useAgentControl` and `useBuiltAgentControl` register a
  control whose element holds its value, and return the ref to put on it.
  `trackAgentControlPart` holds a control's description or error element, and
  `toNativeAgentControlKind` tells a native text or number control from a React element. The
  code that reads the element arrives with the provider, so a page without one loads none of
  it.
