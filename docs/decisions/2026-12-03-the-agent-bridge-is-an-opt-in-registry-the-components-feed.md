# The agent bridge is an opt-in registry the components feed, through their own commit paths

- **Status:** Accepted
- **Date:** 2026-12-03
- **Type:** Architecture
- **Supersedes:** —
- **Superseded by:** —

## Decision

Charcuterie will give AI agents a structured way to read and operate a page: an **agent
bridge**. The full design is
[the agent bridge design](../2026-12-03-agent-bridge-design.md). This record fixes the parts
that later pull requests must not reopen without a new record:

1. **Placement.** The engine is `@charcuterie/logic/agent` and reaches nothing. The registry
   seam is `@charcuterie/logic/agent/react` (later `…/agent/preact`) and reaches only its
   framework. `ui` imports only the seam. `tokens ← logic ← ui` stands, and `logic/preact`
   never reaches `react`. Each new subpath joins `optimizeDeps.include` in the pull request that
   adds it.
2. **The cores do not change.** No core gains a member, and the store seam keeps its three. The
   React hooks also return their core's `getState`. The Preact hooks get it only in a later
   phase, with slatecast measured before and after.
3. **Opt-in, and free when unused.** Nothing registers until the app renders
   `AgentRegistryProvider`. Registration runs in an effect, so Satori and server renders never
   register. Byte costs stay provisional until the pull requests that measure them.
4. **Each component registers once, with an authoritative read and its own commit path.** A
   component-owned value (`Tabs`, `RadioGroup`, `SegmentedControl`, `Accordion`) is read from
   its core, as the component renders it. A caller-owned value (`Picker`, `CatalogPicker`, and
   overlay visibility) is read from the caller's latest prop. A DOM-owned value is read from the
   element. A change runs the handler a person's action runs, and a caller-owned change counts
   only when the caller passes the new value back, and the assembled `Picker` shows only the
   accepted value, on its trigger and in its reopened list. `Listbox` and `Combobox` used
   directly register no value entry. A composite registers **one** descriptor, and its parts
   contribute.
5. **One verb set for every kind.** `RovingFocus` gets no entry. `Status` is read only by
   default, and it serves as a completion signal.
6. **`act` has two stages of checks.** Static checks cover every step before any step runs, and
   report every failure at once. State checks (availability, legality, marks, and identity) run
   on each step right before its commit, and again after any wait for approval. Each step binds
   to a ref and canonical arguments. A deferred step binds to the instance that an earlier
   step's **declared reveal edge** opened. Every target inside a place with a subject, deferred
   or direct, binds to that subject, and approval binds to it too. The effective read and write
   authorization, including a live production session, is rechecked at the commit of every step
   and every reveal. A full-document navigation must be the last step. The engine reports it as
   `scheduled` before it navigates, and the transport reports `navigated` only after it sees the
   navigation begin.
7. **Outcomes are completed, pending, failed, scheduled, or navigated.** A pending step stops the call.
   A press can declare an observed completion condition, and durable success comes only from
   one tied to real persistence. There is **no
   rollback**; a failed step reports the changes it applied.
8. **Identity.** Labels are a string label prop or the accessible name, built after hidden text
   is removed. Each overlay keeps its naming contract. Rows are explicit scopes with stable keys
   and an opt-in label source. A ref carries a per-document generation and is never reused. A name that fits two entries fails, **even when one fits exactly**.
9. **Permissions.** `allow` is write policy, `canRead` is read policy, and `askPerson` answers
   confirmations. The marks are `data-agent-confirm`, `data-agent-hidden`, and
   `data-agent-secret`. Item types gain an `agent` field, so a choice carries its policy; a
   choice without one is reached only on the rendered, checked path. Choice policy covers the
   current value, changes, and diagnostics too. A reveal runs the same policy as a direct step.
   A write cannot target an entry that read policy denies. A `Button` with `intent="danger"` needs a person.
10. **One output projection** builds every output. It drops hidden text, discloses app-owned
    free text only for fields that are not secret, and builds its own diagnostics from structured
    templates. Scrubbing secret values is a backstop, not the rule.
11. **Posture.** Writes by the app's own agent are allowed by default inside the opt-in. Every
    exposed transport has its own read **and** write scope, composed with the app's policy, so it
    can narrow and never widen.
12. **Transports, in this order:** an in-page object for development and test builds only, a
    Playwright helper over it, WebMCP (experimental, scope required), and an MCP server that
    drives its own headless browser. In production, the object exists only in a session the app's
    server marks as an agent session, and every call carries a per-session capability that the
    server issues, scopes, expires, and revokes.
13. **Wire field names follow the `is`/`has` rule:** `isDisabled`, `isShown`, `isOk`.

