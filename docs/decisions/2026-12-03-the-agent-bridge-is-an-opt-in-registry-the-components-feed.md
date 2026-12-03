# The agent bridge is an opt-in registry the components feed, over the state kinds' own commands

- **Status:** Proposed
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
   never reaches `react`.
2. **The cores do not change.** No core gains a member, and the store seam keeps its three. The
   hooks also return their core's `getState`, which is additive.
3. **Opt-in, and free when unused.** Nothing registers until the app renders
   `AgentRegistryProvider`. Without it, a component's `useAgentEntry` call reads a `null`
   context and returns. Registration runs in an effect, so Satori and server renders never
   register. slatecast pays nothing.
4. **Components feed the registry, one call each.** A component registers its label, its
   element, its choices, and its kind. The kind supplies the verbs: one small set for every
   kind (`setValue`, `clear`, `setChecked`, `toggle`, `add`, `remove`, `open`, `close`,
   `press`, `expect`, and, by opt-in, `transitionTo` and `reset`). `RovingFocus` gets no entry.
   `Status` is read only by default.
5. **The value is the intent.** A picker's value is `selectedValue ?? pendingValue`, and its
   choices come from its data when it has data. So a closed `Picker` is read and set without
   opening. Closed `Tabs` panels and `Accordion` sections stay mounted, so they are in the
   snapshot, and `query` never changes the page.
6. **`act` validates every mounted target before the first step runs**, and reports every
   failing step at once. Earlier steps stay applied after a failure in the middle, with **no
   rollback**. A `set` whose value did not take fails its step, so a save step can go last.
7. **Labels** are the component's string label, or else its accessible name. A place path such
   as `"Email > Deploy failures"` picks between look-alikes. A name that fits two entries fails,
   **even when one fits exactly**.
8. **Permissions.** `allow` is policy; a separate `askPerson` answers confirmations. The marks
   are `data-agent-confirm`, `data-agent-hidden`, and `data-agent-secret`, and they resolve
   through DOM ancestors, then the portal owner chain. A `Button` with `intent="danger"` needs a
   person. Password, one-time-code, and card fields are secret without a mark. Secrets are
   redacted in the engine, before any transport.
9. **Posture: allow by default, inside the opt-in.** A transport whose agent the app did not
   write (WebMCP and the MCP server) requires `allow`.
10. **Transports, in this order:** an in-page object that the app exposes explicitly, a
    Playwright helper, WebMCP (experimental), and an MCP server that drives its own headless
    browser.
11. **Wire field names follow the `is`/`has` rule:** `isDisabled`, `isShown`, `isOk`.

## Context

An agent drives a Charcuterie app today through browser tools: it reads the accessibility tree,
then clicks and types, one call at a time. Vercel Labs' UI SDK added an agent bridge to its
components and measured one settings task at 17 tool calls and about 290K tokens with browser
tools, against 2 calls and about 22K tokens through the bridge. The same UI SDK screen driven by
browser tools cost as much as the other libraries, so the gain comes from the bridge.

Charcuterie fits that idea well. Its state kinds have fixed command sets
([five kinds](2026-07-29-five-state-kinds.md)). Its hooks are uncontrolled, so a command is the
only way to push a value ([uncontrolled hooks](2026-07-29-logic-hooks-are-uncontrolled.md)).
Every component already has a tested accessible name (`expectAgentDrivable`).

## Why

**A registry the components feed, not the cores.** A core holds values, not words: it has no
label, no element, and no text for its choices. Registration in the cores would put a DOM-shaped
concept into `logic/core`, which must stay free of the DOM for Satori. The entry is also a
component, not one kind: `Tabs` composes a `SinglePicker` and a `RovingFocus`, and an agent
should see one tab bar.

**A provider, not a global.** A global registry, as the UI SDK uses, makes every app pay for
bookkeeping whether or not an agent ever connects. It also leaks state across tests. A provider
makes the opt-in visible in the app's code and scopes each test.

**No cancel hook.** The UI SDK lets a change callback cancel. Ours would change six cores'
`onChange` signatures, their reference models, and the conformance suite, and it would turn an
observer into a gate. `allow` refuses before anything changes, and a revert inside `onChange`
fails the step through the read-back.

**No rollback.** A change has already reached the app, and the app may already have sent a
request. Some verbs have no inverse. Validation-first prevents the common failure instead.

**Two permission callbacks.** The UI SDK's own docs warn that an `allow` which returns `true`
without reading `step.confirm` answers yes for the person. With `askPerson` apart from `allow`,
that mistake cannot be written.

**Allow by default, inside an opt-in.** With deny by default, every app would write
`allow: () => true` on its first day, which hides the one decision that matters. The fail-closed
rules (marks, danger, secrets, and a required `allow` for outside agents) hold no matter what
`allow` returns.

**Alternatives rejected:** a separate `@charcuterie/agent` package (it would version apart from
the kinds it reads); the seam in `logic`'s main entry (a subpath keeps the `sourceRules` graph
exact); an `agent` option on each hook (the entry is the component); remembered off-page
entries (our closed tabs never leave the page); and a step that opens a list to read its items
(our pickers' choices are data).

## Evidence

- The design: [the agent bridge design](../2026-12-03-agent-bridge-design.md), with its delivery
  plan and its open questions for the owner.
- UI SDK agent docs, <https://ui-sdk.dev/docs/agents>, read from `@ui-sdk/core`
  0.1.0-beta.23 (`docs/agents.md`, `skills/ui-sdk/references/agent-ready.md`), and its pull
  request 1106, <https://github.com/vercel-labs/ui/pull/1106>.
- `PanelTabs.tsx` and `AccordionSection.tsx` render closed panels with `hidden` rather than
  unmounting them. `Picker` and `Listbox` take their choices as `options`, with `textValue` for
  rich labels.
- WebMCP is a Community Group draft whose entry point moved from `navigator.modelContext` to
  `document.modelContext`: <https://webmachinelearning.github.io/webmcp/>.

This record moves to **Accepted** after an independent review of the design. The owner's
answers to the design's open questions may change items 8, 9, and 10 before then.
