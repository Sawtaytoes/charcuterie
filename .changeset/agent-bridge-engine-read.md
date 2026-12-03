---
"@charcuterie/logic": minor
---

Adds `@charcuterie/logic/agent`, the read half of the agent bridge's engine. `createAgentRegistry` holds what a page offers an agent, and `createAgentBridge` reads it through `snapshot` and `query`. Neither can change a page.

- Every output goes through one projection. An entry in a `data-agent-hidden` region, or one that `canRead` refuses, never appears, not even in a diagnostic. A filled secret's value reads `"[redacted]"`, a secret's error and description text never leave the page, and a value that is a hidden choice is withheld. `canRead` decides from the page's own names, and the engine never rewrites its own strings. A `read` must return its kind's wire shape, and a place path or an ambiguity message that joins safe names into a secret is withheld (`isPlaceWithheld: true`).
- A field is secret when it is marked `data-agent-secret`, when it is a password field, or when any `autocomplete` token is a password, a one-time code, or a `cc-` value.
- `query` matches only what `snapshot` would show, and no diagnostic quotes the agent's own text. A name that holds a secret or hidden text is withheld (`isNameWithheld: true`), a secret's error is read through `getHasError`, and a callback that throws never puts its message in an output (`hasReadFailure: true`).
- The entry reaches no package, and no other entry imports it, so today's bundles are unchanged.

No component registers yet. The React seam and the components' registrations arrive in a later release.