## Context

An agent drives a Charcuterie app today through browser tools: it reads the accessibility tree,
then clicks and types, one call at a time. Vercel Labs' UI SDK added an agent bridge to its
components and measured one settings task at 17 tool calls and about 290K tokens with browser
tools, against 2 calls and about 22K tokens through the bridge. The same UI SDK screen driven by
browser tools cost as much as the other libraries, so the gain comes from the bridge.

Charcuterie's state kinds have fixed command sets ([five kinds](2026-07-29-five-state-kinds.md)),
its closed tabs and sections stay mounted, and every component has a tested accessible name. But
a core is not always the source of truth: `Picker` renders from its caller's `value`, `Listbox`'s
core is only a seed, and `Combobox` keeps its selection in React state.

The first draft of this record said that a picker's value is always its core's intent. Review
round 1 showed that this lets a closed `Picker` report success while the app keeps the old value.
Item 4 replaces that rule before the record was ever accepted.

## Why

**A registry the components feed, not the cores.** A core holds values, not words, and for a
caller-owned component it does not hold the value at all. The entry is also a component, not one
kind: `Tabs` composes two kinds, and a `Picker` composes three components.

**The component's own commit path.** Calling a core around a component would skip the caller's
callback, or leave a seed core out of step with what the trigger shows. Reusing the handler a
person's action runs means the app sees the same callbacks in the same order.

**A provider, not a global.** A global registry makes every app pay for bookkeeping whether or
not an agent ever connects, and it leaks state across tests.

**No cancel hook.** It would change six cores' `onChange` signatures and turn an observer into a
gate. `allow` refuses up front, and a caller that does not accept a change fails the read-back.

**No rollback.** A change has already reached the app, and some verbs have no inverse.

**State checks right before the commit.** Earlier steps and a person's approval take time. An
entry can be disabled, made `inert` by a stacked overlay, or replaced in that time, so a check
made before the call began proves nothing about the moment of the commit.

**Reads are scoped too.** `snapshot` and `query` disclose values, choices, and row text, so a
transport that gates only writes still leaks.

**An allowlist for free text.** A scrubber cannot find a short PIN, or an earlier value that an
error still holds after the field changed. Not disclosing a secret field's free text at all has
no such gap.

**Policy before mutation.** `act` lands only after write policy, so no build of the library can
commit a step that policy has not checked.

**Alternatives rejected:** a separate `@charcuterie/agent` package (it would version apart from
the kinds it reads); the seam in `logic`'s main entry (a subpath keeps the `sourceRules` graph
exact); an `agent` option on each hook (the entry is the component); remembered off-page entries
(our closed tabs never leave the page); a step that opens a list to read its items; truncated
row text as row identity (it can collide or change); and one `allow` for both policy and
confirmation (it can answer for the person).

## Evidence

- The design: [the agent bridge design](../2026-12-03-agent-bridge-design.md), with its delivery
  plan, its open questions for the owner, and its changes after review rounds 1 and 2.
- `Listbox.tsx` creates `useSinglePicker` with no `onChange`, and its `chooseValue` calls
  `picker.select`, `onSelect`, and `onDismiss` in that order. `Picker.tsx` renders the trigger
  from its `value` prop. `Combobox.tsx` keeps `selected` in `useState`.
- `PanelTabs.tsx` and `AccordionSection.tsx` render closed panels with `hidden` rather than
  unmounting them. `OverlayPanel.tsx` sets `inert` on every overlay panel but the top one.
- `Menu.tsx`'s `MenuItem` has no policy field, and `MenuAction.tsx` forwards no item attributes.
- `Listbox.tsx` renders each option's `isSelected` from its seed core, which `chooseValue`
  changes before it calls `onSelect`.
- `DataTable.tsx` has `getRowKey` on every table, but `getRowLabel` only inside `selection`.
- `statusMachines.ts`' `asyncTransitions` allows `idle → loading → success`, so status legality
  must be checked against the state at each step, not against the state when the call began.
- UI SDK agent docs, <https://ui-sdk.dev/docs/agents>, read from `@ui-sdk/core`
  0.1.0-beta.23, and its pull request 1106, <https://github.com/vercel-labs/ui/pull/1106>.
- WebMCP draft: <https://webmachinelearning.github.io/webmcp/>.

Independent design review: round 1 (rework) at `87ac115`, round 2 (rework) at `42070e4`, and
round 3 (approve with changes) at `ba4504e`, each by an independent Codex GPT-6.2 Sol agent. The
round 3 changes are in the design.

Until the owner answers the design's open questions, the bridge uses the design's recommended
defaults. An answer that changes a default supersedes this record with a new one.
