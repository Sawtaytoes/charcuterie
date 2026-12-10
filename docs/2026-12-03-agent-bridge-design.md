# The agent bridge — operating a Charcuterie page through component state

**Date:** 2026-12-03
**Status:** **Design only.** No code, no subpath, and no placeholder export. This document and
[its decision record](decisions/2026-12-03-the-agent-bridge-is-an-opt-in-registry-the-components-feed.md)
are the deliverable. The decision is **Accepted**: the independent design review passed in
round 3. Code comes in the small pull requests listed under
[Delivery](#delivery-small-pull-requests-each-shippable).
**Revised** after three review rounds; see [what changed](#what-changed-after-review-round-1).

## The goal, in one paragraph

An AI agent drives a Charcuterie app today the way it drives any web page. It reads the
accessibility tree with browser tools, then clicks and types, one tool call at a time. The
**agent bridge** gives that agent a second way in. The agent reads one compact list of the
page's components and their state, and it changes the page with a short list of steps in one
call. Every change goes through the same commit path a person's click uses, so the app sees
the same callbacks in the same order.

The idea comes from Vercel Labs' UI SDK, whose bridge cut one settings task from 17 tool calls
and about 290K tokens to 2 calls and about 22K tokens. Its own screen cost as much as the
other libraries when it was driven by browser tools, so the saving comes from the bridge, not
from the components. This design adapts that bridge to Charcuterie's model. It copies no code.

## What we learned from the UI SDK

The UI SDK is Apache 2.0 and in beta. The design below is read from its published agent docs
(`docs/agents.md` and `skills/ui-sdk/references/agent-ready.md` in `@ui-sdk/core`
0.1.0-beta.23) and from its pull request 1106.

| UI SDK idea | What this design does with it |
| --- | --- |
| `createAgent()` before render; each component registers | **Kept, with a split.** A tiny registry collects entries. The engine that reads them loads separately, and it can load late. |
| `snapshot()` gives one entry per component: `ref`, `component`, `label`, `value`, `actions` | **Kept.** Field names follow our `is`/`has` rule, so `disabled` becomes `isDisabled`. |
| `query()`; `query({ closed: true })` opens closed tabs to read them | **Kept, and simpler.** Our closed tab panels and accordion sections stay mounted, so reading them opens nothing. |
| `act({ steps })` addressed by label | **Kept.** The verbs are one small set for every kind. |
| PR 1106: shape-check every step first; a value that does not take fails its step; steps reach closed places; label paths such as `Email > Deploy failures`; `act` listed first | **Kept, and split into two stages.** Static checks cover every step before any step runs. State checks run again on each step right before it runs. |
| `allow(step)`, which may return a Promise | **Kept.** A separate `askPerson` callback answers confirmations, so an `allow` that returns `true` cannot answer for the person. |
| `data-agent-confirm`, `data-agent-hidden`, `data-agent-secret` | **Kept, with the same names.** Item types also get an `agent` field, so a choice that is not rendered can still carry its policy. |
| Change callbacks get `source: "agent"` and can cancel | **Changed.** Our `onChange` observes; it does not gate. The app refuses in `allow`, or it does not accept the change, and the read-back then fails the step. |
| Tools for your own agent; `registerTools` for WebMCP | **Kept**, plus an in-page object and a Playwright helper. Every exposed transport scopes reads as well as writes. |

Three UI SDK parts are **not** adopted, and each one is rejected below: remembered off-page
components, a cancel hook in change callbacks, and a step that opens a list to read its items.

## Why Charcuterie fits

**Every interactive state is one of a few kinds with a fixed command set.** So the bridge needs
one adapter per kind for its verbs and value types, not one per component.

**Every component already has an accessible name, as a tested property.**
`expectAgentDrivable` requires that `getByRole(role, { name })` finds exactly one element in
every story. The bridge's label comes from the same name, so a name that works in Playwright
works here.

**Closed tabs and sections stay mounted.** `PanelTabs` and `AccordionSection` render a closed
panel with `hidden` and do not unmount it. Their controls stay registered and current, so the
bridge reads a whole settings screen without opening anything.

**What does not come free.** A core holds values, not words. It has no label, no element, and
no text for its choices, and it is not always the source of truth. `Picker` renders from its
caller's `value` prop. `Listbox` uses its own picker core only as a seed and reports the choice
through `onSelect`. `Combobox` keeps its selection in React state and, in attached mode, hands
the value to its caller. So each component makes **one registration call**. That call says its
label, its element, its choices, **where its value is read from**, and **which existing handler
commits a change**.

## 1. Package placement and dependency direction

### The three pieces

| Piece | Where | What it holds | Reaches |
| --- | --- | --- | --- |
| **Registry seam** | `@charcuterie/logic/agent/react` (new subpath; later `…/agent/preact`) | `AgentRegistryProvider`, `useAgentEntry(descriptor)`, the composite and row scopes, `getIsAgentChange()` | `react` only |
| **Engine** | `@charcuterie/logic/agent` (new subpath) | `createAgentBridge`, the kind adapters, the output projection, label matching, `snapshot`/`query`/`act`/`subscribe`, permissions, `agentTools`, `exposeAgentBridge`, `registerWebMcpTools` | nothing |
| **Component descriptors** | each `@charcuterie/ui` component | one `useAgentEntry` call, or a contribution to an enclosing composite | the seam |

A test helper for Playwright lives at `@charcuterie/logic/agent/testing`. It types `page`
structurally, like `expectAgentDrivable` types its queries, so it pulls in no Playwright.

The dependency direction stays `tokens ← logic ← ui`. The engine never imports `ui`; `ui`
imports only the seam. `sourceRules.test.ts` gains one row per subpath. The engine row reaches
nothing, and the seam row reaches `react` and nothing else.

**Each new subpath joins `optimizeDeps.include` in the same pull request that adds it**
([decision](decisions/2026-08-15-a-new-subpath-import-must-join-the-consumers-optimizedeps-list.md)).
The lists in `packages/logic/vitest.browser.config.ts` and the `packages/docs` browser configs
are inline today. The accepted
[parity decision](decisions/2026-08-15-the-optimizedeps-list-is-its-own-module-checked-by-ci.md)
requires a separate `optimizeDeps.js` module and a CI check after the suite, so the first pull
request whose browser suite imports a new subpath (phase 3) adds that wiring. The guide in phase
13 tells each consumer app to add the subpaths it imports.

### The cores do not change

No line is added to `createVisibility`, `createVisibilityGroup`, the pickers,
`createRovingFocus`, or `createStatus`. The store seam keeps its three members. The one binding
change is additive and **React only at first**: each React hook also returns its core's
`getState`, so the engine can read the live state right after a command. The Preact hooks get
the same change only in phase 12, with a slatecast measurement before and after.

### What it costs, and who pays

All byte figures below are **provisional estimates**. Each one becomes a measured number in the
pull request named beside it, and that pull request records the method.

| Consumer | Cost when the bridge is not used | Proof |
| --- | --- | --- |
| `castkit`'s slatecast (Preact, 60 KB gzip budget) | Expected **0 bytes**: it imports `logic/core` and `logic/preact`, and neither changes before phase 12 | Phase 12 measures slatecast's gzip size before and after its Preact change. |
| Satori rendering in castkit's views (no DOM) | Expected **0 bytes, no behavior**: it uses `tokens`, and registration runs in an effect, which Satori and server renders never run | Phase 3 adds a server-render test that registers nothing. |
| A React app that uses `ui` but no bridge | **The seam only**, estimated under 1 KB gzip. **Measured in phase 4: 1,724 bytes gzip after its eighth review (1,527 after the fifth, 1,247 before the first). Phase 5a's size pass brought it to 1,014 bytes gzip, after its first review's fixes. At the end of phase 5, the phases' measured increments sum to 2,297 bytes gzip, and a build with the seam replaced by one that does nothing is 468 bytes gzip smaller. That 468 is the seam's code plus what the bundler drops with it, so it is a lower bound on the bridge's cost, not its whole cost.** See "What changed when phase 5a was built" and "What changed when phase 5e was built" | Phases 4 and 5 each measure one representative `ui` consumer, the benchmark's settings screen, with and without the seam. |
| An app that opts in | **The engine**, estimated 10–15 KB gzip | Phase 9 measures it. The UI SDK's React agent entry is 18.2 KB gzip. |

The engine can load **late**. The provider holds a small registry from the first render. An
app can `import("@charcuterie/logic/agent")` only when an agent connects, and the engine reads
the entries that are already there.

### Alternatives rejected

- **A global registry with no provider**, which is what the UI SDK does. Every component would
  pay the registry's bookkeeping in every app, whether or not an agent ever connects. Tests
  would also lose isolation, because a global bridge remembers earlier tests.
- **Registration inside the cores.** A core has no label, no element, and no words for its
  values, and for caller-owned components it does not even hold the value. Registration there
  would put a DOM-shaped concept into `logic/core`, which must stay free of the DOM.
- **An `agent` option on every hook.** A component's entry is the component, not one kind.
  `Tabs` composes a `SinglePicker` and a `RovingFocus`, and the agent should see one tab bar.
- **The seam in the main `@charcuterie/logic` entry.** A subpath keeps the `sourceRules` graph
  exact, and it keeps `logic`'s main entry free of anything about agents.
- **A package of its own, such as `@charcuterie/agent`.** The engine's whole input is
  `logic`'s kinds, so it would need its own peer range against `logic` and risk a skew on
  every `logic` minor.

## 2. The registry and the snapshot entry

### What a component registers

```ts
// Sketch, not a final API.
type AgentEntryDescriptor = {
  component: string                 // "Tabs", "Picker", "Checkbox"
  kind: AgentKind
  ownership: "component" | "caller" | "dom"
  getElement: () => Element | null
  label?: string                    // a string label prop, when the component has one
  read: () => unknown               // the authoritative read; see the table below
  commit: AgentCommit               // the component's existing commit path, per verb
  getChoices?: () => readonly AgentChoice[]
  getCompletion?: () => AgentCompletion | undefined  // see "Outcomes"
  opener?: () => Element | null     // only when a real opener exists
  // plus read-only getters: the computed name, error, description, range, and status table
}

type AgentChoice = {
  value: string
  label: string
  isDisabled?: boolean
  confirm?: string                  // policy, from the item's `agent` field
  isHidden?: boolean
}
```

`useAgentEntry` registers the descriptor in an effect and releases it on unmount. It reads the
descriptor through a latest-ref, so it never re-registers when props change. A place, such as a
tab panel or an accordion section, provides a nested context, so an entry knows its **logical**
parent even when a portal moves it in the DOM. The registry holds places and rows as their own
nodes, and an entry names one as its parent. A component that is also a place, such as a dialog,
registers both.

### The authoritative read and the commit path

A step must change what the app will save, not only what a core holds. So every descriptor
names one **authoritative read** and reuses the component's **existing commit path**. The
engine never calls a core command around a component's back.

| Ownership | Components | Authoritative read | Commit path |
| --- | --- | --- | --- |
| **component** — the component owns the value and reports it through `onChange` | `Tabs` (panel bar), `RadioGroup`, `SegmentedControl`, `Accordion` | the core's state, as the component renders it (`selectedValue ?? pendingValue` for `Tabs`, which already renders that) | the component's own handler: `Tabs`' `selectTab`, which moves focus and selection together, as a click does |
| **caller** — the caller passes the value back in a prop | `Picker`, `CatalogPicker`, `Modal`, `Dialog`, `Popover`, `Menu` (visibility) | **the prop from the latest render**, which is what the trigger shows and what the app will save | the handler a person's choice runs: for `Picker`, `Listbox`'s `chooseValue`, which calls the seed core's `select`, then `onSelect`, then `onDismiss` |
| **dom** — the DOM or a `useState` owns it | `Checkbox`, `Switch`, `Field` text controls, `Slider`, `Button`, links | the element: `checked`, `value`, `aria-valuenow`, `aria-busy` | the DOM event a person makes: `click()`, or the native value setter plus an `input` event |

**A caller-owned value counts only when the caller accepts it.** After the commit, the engine
waits for the prop to change (see [Outcomes](#outcomes-completed-pending-and-failed)). A parent
that ignores `onChange` leaves the old prop, and the step fails:
`setValue on Region (c3) was not accepted by the app: it is still "europe".` So a save step after
it never runs. The same rule covers a `component`-owned value whose app keeps its own model: the
component's state is what the person sees, and the app's model is checked by the app's own
completion signal before a save counts.

**`Listbox` and `Combobox` used directly do not register a value entry.** Neither one has an
authoritative read. `Listbox` treats `selectedValue` as a seed and reports through `onSelect`.
`Combobox` keeps `selected` in React state, and in attached mode its caller owns the value, the
query, and the visibility. When they are open, their rendered options appear as `option`
entries that a `press` can choose, on the checked rendered path. When they sit inside a
composite that owns the value, such as `Picker`, they contribute to that composite instead (see
[One identity per control](#one-identity-per-control)). A later phase can give `Combobox` a
caller-owned descriptor once its caller passes the current value back.

**The assembled `Picker` must show only the accepted value, on every surface.** Today
`Listbox.chooseValue` changes its seed core before it calls `onSelect`, and each option renders
`isSelected` from that seed. So a caller that ignores the change shows the old value on the
trigger and the rejected one as selected in the reopened list. **Requirement (phase 5):** the
assembled `Picker` derives its selected option and its opening focus from the accepted `value`
prop. A standalone `Listbox` keeps its current behavior. This also fixes the mismatch for a
person, not only for an agent.

**Test plan for every caller-owned descriptor,** split by the phase that can run it. Each uses
one harness parent that accepts the change and one that ignores it.

- **Phase 5 (no `act` yet):** a person's choice through the rendered list. With the ignoring
  parent, both surfaces show the old value: the trigger, and the selected option and focus in
  the reopened list. With the accepting parent, both show the new one.
- **Phase 7 (`act`):** the same two parents through a batch. The accepting parent ends
  `completed`. The ignoring parent ends `failed`, and the later step in the batch does not run.

### The kinds and their value types

| Kind | Components | `value` | Verbs | Phase |
| --- | --- | --- | --- | --- |
| `visibility` | `Popover`, `Menu`, `Modal`, `Dialog` | `isOpen: boolean` | `close`; `open` only when a real opener exists; `toggle` likewise | 8 |
| `visibilityGroup` | `Accordion` (single) | open section label, or `null` | `open(section)`, `close(section)`, `toggle(section)` | 4 |
| `singlePicker` | `Tabs`, `SegmentedControl`, `RadioGroup` (component-owned); `Picker`, `CatalogPicker` (caller-owned) | chosen value, or `null` | `setValue(choice)`, `clear` (only where `null` is legal) | 4, 5 |
| `multiplePicker` | `Accordion` (multiple) | open section labels, in mount order | `open(section)`, `close(section)`, `toggle(section)`, `setValue(list)` | 4 |
| `status` | an app's own `useStatus`; `Toast` and `MediaTile` report theirs read only | the state name | none by default; `transitionTo(state)` and `reset` by opt-in | none |
| `text` | `Field` around an `<input>` or `<textarea>`, `SearchInput`, `MarkdownEditor` | `string` | `setValue(text)`, `clear` | 5 |
| `checkbox` | `Checkbox`, `Switch` | `isChecked: boolean` | `setChecked(boolean)`, `toggle` | 5 |
| `number` | `Slider`, `RangeSlider`, a number `Field` | `number`, or `[number, number]` | `setValue(number)`, with `min`, `max`, and `step` | 5 |
| `option` | a rendered option or menu item in an open list or menu | none | `press` | 8 |
| `button` | `Button`, `IconButton`, `CopyButton`, `BadgeButton` | none | `press` | 5 |
| `link` | `TextLink`, `ButtonLink`, `RouterLink`, a routed `Tabs` | `href` | `press` | 5 |

The Phase column names the delivery phases that build each kind's entries. The source rule
reads it to check an exemption's phase and kind, so keep it in step with the delivery list.

`expect(value)` works on every entry. It checks the authoritative read and changes nothing.

**`RovingFocus` gets no entry.** Focus is where a keyboard person is, not a value an agent sets.
It always rides with another kind. **`LinkedIds` gets no entry** either. The native `Select` is
deprecated and gets none.

**One verb set for every kind.** An agent that learns one page knows them all. The core names
(`select`, `show`) stay inside the engine.

### How Status shows its legal moves

A `status` entry carries `states`, every state in its machine, and `next`, the states legal from
the current one. Both come from the transition table, which the registering code already has.

```json
{ "ref": "k7q2m9x4b1zac12", "kind": "status", "component": "Status", "label": "Save status",
  "value": "idle", "states": ["idle", "loading", "success", "error"], "next": ["loading"],
  "actions": [] }
```

**Status is read only by default.** In this fleet a status almost always reports the world, such
as a rip bay that is `verifying` or a socket that is `reconnecting`. An app that has a status a
person may move on purpose opts in to `transitionTo` and `reset` for that entry. Static checks
test only that the target is one of `states`. Legality is a state check, made right before the
step runs, so `idle → loading → success` is a valid three-step sequence.

Status is most useful as a **completion signal**. An app that keeps its save in an
`asyncTransitions` machine and registers it lets a `press` on Save complete on `success` and fail
on `error` (see [Outcomes](#outcomes-completed-pending-and-failed)).

### The snapshot entry

```ts
type AgentSnapshotEntry = {
  ref: string                  // "k7q2m9x4b1zac7"; never reused, even after a reload
  kind: AgentKind
  component: string
  label: string
  place?: string               // "Notifications > Email", when it disambiguates or is closed
  row?: string                 // the row's label, from its row scope
  value?: unknown              // per kind; "[redacted]" for a secret
  choices?: readonly { value: string; label: string; isDisabled?: true; isValueWithheld?: true; confirm?: string }[]  // 10 or fewer; value "[redacted]" when it spells hidden text
  choiceCount?: number         // more than 10; read them with query({ within })
  states?: readonly string[]; next?: readonly string[]   // status only
  min?: number; max?: number; step?: number
  error?: string               // the control's error text; never for a secret
  hasReadFailure?: true        // a descriptor callback threw; its message is never shown
  isNameWithheld?: true        // the name held a secret or hidden text, so label is ""
  isPlaceWithheld?: true       // the path, whole, held a secret or hidden text, or every place sits
                               // below an owner whose value is unshown, so place is left out
  isPlacePartlyWithheld?: true // places below an owner whose value no output shows are left out;
                               // place keeps the ones above
  description?: string         // the control's description text; never for a secret
  hasError?: true              // a secret field's error, as a fact without its text
  isValueWithheld?: true       // the current value is a hidden choice, or spells hidden text
  confirm?: string             // the sentence a person must agree to
  isShown?: false              // in a closed tab or section
  isPending?: true             // an earlier step on it has not completed
  isDisabled?: true            // isDisabled, aria-disabled, or inside inert
  isReadOnly?: true
  isSecret?: true
  actions: readonly string[]   // empty when disabled or read only
}
```

**The `is`/`has` rule applies to the wire format.** The rule has
[no external-API carve-out](decisions/2026-07-29-is-has-rule-has-no-external-api-carve-out.md),
and a tool schema is an external API.

Choices come from the component's **data** only when its item type carries policy (see
[Choices and reveals carry policy](#choices-and-reveals-carry-policy)). Otherwise they come from
rendered members on the checked path. A rich label uses its `textValue`, which `Listbox` already
requires for type-ahead.

### Free-form controls

Some controls are not state kinds, on purpose
([decision](decisions/2026-07-31-not-every-boolean-is-a-state-kind.md)). They register with a
`dom` descriptor:

- **`button` and `link`**: `press` calls `element.click()`, which runs the same handler as a
  person's press. A submit button first runs the form's `checkValidity()`, unless the form has
  `noValidate` or the button has `formNoValidate`, as the browser does. An invalid form fails the
  step and names the invalid controls, using the projection below, so no secret leaks into the
  message.
- **`checkbox`**: `setChecked(x)` clicks only when the state differs from `x`.
- **`text`**: `setValue` uses the native value setter of `HTMLInputElement` or
  `HTMLTextAreaElement`, then sends an `input` event. React's `onChange` sees that as typing.
  `maxLength` is checked first.
- **`number`**: a `Slider` is a `div` with `role="slider"`
  ([decision](decisions/2026-08-22-the-slider-is-a-div-with-role-slider-not-an-input-range.md)),
  so it maps `setValue` to its own setter, and it rejects a value outside `min` and `max`.

**`Field` registers only a native control.** When the child is an `<input>` or a `<textarea>`,
`Field` registers a `text` entry. When the child registers itself, such as a `Picker`, `Field`
registers nothing. An entry reads its `error` from the error element that `Field` ties to the
control with `aria-describedby`, through the output projection.

A bare `<button>` or `<input>` that is not a Charcuterie component is **invisible** to the
bridge.

## 3. Labels, places, rows, and identity

### Where a label comes from

1. **A string label prop**, when the component has one: `Tabs`' `label`, `Picker`'s `label`,
   `Dialog`'s and `Popover`'s `heading`, a `Menu`'s anchor-mode `label`, and a `Field`'s label
   when it is a string.
2. **Otherwise, the element's name from its own sources**, computed by a narrow function that
   covers the ways Charcuterie names things. Its own sources, decided by element identity, are
   its own content, its own `aria-label` and `title`, an `alt` inside it, the `<label>` elements
   that point at it or wrap it, and the label parts its component tracks for it, such as
   `Field`'s `<label>` or `Slider`'s and `Switch`'s label. In order, the first that gives text
   wins: an `aria-labelledby` whose every target is one of those own sources, then
   `aria-label`, then its `<label>` elements and label parts, then its own content, then its own
   `title`. Any other `aria-labelledby` target is borrowed, and withholds the whole name: it
   never falls to a later source. An own
   source outside the element that sits under a mark, or in a masked place, the element is not
   under withholds it too. **Hidden text is removed before the name is built**, and so is
   text under `data-agent-secret` the element does not render under. A name that becomes
   empty leaves the entry unnamed, and the dev check reports it. `canRead` alone sees the
   page's own name, every source included. "What changed when phase 5b was built" has the
   whole rule.

A `Picker`'s accessible name holds its current value (`"Region: Europe"`), because WCAG 2.5.3
wants the visible text in the name. An agent should address the stable `"Region"`. The
conformance test checks that the bridge label is contained in the accessible name.

**Each naming contract is kept as it is:**

| Component | Named by |
| --- | --- |
| `Menu`, trigger mode | its trigger, through `aria-labelledby` ([decision](decisions/2026-07-31-a-menu-is-named-by-its-trigger.md)); a `label` is forbidden |
| `Menu`, anchor mode | its required `label` ([decision](decisions/2026-09-21-a-context-menu-is-a-menu-with-no-trigger-and-a-press-and-hold-is-a-logic-hook.md)) |
| `Modal` | its `aria-label` or `aria-labelledby` prop |
| `Dialog`, `Popover` | their required `heading` |
| a `Field` control | its `<label for>`, with the id `Field` adopted ([decision](decisions/2026-08-05-field-adopts-the-childs-own-id.md)) |

### Places and label paths

A **place** is a named region an entry sits in: a `Tabs` panel (named by its tab), an `Accordion`
section (its header), a `Dialog`, `Modal`, `Popover`, or `Menu` (named as in the table above), a
`FieldGroup` (its legend), or any named `role="group"` or `role="region"`.

An entry's `place` is the chain of places it sits in, joined with `" > "`. A step names a target
with an optional place first, such as `"Email > Deploy failures"`. Each word of the place must
appear in the chain. The chain follows the **logical** parent from the registration context, so
a portaled `Dialog`'s fields still sit in the `Dialog`'s place.

### Rows

A repeated row is an **explicit row scope**, not nearby text. `DataTable`, `GroupedList`, and
`Board` already key each row. Each one provides `AgentRowScope` with `{ rowKey, rowLabel }`,
where `rowKey` is the row's own key and `rowLabel` is its full name. Entries inside carry `row`
(the label) and bind to the `rowKey`. An app that renders its own rows wraps each one in
`AgentRowScope` with its own key.

**The row label is opt-in.** `DataTable` has `getRowKey` on every table, but `getRowLabel`
exists only inside `selection`, which a table without checkboxes omits. **Requirement
(phase 5):** `DataTable` takes an optional top-level `getRowLabel`, and falls back to the
selection's `getRowLabel` when only that one is set. A row with no label source has a key but no
`row`, so steps reach it only by ref. The benchmark fixture's members table adds `getRowLabel`.

A step names a row by its label: `{ ref: "Sam Rivera", action: "press", args: ["Remove"] }`.
Matching uses the whole `rowLabel`, never a truncated one. Two rows with the same label are
ambiguous, and the step fails with both refs. A row whose key changes is a different row.

### One identity per control

`Picker` renders `Listbox`, and `Listbox` clones a `Button` as its trigger. If each one
registered, one picker would be three entries with the same name, and the duplicate rule would
make every picker ambiguous. So **a composite registers one descriptor**:

- The outer component opens an `AgentCompositeScope`.
- An inner component that finds an enclosing composite **contributes instead of registering**.
  `Listbox` contributes its choices and its `chooseValue` commit, and `Button` contributes its
  disabled state. `Picker` contributes the label and the authoritative read.
- The composite's own element is its **anchor**, which `Picker` gives: the stable trigger's
  element, which stays mounted while the panel opens and closes. The whole entry takes its marks
  from the anchor, and no part gives the composite's element. Each part keeps its own element
  for its own marks. A field at the control level, such as `Button`'s disabled state, anchors on
  the trigger. A contribution tied to portaled content, such as a `Listbox` panel that mounts
  only when open, anchors on the panel or its option elements.
- A source rule checks that no element is bound to two entries.

### Refs

A ref names **one registration**. Its form is `<generation>c<counter>`, such as `k7q2m9x4b1zac12`.
The generation is 12 random letters and digits for each document load and each registry, and the
counter only grows, so a ref is **never reused**, even after a reload or a remount. A stale ref
fails exactly as a ref that never existed does: `That ref is not on this page.` A target shaped
like a ref is only ever read as a ref, never as a name.
It never retargets to a new entry with the same name. When a row is replaced, its entries get new
refs, and a step bound to an old ref fails. **Test:** a ref taken before a reload is rejected
after it.

### Duplicates

A name that fits more than one entry **fails the step**. The error lists each match's `ref`,
`place`, and `row`. This holds **even when one match is exact**. Labels and rows are page text
that anyone can write, such as a project a user named "Save". If an exact match won, that text
could take over a step aimed at the real Save button.

Matching is by whole words, and it ignores case and accents. `"Name"` finds "Display name" but
not "Username". `"Tip"` fits both "Tip" and "Custom tip", so it is ambiguous.

A dev-only check, `expectAgentNamesUnique(bridge)` in `@charcuterie/ui/testing/agent`, fails a story
in which two entries need a ref to tell apart.

**Tests:** shared word prefixes ("Tip" and "Custom tip"), two rows with the same label, a
composite `Picker` that must be one entry, and a row replaced while `askPerson` waits.

## 4. `snapshot`, `query`, and `act`

### `snapshot()` and `query()`

`snapshot()` is synchronous. Every entry goes through the output projection (see section 5). It
lists the readable entries, up to 100: shown entries first, then entries in closed places with
`isShown: false`. Past 100 it ends with `{ ref: "more", count, use: "query" }`.

`query({ text?, within?, kind?, place?, from? })` filters the same projected registry, and **it
never changes the page.** `within` names one entry and returns its choices, 50 at a time with
`from`.

### `act({ steps }, { signal? })`

`act` and `query` calls on one bridge run in a queue, in call order. One call goes through four
stages.

**1. Static checks, on every step, before any step runs.** These depend only on the call and on
facts that earlier steps cannot change:

- the shape: `{ steps: [{ ref, action, args? }] }`, with no other keys;
- the target resolves, or it is **deferrable** (below);
- the verb is in the target kind's verb set;
- the arguments have the right type for the kind, and a value is in the declared domain: a
  status in `states`, a number inside `min` and `max`, text within `maxLength`, and a choice in
  the choice set when that set is data;
- a step that can **navigate the whole document** is the last step (see below).

If any static check fails, **no step runs**, and the error lists **every** failing step. The
agent fixes all of them in one retry. The engine then **binds** each resolved step to its ref
and canonical arguments: a choice's label becomes its value, and a row's label becomes its
`rowKey`.

**2. Run, in order.** For each step, the engine:

1. **Reveals** its place when the entry is in a closed tab or section. Each reveal is an action
   of its own: it runs the full policy (`allow`, the reveal control's marks, and `askPerson`),
   it is reported in `changes`, and it stays open.
2. **Asks `allow`**, then **asks the person** when the target, the choice, or a place on the way
   needs confirmation.
3. **Rechecks the binding, right before the commit and after any wait for approval.** The ref
   must still name the same registration, the row key and the **subject** must match, and the
   entry must be mounted, shown, enabled, and not inert. Its marks must be the same marks the
   approval saw. **Authorization is rechecked here too:** the effective read and write policy
   (the bridge's and the transport's) must still allow this target, and in production the
   agent session must still be live. Removing the in-page object does not stop a batch that is
   already waiting, so this commit-time check is what does. The same check runs before every
   reveal's commit.
   The state checks run here: a status transition must be legal now, and a choice must be
   enabled now. Any difference fails the step with the reason: `k7q2m9x4b1zac9 changed while waiting for
   the person: its row was replaced.` An overlay that turns another overlay `inert` makes the
   lower one's entries fail this check.
4. **Commits** through the descriptor's commit path, with the change-source flag set.
5. **Waits for the outcome**, as described below.

**3. Deferred steps.** A step whose target is not mounted yet, such as the confirm button in a
`Dialog` that a press will open, needs a **declared reveal edge**. "Whatever appeared after the
press" is not proof of what the press revealed. In the benchmark, the Remove dialog is a sibling
of the members table, and its confirm handler reads whichever member is current when it runs.

- **Requirement (phase 8):** a control that opens content declares the edge: what it opens, and
  the **subject** it opens it for, such as a row key. Tabs and accordion sections derive theirs.
  An overlay that its caller opens, such as `Dialog`, takes the edge from its caller. A deferred
  step binds to the **instance** that the edge from an earlier step in the same call revealed,
  and nothing else counts. Without a declared edge, the step is not deferrable; the agent reads
  again and uses a ref.
- **Approval binds to that instance and its subject.** After `askPerson` returns, the recheck
  confirms the same registration, the same subject, and the current arguments, including that
  a chosen value is still a member of the choice set.

**Subject binding covers direct targets too.** A call can start after the Remove dialog is
already open. Then "Confirm removal" resolves directly, with no deferral, and its handler still
reads whichever member is current when it runs. So **every** target inside a place that has a
subject binds to that subject when it resolves, whether it was deferred or direct, and the
approval and the recheck use it.

- **Test, run through both paths:** two rows' Remove buttons share one dialog. Once with the
  confirm step deferred behind the Remove press, and once with the dialog already open when the
  call starts, the subject changes while the person decides, and the step fails without
  committing.
- **Test, authorization while approval is pending:** the production session is revoked while
  `askPerson` waits, and the step fails without committing. In a second run, the transport's
  scope narrows to deny the target while `askPerson` waits, with the same result.

**4. Report.**

```ts
type AgentActResult = {
  isOk: boolean
  error?: { step: number; message: string }
  steps: readonly {
    step: number
    ref: string
    outcome: "completed" | "pending" | "failed" | "scheduled" | "navigated"
    changes: readonly AgentChange[] // includes reveals, and what a failed step applied
  }[]
  notRun: readonly number[]
  appeared?: readonly string[]
  gone?: readonly string[]
  values: Record<string, unknown>   // projected; secrets redacted
}
```

### Outcomes: completed, pending, and failed

Two animation frames prove that React committed, not that the app finished. The benchmark's Save
button runs `onClick={() => void save()}` with `isDisabled={isSaving}`: it returns no Promise,
and it never sets `aria-busy`. So each step ends in one of four outcomes:

- **completed**: the evidence shows the change took. For a `set` verb, the authoritative read
  equals the requested value. For a `press`, the descriptor's completion signal reports success.
- **pending**: no evidence yet. **A pending step stops the call.** Later steps are listed in
  `notRun`, because they may depend on it. The agent reads again before it continues.
- **failed**: the evidence shows the change did not take, or a check failed. The step reports
  the `changes` it already applied, such as a reveal, and later steps are in `notRun`.
- **scheduled**: the step is a full-document navigation that the engine handed off but has not
  seen begin (see below).
- **navigated**: the transport saw that navigation begin.

**Completion signals**, in order of preference:

1. **A condition the app declares.** A press may declare one **observed completion condition**
   that the engine can see in the registry: a named `status` entry reaching success (and
   failing on error), an expected overlay opening, or a row leaving while its overlay closes.
   The `asyncTransitions` machine maps `success` and `error` with no configuration. A status
   driven by the real persistence response is the only signal that proves **durable** success,
   so a save that matters should declare one. The exact prop shape is phase 7's to choose; the
   requirement is that these three conditions can be declared and that each one has a
   completed test and a failed test.
2. **A busy cycle the engine can see.** The pressed button goes `aria-busy` (as `isLoading`
   sets) or disabled, then returns. That proves the handler finished, not that it succeeded,
   so the step completes and is reported with `isDurable: false`.
3. **Nothing.** The step is `pending`.

A `set` on a caller-owned value waits up to 1 second for the prop to change before it reports
`failed`. A `set` on a component-owned or DOM-owned value is read right after the commit
settles.

### Full-document navigation

A `press` on a `link` that leaves the document, or on a submit button whose form posts, unloads
the page, and the engine unloads with it. So such a step must be **last** in its call, and the
static checks enforce that. `RouterLink` and a routed `Tabs` navigate inside the app and do not
unload, so they are exempt.

**Requirement:** the record survives the unload because the engine **reports, then navigates**.
Before it commits a navigating step, `act` resolves with every earlier step's record and marks
the last one **`scheduled`**, because a handler can still cancel the navigation. The commit runs
only after the transport has the result. The transport upgrades the step to `navigated` **only
when it sees the navigation begin**, such as Playwright's frame navigation event. If none
begins, the step stays `scheduled`, and the next read shows where the page is. **Tests,** through
the Playwright helper: a full-document link press returns every earlier step's record and ends
`navigated`; a press whose handler cancels the navigation keeps the same earlier records and
ends `scheduled`.

### A failure in the middle

**Earlier steps stay applied. There is no rollback.** A change has already reached the app
through `onChange`, and the app may already have sent a request. Some verbs have no inverse: a
`Status` has no legal edge back from a terminal state, and a pressed button cannot be unpressed.
Static checks catch the common failure, such as a bad label in step 5, before step 1 runs.

The order rule that makes this safe: **put the save last.** A step that fails or stays pending
stops the call, so a save after it never runs.

### Closed and unmounted content

| Content | Registered? | What the bridge does |
| --- | --- | --- |
| A closed `Tabs` panel or `Accordion` section | **Yes.** Mounted and `hidden`. | Lists it with `isShown: false` and a `place`. A step reveals the place, under full policy, then acts. |
| A closed `Picker` or `CatalogPicker` | **The composite is**; its rendered options are not. | Value is the caller's prop. Data choices appear only when the item type carries policy. `setValue` commits through `chooseValue` without opening. |
| A closed `Listbox`, `Combobox`, or `Menu` used directly | **No value entry.** | Its trigger is a `button`. Its options appear as `option` entries once it is open. |
| A closed `Dialog`, `Modal`, or `Popover` body | **No.** Overlays mount only while open. | Not listed. A step on it defers behind an earlier step whose declared reveal edge opens it, and binds to that instance. |
| An overlay that is exiting | Mounted while its exit motion runs ([decision](decisions/2026-11-09-overlays-enter-and-exit-with-motion.md)) | Treated as gone. |
| A lower overlay under a stacked one | Mounted, and `inert` | Its entries read `isDisabled` and fail the recheck. |
| A routed section, or a row a virtualizer has scrolled away | **No.** | Not listed. |

### How a change reaches app state

Through the same handler a person's action runs. For a component-owned value, that handler calls
the core's command, the core fires `onChange`, and the app hears it. For a caller-owned value,
the handler calls the caller's callback, and the caller decides whether to pass the new value
back. For a DOM-owned control, the same DOM event reaches the same React handler. No prop is set
from outside and no effect syncs anything back, so the bridge cannot start the echo loop that
the [uncontrolled decision](decisions/2026-07-29-logic-hooks-are-uncontrolled.md) prevents.

## 5. Permissions and the output projection

### Two callbacks, not one

```ts
const bridge = createAgentBridge(registry, {
  allow: (step, { signal }) => boolean | Promise<boolean>,
  askPerson: ({ sentences, step, signal }) => Promise<boolean>,
  canRead: (entry) => boolean,
  timeout: 300_000,
})
```

- **`allow`** is write policy. It runs before every step and every reveal, with the bound
  `ref`, `component`, `label`, `place`, `row`, `action`, and canonical `args`.
- **`askPerson`** is the person. It runs for a step, a choice, or a reveal that needs
  confirmation, and it gets every sentence that applies. **Without `askPerson`, a step that needs
  a person fails**: `Needs a person: "Deletes the project and its files".`
- **`canRead`** is read policy. An entry it refuses is left out of every output, as if it were
  hidden. **A write cannot target an entry that reads deny.** Target resolution sees only
  readable entries, so naming one fails as "not found", and no ambiguity list or hint names it.
  **A read started from inside a descriptor callback or `canRead` is refused**, on any registry:
  `snapshot` returns no entries, `query` returns a fixed error, and neither calls anything.
  **A read that spans a change to the registry, or any synchronous change to the DOM, is thrown
  away**, runs once more, and fails closed with the page-changed error if the page changed again.

The UI SDK puts write policy and confirmation in one `allow`, and its own docs warn that an
`allow` which returns `true` without reading `step.confirm` answers yes for the person. Two
callbacks make that mistake impossible to write.

### Marks

| Mark | Effect |
| --- | --- |
| `data-agent-confirm="<sentence>"` | The element and everything in it need a person for any verb. The snapshot shows the sentence as `confirm`. |
| `data-agent-hidden` | The element and everything in it are left out of every output, including names and row text. A step that names something inside **fails as "not found"**, so the agent cannot learn that it exists. |
| `data-agent-secret` | The value is redacted (see the projection). The agent can still fill it. |

Marks resolve through **DOM ancestors, then the logical parent chain** from the registration
context. A portaled overlay rendered inside a marked `AgentRegion` inherits its marks even though
its DOM sits under `<body>`. `AgentRegion` is a small seam component that renders a `div` with
the data attributes and also provides them as context, for regions whose content includes a
portal. A plain attribute covers DOM descendants only, and the guide says so.

**What needs a person without a mark:** a `Button` or an `IconButton` with `intent="danger"`. Its
default sentence is `"<label>" is marked as a destructive action.` A `data-agent-confirm`
sentence replaces it.

**What is secret without a mark:** an `<input type="password">`, and a control whose
`autocomplete` is `current-password`, `new-password`, `one-time-code`, or a `cc-` value.

### Choices and reveals carry policy

A choice that is not rendered has no DOM, so a DOM mark cannot reach it. Today `MenuItem` has no
field for policy, and `MenuAction` does not forward item attributes to its `<button>`, so a
destructive menu item **cannot carry a mark at all**. The same holds for `ListboxItem` and
`TabItem`.

So **every item type gains an optional `agent` field**: `{ confirm?: string; isHidden?: boolean }`.
`MenuAction`, `ListboxOption`, and `TabTrigger` also write it to their element as the matching
`data-agent-*` attributes, so the rendered path and the data path read the same policy. The rules:

- **A data choice is exposed only when its component's item type has the `agent` field.** Until
  then, its choices are reached only on the **rendered, checked path**: open the list or menu,
  and press a rendered `option`, whose DOM marks are checked like any other.
- **Choice policy applies to discovery and to execution.** An `isHidden` choice is left out of
  `choices` and `query`, and naming it fails as "not found". A `confirm` choice shows its
  sentence, and choosing it needs a person.
- **Choice policy applies to the value too.** When the current value is a hidden choice, the
  entry omits `value` and carries `isValueWithheld: true`. The same rule covers `values`,
  `changes`, `subscribe` events, `expect` (refused), and every diagnostic: none of them names a
  hidden choice. **Test:** a picker that starts on a hidden choice discloses it through no
  output.
- **A choice inherits its owner's marks.** A mark on a `Picker`'s trigger covers every choice.
- **A reveal edge carries policy too.** Selecting a tab, opening a section, or opening an overlay
  runs `allow`, the marks on the revealing control (the tab's `agent` field, the section header),
  and `askPerson`, exactly as a direct step on that control would.

### One output projection

Redacting `value` alone leaves other paths for the same secret: `error` text, labels, choices,
and row text are separate fields. `Field` renders whatever error the app passes, and
`aria-describedby` also pulls in description text. So **every output goes through one
projection function**: `snapshot`, `query`, `act` results and error messages, `values`,
`changes`, `subscribe` events, and the dev checks' diagnostics. No other code builds output.

The projection:

1. **Drops** entries that are hidden, that `canRead` or the transport refuses, or that sit
   inside a hidden region.
2. **Builds** labels, places, and rows from text with hidden text already removed.
3. **Discloses free text by allowlist.** App-owned free text, meaning error and description
   text, leaves the page only for a field that is not secret. A secret field reports structured
   facts only, such as `hasError: true`, never the text. This holds however short the secret is,
   and after the secret is cleared or replaced.
4. **For a secret entry**, emits the value as `"[redacted]"` and suppresses its choices.
   `expect` on a secret is refused, and a `set` on a secret is never compared with what it
   holds, so a step cannot test a guess. Its outcome is completed when the commit ran without
   error.
5. **Builds its own diagnostics from structured templates** that take refs, labels, kinds, and
   counts, never values of secret or hidden targets and never the arguments of a step on a secret.
6. **Scrubs, as a backstop only**, any emitted string for the values that secret fields hold or
   held earlier in the page's life. It cannot be relied on for short values, so the allowlist
   above is the rule. An app that echoes a secret into a field that is not secret is a bug the
   guide names. Its limits: it finds only exact matches of 4 or more characters in text, and it
   never scrubs a number value, because a number that equals a secret number can be legitimate.

**Transport traces.** The engine's output is already projected, so a transport that logs only
outputs logs nothing secret. Transports must not log **inputs**: a step that fills a secret
carries the value in its request. The in-page object and the Playwright helper log nothing. The
MCP server logs the tool name and step count only. That rule is tested.

**Tests,** each checked on every output path (`snapshot`, `query`, `act` results and errors,
`values`, `changes`, `subscribe`, and dev diagnostics): a 3-character PIN echoed in its own
field's error; a secret whose error still holds an earlier value after the field is cleared and
refilled; an `aria-labelledby` that points into a hidden region; a description tied to a secret
field; and one sweep over a page with hidden, secret, confirm, and danger content.

### `getIsAgentChange()`, not a cancel hook

`getIsAgentChange()` reads `true` while the bridge commits. Commands and DOM events reach
`onChange` synchronously, so an app's `onChange` can ask it.

**We add no `details.cancel()`.** It would change all six cores' `onChange` signatures, their
reference models, and the conformance suite, and it would turn an observer into a gate. The app
refuses up front in `allow`. A caller-owned component's parent can also simply not accept the
change, and the read-back fails the step.

### The default posture

**Recommendation: allow by default for writes the app's own code makes, inside the opt-in.**
These rules hold regardless:

1. Nothing exists until the app renders `AgentRegistryProvider` **and** creates a bridge.
2. Nothing leaves the page until the app picks a transport, and **each transport has its own
   read and write scope** (section 6).
3. `data-agent-confirm`, a choice's `confirm`, and `intent="danger"` fail without `askPerson`.
4. Hidden content and secrets are handled by the projection, before any transport.

Deny by default for the app's own agent was rejected. Every app would write `allow: () => true`
on its first day, which hides the one decision that matters, which actions need a person.

## 6. Transports, in order of delivery

### Every transport composes its policy with the app's

`snapshot` and `query` disclose values, choices, row text, and closed-panel contents. So an
exposed transport gates **reads and writes**, not writes alone. Each transport takes a scope:

```ts
type TransportScope = {
  canRead: (entry) => boolean               // composed with the bridge's canRead
  allow: (step, context) => boolean | Promise<boolean>  // composed with the bridge's allow
}
```

The effective read policy is the bridge's `canRead` **and** the transport's. The effective write
policy is the bridge's `allow` **and** the transport's, and confirmation still goes to the
bridge's single `askPerson`. A transport scope can narrow what the app allows. It can never
widen it.

### 1. The in-page object (development and test)

```ts
const unexpose = exposeAgentBridge(bridge, {
  name: "__charcuterieAgent",
  isEnabled: import.meta.env.DEV || import.meta.env.MODE === "test",
  scope,
})
```

`createAgentBridge` never puts anything on `window`. `exposeAgentBridge` does nothing unless
`isEnabled` is `true`, and the type requires the app to pass it, so it is never on by accident.
The object is frozen and holds `snapshot`, `query`, `act`, and `tools`, and nothing else.

**Security.** Any script on the page can call it, so it is **for development and test builds**.
Redaction protects secrets from the model and its logs, not from a hostile page script, which can
read the DOM anyway. A production build uses the authenticated path below instead.

Playwright MCP's `browser_evaluate` can call this object in a development or test build, with
no new server.

### 2. The Playwright helper

```ts
import { createPageAgent } from "@charcuterie/logic/agent/testing"

const agent = createPageAgent(page) // structural: anything with page.evaluate
```

It calls the in-page object, so it works only where that object is enabled: development and
test builds. It sends JSON through `page.evaluate` and logs nothing. Because the engine reports
before it navigates, the helper has every step's record even when the last step unloads the
page.

### 3. An MCP server

The model runs outside the browser, so an MCP server has to reach a page.

- **(a) The server drives its own headless browser** and opens the app's URL. It opens no path
  into a person's live session.
- **(b) The server relays to a person's open tab.** This is remote control of a live session. It
  needs pairing for each tab, origin checks, the app's
  [cross-site write guard](decisions/2026-11-13-an-apps-api-refuses-cross-site-writes-with-the-shared-write-guard.md),
  and an indicator on the page while an agent is connected.

**Recommendation: build (a) first**, as one shared server that each app configures. In
production it needs an **origin-scoped, authenticated session**:

- The browser is limited to the app's origin.
- It signs in as a **dedicated agent identity** that the app's server issues, never with a
  person's cookies.
**The production binding** (requirements for phase 11; the mechanism is that phase's design):

- **Binding.** In a production build, the app calls `exposeAgentBridge` only when its server's
  session bootstrap marks the session as an agent session. Every other session gets no object.
  Every call on the object must carry a **per-session capability** that the app's server issued
  to the agent identity at sign-in. The server never writes it into the page, so another script
  in the page cannot call the object.
- **Validation.** The page checks each call's capability against what the bootstrap supplied,
  and the server supplies the session's `canRead` and `allow` scope. A call with a missing or
  wrong capability is refused and runs nothing.
- **Revocation.** The capability has a short expiry. When the server ends the agent session, the
  app's next session check fails, and the page removes the object. The MCP server cannot renew
  without signing in again.
- **Tests:** a person's session has no object; a wrong capability is refused; a revoked session
  loses the object.

It is a Node tool with a Playwright peer dependency, so it is a new package outside
`tokens ← logic ← ui`, with its own decision record. (b) waits for an app that needs an agent in
the person's own tab.

### 4. WebMCP

```ts
const unregister = registerWebMcpTools(bridge, { scope })
```

WebMCP is a Community Group draft. Its entry point moved from `navigator.modelContext` to
`document.modelContext`, and browsers ship it behind origin trials. So this transport is
**experimental**. It feature-detects `document.modelContext`, falls back to
`navigator.modelContext`, registers through `registerTool` with an `AbortSignal`, and does
nothing in a browser without either.

**`scope` is required here**, with both `canRead` and `allow`, because the app did not write the
browser's agent. `snapshot` and `query` carry `readOnlyHint`. `act` is registered first.

## 7. Testing and the benchmark

### Property suites, each in the phase that adds its behavior

Fake entries, no DOM, and no React, in the style of `runConformanceSuite`. fast-check generates
random calls and checks a property after every call. Each property ships with the phase that adds
the behavior it guards:

| Phase | Properties |
| --- | --- |
| 2 (registry and projection) | No output holds a secret value, a secret field's free text, a hidden choice, or text from a hidden region. A read-denied entry is never named. |
| 4–5 (identity) | A ref is never reused, and a stale ref never resolves. A label that fits two entries never resolves, even when one fits exactly. A composite is one entry. |
| 6 (policy) | A refused or unapproved target, choice, or reveal is never committed. Approval binds to one instance and subject. |
| 7 (`act`) | A call that fails a static check changes nothing. A step that fails its recheck changes nothing, and no later step runs. A pending step stops the call. |

### The conformance suite (phase 7)

`runConformanceSuite` gains a **verb adapter** in the same pull request as `act`. It drives each
kind's value commands through `act` steps in place of direct calls, and checks the same reference
models. **Lifecycle setup stays in the harness:** `register`, release, and roving-focus moves have
no wire verb, so the harness calls the core for them. The adapter lives with the suite in `logic`
([decision](decisions/2026-07-31-conformance-is-not-a-package.md)).

### The components and the stories

- **`expectAgentReadable(bridge, { label, kind, actions })`** ships in
  `@charcuterie/ui/testing/agent`, apart from `expectAgentDrivable` in
  `@charcuterie/ui/testing`, which reaches nothing. The agent gates name the bridge's kinds,
  so their entry reaches `@charcuterie/logic/agent`, and they compare names by asking the
  bridge.
- **Accept-and-ignore harnesses** for every caller-owned descriptor: rendered state in phase 5,
  batch outcomes and stop assertions in phase 7 (section 2).
- **Overlay tests:** two sibling triggers that open one `Dialog`, a context menu in anchor mode
  (named by its `label`, with no `open`), stacked dialogs (the lower one's entries are disabled),
  and a subject that changes during approval (section 4).
- **Identity tests:** a `Picker` is one entry, shared prefixes are ambiguous, two rows with the
  same label are ambiguous, a row replaced during `askPerson` fails its step, and a ref from
  before a reload is rejected.
- **Projection tests:** short and replaced secrets on every output path, a hidden referenced
  label, and a picker that starts on a hidden choice (section 5).
- **Source rules:** every `ui` component that calls a state-kind hook or renders a `<button>`,
  `<a>`, or `<input>` registers or contributes, or sits on an exemption list with a reason. No
  element is bound to two entries.
- **The bridge label is contained in the accessible name**, checked with Testing Library's name
  computation.
- **Gherkin:** `Button`, `Dialog`, and `Field` behavior is Gherkin, so their bridge scenarios
  belong in their `.feature` files. A requirement change is the owner's call.
- **Stories carry no assertions**
  ([decision](decisions/2026-07-30-stories-are-demos-tests-are-tests.md)).

### The benchmark

A separate pull request is building a settings-screen benchmark under `benchmarks/agent/`. Its
task includes removing a member and confirming the removal in a `Dialog` that is not mounted
until the row's Remove button opens it. That `Dialog` is a sibling of the members table, and its
confirm button has `intent="danger"`. The oracle, **exactly one correct payload saved**, works
for every arm.

**Fixture changes the benchmark pull request makes** so the bridge arm can finish in one call.
Each one is small, and none changes what a person sees:

- The members table passes `getRowLabel` (section 3).
- Each row's Remove button declares its reveal edge: it opens the Remove dialog for that row's
  key. Its completion condition is "that dialog opens for that row".
- Confirm removal declares "that member's row is gone and the dialog closed" as its completion.
- Save drives a registered `asyncTransitions` status from the fixture's real persistence
  response, and declares that status as its completion.
- The fixture installs a **deterministic confirmation provider**: an `askPerson` that approves
  only the sentence for removing the expected member and refuses anything else.

**Phase 9's gate is a deterministic replay.** One recorded `snapshot` and one recorded `act`,
with no model, must run against the fixture and pass the existing oracle every time. Model-driven
comparisons start only after that gate passes, with the model-facing tool endpoint in the same
phase.

| Arm | Tools |
| --- | --- |
| Charcuterie + browser tools | Playwright MCP's accessibility snapshot, click, and type |
| Charcuterie + bridge through the page | Playwright MCP's `browser_evaluate` on the in-page object, in the fixture's test build |
| Charcuterie + bridge as tools | `agentTools`, routed to `createPageAgent` |

Each arm runs the same task and prompt with Sonnet through Claude Code, three runs, medians,
measuring tool calls, tokens, time, cost, and the oracle. Telemetry stays off in every tool.

## Delivery: small pull requests, each shippable

Each pull request carries a changeset, passes all four required checks, and gets an independent
review. None is a `logic` major
([decision](decisions/2026-08-15-a-logic-major-requires-bumping-ui-in-the-same-change.md)).
**Nothing can mutate a page until policy exists**: `act` lands in phase 7, after policy in
phase 6, and no transport exists before phase 9.

1. **This design and its decision record** (Accepted). No code.
2. **The engine's registry, `snapshot`, `query`, and the output projection**, including the
   hidden and secret marks and `canRead`, with fake entries, the phase 2 properties, and the
   `sourceRules` row. Read only. No `ui` change.
3. **The React seam**: `AgentRegistryProvider`, `useAgentEntry`, the composite and row scopes,
   `AgentRegion`, and `getIsAgentChange`. The **React** hooks return `getState`. A server-render
   test shows that nothing registers. This is the first pull request whose browser suite imports
   a new subpath, so it also moves that suite's inline `optimizeDeps.include` list into its own
   `optimizeDeps.js` module and runs `charcuterie-check-optimize-deps` after the suite in CI
   ([decision](decisions/2026-08-15-the-optimizedeps-list-is-its-own-module-checked-by-ci.md)).
   Each later pull request that adds a subpath adds it to that module.
4. **Component-owned kinds register**: `Tabs`, `SegmentedControl`, `RadioGroup`, and
   `Accordion`, with label and place resolution, `expectAgentReadable`, `expectAgentNamesUnique`,
   and the identity properties. **Measures** a representative `ui` consumer.

   **Label resolution (phase 4) must:**

   - **Track every DOM source a name is built from**: each `aria-labelledby` target, `<label>`,
     and text node. Phase 3 builds no label from the DOM: it uses the `label` or `getLabel`
     string the app gives, so the end-of-read recheck covers marks only. A read must check
     each source again at its end, as it checks marks, because a validation handler inside a
     shadow root can hide a label's source text where the document's observer cannot see it.
   - **Check visibility along the composed tree** for slotted content, and take the root's
     context from a component that uses a closed shadow root. A slotted node's light-DOM
     ancestors are not the ancestors it renders under, so `closest` alone misses a `hidden` or
     `aria-hidden` slot or shadow wrapper. Code outside a closed root cannot reach it, so the
     component must say where its text sits.
   - **Resolve a `Text` source through its parent element.** A `Text` node has no `closest`, so
     an ancestor check that starts at it skips every ancestor's hidden mark. A `Text` source
     assigned to a slot starts its visibility walk at the assigned slot. A closed root gives
     that slot through the component's root context, and only unslotted text falls back to
     `parentElement`.
   - **Treat a source that left the document, or that read differently twice in one read, as
     a change**, as the mark log does for elements, so a stale or replaced source can never
     keep its first answer.
5. **Caller-owned and DOM-owned controls register**: the `Picker` and `CatalogPicker`
   composites, with `Picker` showing only the accepted value and the human-interaction half of
   the accept-and-ignore tests (rendered state only); `Field` text controls, `Checkbox`, `Switch`, `Button`, `IconButton`, `Slider`, and
   links; and row scopes, with `DataTable`'s top-level `getRowLabel`. **Measures** the same
   consumer again. Wiring: every rendered part keeps an element. A composite and a field at the
   control level anchor on the stable trigger, and a contribution tied to portaled content, such
   as a `Listbox` panel that mounts only when open, anchors on the panel or its option elements.
6. **Write policy**: `allow`, `askPerson`, the confirm mark, the item types' `agent` field,
   choice policy on values and diagnostics, reveal policy, danger defaults, and the phase 6
   properties. Checked through resolution and fake steps; nothing commits yet.
7. **`act`**: static checks, binding, the run-time recheck with commit-time authorization,
   reveals, outcomes, declared completion conditions, report-then-navigate, `expect`, the
   phase 7 properties, the batch half of the `Picker` accept-and-ignore tests, and the
   conformance **verb adapter**. Policy is enforced from its first commit.
   - Test that an earlier Save's `success` cannot complete a new press: an observed completion
     is tied to the persistence operation that this press started.
8. **Overlays**: `Dialog`, `Modal`, `Popover`, and `Menu` entries; declared reveal edges and
   subjects; `option` entries on the rendered path; deferred steps; and the overlay tests.
   - Verify that the model-facing tools put enough in the first snapshot for an agent to find
     the deferred confirmation, such as the Remove button's declared edge. A hard-coded replay
     can pass even when a model could not discover the target.
9. **Transports for tests**: the gated in-page object, transport scopes, `agentTools`, and the
   Playwright helper. **Gate:** the deterministic replay passes the benchmark oracle. Then
   model-driven benchmark comparisons start. Measures the engine's size.
10. **WebMCP**, experimental, with a required scope.
11. **The MCP server** (shape a), with the production binding, as a new package with its own
    decision record.
12. **The Preact seam**, and `getState` on the Preact hooks, with slatecast measured before and
    after. Only when a Preact consumer asks.
13. **The guide**: a "Make an app agent-ready" section in
    [Building an app](../packages/docs/src/BuildingAnApp.mdx), with the paste-in block for an
    app's `AGENTS.md` and the `optimizeDeps` entries an app adds.

The bridge is useful to an agent from phase 9 on. Phases 2 through 8 each ship tested code that
nothing calls by default, so each can merge on its own.

## What it does not own

- **Undo and history.** An app that wants undo builds it from `subscribe`.
- **Anything outside Charcuterie components.** A bare element stays invisible.
- **Scrolling a virtualizer**, **drag and drop on a `Board`**, and **text editing inside
  CodeMirror** beyond `setValue`. Each needs its own verb and its own phase.
- **Remembered off-page entries.** Our closed tabs never leave the page, so the cost buys little.

## Open questions for the owner

Until the owner answers, each question uses the design's recommended default. An answer that
changes a default supersedes the decision record with a new one.

1. **The default posture.** This design recommends allow by default for the app's own agent,
   inside the opt-in, with a required read and write scope for every exposed transport. Is that
   right, or should every bridge deny by default?
2. **`intent="danger"` needs a person.** Should an app be able to turn that off for one button?
   This design offers no switch.
3. **Gherkin requirements.** May phases 5, 7, and 8 add bridge scenarios to `button.feature`,
   `dialog.feature`, and `field.feature`?
4. **The MCP server.** Is a headless browser with a dedicated agent identity the right first
   shape? What should the package be named?
5. **Status is read only by default.** Does any app need an agent to move a status?
6. **Batch confirmation.** Should a call with three steps that need a person ask once, with all
   three sentences, instead of three times?
7. **Declared completion on `Button`.** Is a prop on `Button` the right place for a press's
   completion condition, or should the app declare it next to its handler?

## What changed after review round 1

An independent review of the first draft returned ten findings. Each was checked against the
code, and each one held. This revision:

1. Gives each descriptor an authoritative read and reuses its existing commit path, because
   `Picker` renders from its caller's prop, `Listbox`'s core is only a seed, and `Combobox`
   keeps React state. Accept-and-ignore harnesses test it.
2. Splits static checks from state checks, binds each step to a ref and canonical arguments,
   rechecks right before the commit and after approval, and ends a call at a full-document
   navigation.
3. Adds an `agent` field to item types, because `MenuItem` has no policy field and `MenuAction`
   forwards no attributes, and runs full policy on reveals and choices.
4. Scopes reads as well as writes for every exposed transport, composes transport policy with
   app policy, gates the in-page object to development and test builds, and requires an
   authenticated agent session for production MCP.
5. Routes every output through one projection that drops hidden text before names are built,
   suppresses a secret's error, description, and choices, scrubs secret values from all strings,
   and keeps inputs out of transport logs.
6. Defines completed, pending, failed, and navigated outcomes. A pending step stops the call. A
   save proves durable success only through an app-supplied completion signal.
7. Keeps each overlay's naming contract (`Modal`'s `aria-label`, `Menu`'s anchor-mode `label`)
   and advertises `open` only when a real opener exists.
8. Gives a composite one descriptor, uses explicit row scopes with stable row keys, and issues
   refs that are never reused.
9. Moves verb conformance in with `act` (now phase 7), and starts full-task benchmark comparisons in phase 9,
   after deferred targeting and a fixture-only confirmation provider.
10. Defers the Preact change to phase 12 with a slatecast measurement, measures a `ui` consumer
    in phases 4 and 5, marks byte figures provisional, and adds subpaths to
    `optimizeDeps.include` in the same pull request.

## What changed after review round 2

A second review confirmed that finding 7 was resolved and that the other nine were partly
resolved. Each gap was checked against the code, and each held. This revision states a
requirement and a test for each, and leaves the mechanism to its phase:

1. The assembled `Picker` derives its selected option and opening focus from the accepted prop,
   because `Listbox` options read `isSelected` from the seed that `chooseValue` changes first.
   The rejection test checks the trigger and the reopened list.
2. A deferred step binds to a declared reveal edge and the instance it revealed. Approval binds
   to that instance and its subject, and the recheck covers the current arguments and choice
   membership. The engine reports, then navigates, so the transport keeps every step's record.
3. Choice policy applies to the current value (`isValueWithheld`), changes, `expect`, and
   diagnostics.
4. The production binding is defined (agent sessions only, a per-session capability on every
   call, server-supplied scope, short expiry, and revocation). A write cannot target a
   read-denied entry.
5. Free text from a secret field is disclosed by allowlist only, so short and replaced secrets
   stay in the page. Scrubbing is a backstop.
6. A press can declare an observed completion condition. The benchmark pull request's fixture
   changes are named, Save is tied to real persistence, phase 9's gate is a deterministic replay,
   and `noValidate` and `formNoValidate` are honored.
7. (Resolved in round 1.)
8. `DataTable` gains an opt-in top-level `getRowLabel`, which the fixture uses. Refs carry a
   per-document generation, with a reload test.
9. Policy (phase 6) now lands before `act` (phase 7), so nothing can mutate a page before
   policy exists. Each property suite moves to the phase that adds its behavior.
10. Phase 3 moves the first affected suite's `optimizeDeps` list into its own module with the
    CI parity check.

## What changed after review round 3

The third review approved the design with four contract fixes, and each one held against the
code:

1. Effective read and write authorization, including a live production session, is rechecked at
   the commit of every step and every reveal. Tests revoke the session and narrow the scope while
   approval is pending.
2. Subject binding covers direct targets as well as deferred ones, because the fixture's confirm
   handler reads the current member whether or not the dialog was already open. The subject-change
   test runs through both paths.
3. A handed-off navigation reports `scheduled`. The transport reports `navigated` only after it
   sees navigation begin, and a canceled-navigation test sits beside the successful one.
4. The `Picker` accept-and-ignore tests are split: rendered state in phase 5, batch outcomes and
   stop assertions in phase 7.

Phase 7 also gains a test that an earlier Save's success cannot complete a new press. Phase 8
gains a check that the first snapshot lets a model find the deferred confirmation.

## What changed when phase 2 was built

Building the engine changed three details. None changes a decision.

1. The snapshot entry gains `description`. The projection already treats description text as
   allowlisted free text, so the entry needs a field for it. A secret never gets one.
2. A choice gains `isDisabled`, which `AgentChoice` already carried. Without it, an agent would
   offer a choice that `act` must refuse.
3. Places and rows are their own registry nodes, not an `isPlace` flag on an entry. A row is not
   an entry at all, and a tab panel is a place with no entry of its own.

The first independent review of the engine found nine defects. Their fixes change these details,
and none changes a decision:

4. **`query` matches only what `snapshot` would show.** The projection builds one safe view of
   every name, place, row, and choice, and matching and diagnostics use only that view.
5. **Names have a contract.** A `label` prop, a place's label, and a row's label are author text:
   no user data, and no text from a hidden region. A secret entry whose name holds its own value,
   at any length, and a computed name that holds a secret value or hidden text the engine knows,
   are withheld: `label` is empty and the entry says `isNameWithheld: true`.
6. **A secret's error is a fact.** The descriptor gains `getHasError`, and the engine never reads
   a secret's error text.
7. **A callback that throws never reaches an output.** A failed content read says
   `hasReadFailure: true`. A failed read of marks, a name, a place, or `canRead` drops the entry. A
   choice list that cannot be read withholds the value, because the value might be a hidden choice.
8. **A parent resolves by its handle when the engine reads.** A child under a released or foreign
   parent is left out, not attached at the root.
9. **No diagnostic quotes the agent's own text.** The scrubber would redact a quoted secret, and a
   reply that differs when a guess is right would let an agent test a password. Every ref the agent
   cannot use gets the same answer.
10. A visible choice that shares a hidden choice's value is hidden with it, every `cc-`
    autocomplete token is secret, and the package's `./src/*` export excludes `./src/agent/*`.

Review round 2 of the engine changed these details. None changes a decision.

11. **`canRead` decides from the page's own names**, before any scrubbing. A scrubbed place let a
    secret that spelled `Billing` turn the README's policy from a denial into an allow.
12. **A secret `status` lists no `states` and no `next`.** Which next states it lists would tell
    its current state.
13. **The engine scrubs each page string as it reads it, and never its own strings.** The final
    pass over a whole result is gone: a secret that spelled `page`, `setValue`, or `redacted`
    rewrote a diagnostic, an action, or the marker. The scrubber also makes one pass, so it never
    rewrites a marker it has just written.
14. **A value is compared with hidden choices as it is, blanks included**, so a hidden choice
    whose value is `""` is withheld too.
15. **A secret's `getError` is never called**, and every callback result is copied inside its
    guard, so a getter on a returned range, choice, or value cannot throw later. An entry of an
    unknown `kind` is dropped.
16. **The package exports one `./src/<directory>/*` pattern for each shipped directory but
    `agent`**, in place of `./src/*`. Node accepted `./src//agent/...` under the old wildcard. The
    isolation test now walks every source file that `pnpm pack` ships, the conformance harness
    included.

Review round 3 of the engine changed these details. None changes a decision.

17. **The engine checks every string it joins from page text, whole, and never rewrites it.** Each
    piece of a place path or an ambiguity message passed its own checks, but `Billing` and
    `Settings` can make the secret `Billing > Settings`. A place path that holds a secret or hidden
    text is left out, with `isPlaceWithheld: true`. An ambiguity message that would hold one names
    refs only.
18. **A read must match its kind's wire shape**, from the kinds table above, or it is a read
    failure. An object's keys, a `toString`, or a getter never reach an output.
19. **A computed name is checked for every secret at any length**, not only by whole words, and for
    the labels of hidden entries.
20. **Every callback runs once per read.** `getChoices` is read once, and that one result decides
    hidden values, value withholding, and output.

CI found one more detail after round 3. It does not change a decision.

21. **An ambiguity message checks each entry's own description**, its name and where it sits, and
    not the refs or the text between entries. The engine writes those, so a secret that spells a
    ref no longer changes the answer. The leak property also counts text that a secret or a
    hidden label repeats as forbidden only after the engine has read it there.

Review round 4 of the engine changed these details under rule 6, the backstop. None changes a
decision.

22. **The cheap exact cases are caught.** An ambiguity message is checked whole as well as by
    description, with the engine's own text left out. A computed name that is exactly a hidden
    entry's punctuation-only label, such as `???`, is withheld. A visible choice that repeats a
    hidden choice's label is hidden with it. Numbers that equal a secret number stay, and the
    4-character threshold stays.

Review round 5 of the engine changed these details. None changes a decision.

23. **Every node callback runs once per read.** One projection pass reads each node's `getElement`
    and each place's `getIsShown` once, and reuses the answer for the hidden check, the secret
    check, and every entry under that node. An element that changes between calls can no longer
    give the secret check a different answer from the hidden check.
24. **A visible choice that repeats a hidden choice's label is withheld as a value too**, as one
    that repeats a hidden choice's value already was.
25. **The engine's own text is exempt only where it sits.** The whole-message check tracks where
    each copy of a secret or hidden text sits. A copy wholly inside the engine's own text is not
    counted. A copy that reaches into page text is, even if another copy sits in engine text.

## What changed when phase 3 was built

Building the React seam changed these details. None changes a decision.

1. **A child can name its parent before the parent registers.** React runs a child's effects
   before its parent's, so the registry gains `createNode`. A scope makes its identity in render
   and registers it in an effect, and the registry leaves a child out until its parent is
   registered.
2. **`AgentPlaceScope`** is the nested context this design gives a place. It is a seam component
   beside the row and composite scopes.
3. **`AgentRegion` registers a region node.** A region has marks and no name, so it is not a
   place, and it never appears in `place`. Changing a mark registers the region again under the
   same identity, so the entries inside keep their refs.
4. **The seam exports `createAgentRegistry` and `useAgentRegistry`.** An app can make the
   registry it later hands to the engine without importing the engine, and the provider accepts
   it as `registry`.
5. **The logic browser suite's `optimizeDeps.include` moved to `optimizeDeps.js`**, with the parity
   check after the suite in CI. Its first cold run found eight entries that the inline list
   lacked, all from the charts tests, and they are added.

Review round 1 of the seam changed these details. None changes a decision.

6. **A composite takes contributions from its own scope only.** A place, a row, or a region
   inside a composite starts a new scope, and the entries inside it register on their own. A
   portaled list inside a hidden or secret region therefore keeps its marks, and an entry in a
   row keeps its row.
7. **The seam registers and refreshes its descriptors in layout effects**, with a passive effect
   on the server, where neither runs. Suspense destroys the layout effects of content it hides, so
   a fallback withdraws the hidden controls. An ancestor's layout effect also reads the props
   that the DOM already shows.
8. **Outside a provider, the seam schedules no effect after the first commit.**
9. **A browser test imports the public subpaths**, `@charcuterie/logic/agent/react` and
   `@charcuterie/logic/agent`, and shows that the built files share one registry. `expect-type`
   is a devDependency of `logic`, so the browser suite's optimizer resolves it at startup.

Review round 2 of the seam changed these details. None changes a decision.

10. **A composite applies each part's own DOM marks before it merges the part.** The engine reads
    marks from the merged entry's one element, so a part under `data-agent-hidden` gives the
    composite nothing, and a part under `data-agent-secret`, or a password field, makes the
    whole entry secret. A part whose element cannot be read counts as hidden. The engine's
    text guard stays as a second layer.
11. **A nested provider keeps what the enclosing scope says about privacy.** Given the same
    registry, it passes the enclosing scope through, so a portal keeps its logical parent. With
    a new registry, below another provider or an `AgentRegion`, it registers one region in that
    registry that carries the marks of every `AgentRegion` above it. The marks travel in their
    own context, so lifting a mark still keeps every ref.
12. **A composite's part keeps the position it first took** while the composite stays mounted.
    A part that a Suspense fallback hides leaves the merge, and it comes back to the same
    position, so it cannot change the winning field for good.
13. **`@charcuterie/logic/agent` and `@charcuterie/logic/agent/react` are in the logic browser
    suite's `optimizeDeps.include`**, as the
    [subpath decision](decisions/2026-08-15-a-new-subpath-import-must-join-the-consumers-optimizedeps-list.md)
    requires. A cold run prebundles them with the registry in one shared chunk, and the
    public-subpath test passes. The parity check cannot see a package's imports of itself, so a
    unit test checks that each Charcuterie subpath a browser test imports is in the list.
14. **The opt-out test counts effect runs through React's public hooks**, wrapped in a module
    mock, instead of reading React's internal fiber flags.

Review round 3 of the seam changed these details. None changes a decision.

15. **A composite's part with no element counts as hidden**, whether it has no `getElement`, its
    `getElement` returns `null`, or it throws. Nothing shows such a part is outside a hidden
    region, so it adds nothing to the composite.
16. **A part's identity is the ref the seam already keeps for its latest descriptor**, so stable
    ordering adds no hook. The opt-out test now records every hook an entry and a composite call
    without a provider, so a new hook fails it.

Review round 4 of the seam changed these details. None changes a decision.

17. **A composite has its own anchor element.** `AgentCompositeScope` requires `getElement` in
    its descriptor, such as the trigger's element, and the whole entry takes its marks from it. No
    part gives the composite's element any more, so a hidden trigger cannot take the element
    with it and leave the composite readable. An anchor that is missing, `null`, or throws
    withholds the whole entry. The engine calls the anchor once per read, and that call also reads
    each part's marks once for the whole read. "One identity per control" above shows the
    wiring.

Review round 5 of the seam changed these details. None changes a decision.

18. **Each read owns its view of every entry's fields.** The engine copies an entry's fields
    right after its `getElement`, with no page callback between, and reads only that copy for
    the rest of the read. Each copied callback keeps the descriptor as its receiver, so a class
    descriptor that uses `this` or private fields reads as before. `act` must call the same
    view's callbacks when it exists.

Review round 6 of the seam changed these details. None changes a decision.

19. **A read started inside another read is refused**, on any registry, from `canRead` or from
    any descriptor callback. It calls nothing, and returns no entries or a fixed error. Two
    nested reads leaked in a row, each through state the outer read held across a callback, so
    the engine now supports none. Nothing that shipped used one.
20. **A composite merges from local state.** Its `getElement` reads each part's marks, calls the
    anchor, and then merges, all from what that call read. It keeps only that whole result, so
    no shared map is read across a callback. A live or merged descriptor binds each callback to
    the object it came from.

Review round 7 of the seam changed these details. None changes a decision.

21. **A read that spans a page change is thrown away.** A callback can commit a change partway
    through a read, such as a `flushSync` inside an anchor that moves a part under a hidden
    region, and capture order alone cannot stop the read from pairing what it saw before with
    what it reads after. Each registry keeps a version that grows when a node registers or
    releases, when an entry updates, and on `markChanged`. The seam marks every layout-phase
    refresh and every contribution. A read whose version changed is thrown away and runs once
    more; if the version changed again, `snapshot` returns no entries and `query` returns "The
    page changed during the read. Read it again."
22. **A composite captures each part whole**: its marks, then its fields, with no page callback
    between them. The merge never mixes one part's captures.
23. **Every descriptor property is read once per read**, in the engine and in the seam. The
    engine reads an entry's `getElement` once and copies its other fields once, and reads each
    place's label and each row's fields once per read, however many entries they hold. A
    composite reads each of its own fields once, and binds each callback it captures.

Review round 8 of the seam changed these details. None changes a decision.

24. **A read checks its DOM marks again at its end.** A callback can mark an element with no
    registry change, such as a `getError` that calls `checkValidity()` and a page `invalid`
    handler that adds `data-agent-secret`. Every element whose marks a read sampled, for an
    entry, a place, a composite's anchor, or one of its parts, is read again from the DOM alone,
    with no descriptor callback. A mark that changed, or that answered differently twice, throws
    the read away as a registry change does.
25. **A hidden part's fields are never read.** A part classified as hidden gives nothing, so a
    getter that throws there cannot withhold a public composite.
26. **Only a kept read adds to the secret history.** Each read stages the secret values it
    finds, and the bridge commits them only after the read passes both checks. A read thrown
    away may have read a value under a secret mark that no longer holds, and remembering it
    would redact public text for good.

Review round 9 of the seam changed these details. None changes a decision.

27. **Any synchronous DOM mutation during a read makes the bridge read again.** Page code can
    change the DOM in ways no per-element check sees: it can replace a sampled input with a
    marked copy, or hide text on the page. In a DOM, each read observes the
    whole document with a `MutationObserver` that exists only while the read runs, with
    `subtree`, `childList`, `attributes`, and `characterData`. At its end, `takeRecords` returns
    the read's own mutations, synchronously, and any record throws the read away: once more,
    then the page-changed error. A sampled element that left or joined the document counts too.
    Where there is no `MutationObserver`, such as on a server, the per-element mark recheck
    from item 24 stays. A page that does not change is read once, each callback once. This
    replaces item 24 in a DOM.

Review round 10 of the seam changed these details. None changes a decision.

28. **Both checks run in a DOM, because the observer cannot see inside a shadow root or an
    iframe.** A mutation there produces no record on the document's observer. So every read
    also checks, from the DOM alone, each element whose marks it sampled. Changes inside shadow
    roots and iframes are caught only through that recheck of sampled marks. Item 27 no longer
    replaces item 24. Label sources are phase 4's: see "Label resolution (phase 4) must."
29. **Marks cross shadow roots and iframes.** A mark read for an element is carried on past a
    shadow root to its host, and past a same-origin iframe's document to its `<iframe>`, so a
    mark on a host or anything above it covers what is inside.

## What changed when phase 4 was built

Building the component-owned kinds changed these details. None changes a decision.

1. **`readAgentName` reads a name from the DOM**, as "Where a label comes from" describes,
   and meets "Label resolution (phase 4) must". It walks the composed tree. A source that left
   the document, or that reads differently now or read differently twice in one read, throws
   the read away. A node that a shadow root assigns to no slot does not render, so it gives
   nothing, and neither does a slot's fallback while nodes are assigned to the slot.
   - **One check decides what is exposed.** Every name source, every entry's marks, and every
     composite part's marks go through one function, `getIsSourceExposed`. A node is hidden
     when it is not in its document, when its document has no window or its frame is gone,
     when it does not render, when an element it renders under has `data-agent-hidden`,
     `hidden`, `aria-hidden="true"`, `display: none`, or `content-visibility: hidden`, or
     when its computed `visibility` is not `visible`. A style that cannot be read hides. The
     check reads attributes and computed styles only, never a stylesheet. A control removed
     from the page, its frame included, is hidden, so a fresh read leaves its entry out.
   - **The closed-panel exception applies only at a panel closed with `hidden` or
     `display: none`.** Hiding on an element the control renders under hides the whole
     control, not its name, so a field in a closed tab panel keeps its name, and the panel's
     place says it is not shown. A source under the closed panel gives its text only when
     nothing between it and the element it shares with the control also hides it: `hidden`,
     `display: none`, and `data-agent-hidden` there hide it, so a closed panel never shows
     more than an open one. All of these are read from attributes
     and computed `display`, with no stylesheet parsed. `content-visibility` hides an
     element's content, so it is shared only above the control. A source in a different
     closed panel gives nothing. So no CSS hides the control's own marks.
   - **`aria-hidden` closes no panel.** It hides content from assistive tech while the
     content stays on screen, so it is not a closing mechanism: `aria-hidden="true"` on any
     element a source renders under hides the source, shared with the control or not, and a
     control under it has a hidden name.
   - **A frame element is checked on its own.** A frame's document does not inherit its
     `<iframe>`'s computed style, so each frame element a source renders under must be
     visible, not `hidden`, and not `display: none`.
   - **`visibility` always hides a source.** A computed `visibility` of `hidden` or
     `collapse` withholds a source in any panel, open or closed: a `style`, a rule, and an
     SVG `visibility` attribute all set it, and a computed value cannot tell which element
     set it. The cost is a tradeoff the design takes on purpose: **a custom panel that closes
     with `visibility: hidden` has its DOM-derived names withheld until it opens.** A custom
     panel should close with `hidden`, as `Tabs` and `Accordion` do. An earlier fix read the
     page's stylesheets to tell a set `visibility` from an inherited one. It missed SVG's
     attribute, withheld labels that only inherit, and doubled the time of a 500-entry
     snapshot, so it was removed.
   - **Stricter than accessible-name rules, on purpose.** Those rules let an explicitly
     referenced `aria-labelledby` target name a control while it is hidden. Here, hidden text
     is private, and the privacy policy wins: it names nothing.
   - **An entry's marks use the same page check.** For a DOM element, whether it is on the
     page, rendered, and outside `data-agent-hidden` alone decides whether it is hidden. Only an `AgentElement` that is not a DOM element, such as a
     structural adapter, falls back to `closest`.
   - **A control that cannot be named has an empty name.** A control that is not on the page,
     does not render, or renders under `data-agent-hidden` or `aria-hidden="true"` has a
     hidden name, so an `aria-labelledby` target outside it cannot make it public. Its sources
     are still walked, and all of their text joins the hidden set: hiding a name only ever
     adds to what a value must not spell, and the end of the read checks each source. Its
     own `aria-label` is a source like any other, so a computed `visibility` that hides the
     control hides its `aria-label` too. Marks keep their own, looser check: CSS never hides
     a control's entry, only its name.
   - **Each read resolves its closed roots once**, before any other callback: every region's
     `getShadowRoots`. Names, entry marks, part marks, and the checks at the end of the read
     all use them, so a name and the marks around it see the same tree. See item 11.
   - The end of a read checks whether each source was shown, as well as its text, so two
     sources of the same text that swap which one is hidden throw the read away. It also
     compares each name's hidden text, so a callback that hides more text in a shadow root,
     which the document's observer cannot see, throws the read away.

   It returns the name's text and `hasHiddenText`,
   which says hidden text was left out. The end of a read checks both again. It is only for
   descriptor callbacks, never for display or identity. Until an app creates a bridge, the
   text is `""` and counts as hidden. It takes no roots of its own: they come from the
   read.
2. **The name computation ships with the engine.** The seam exports `readAgentName` as a
   delegate, and `createAgentBridge` installs the computation. Every read needs a bridge, so
   names are read wherever a read runs. Before this split, the seam added 2,302 bytes gzip to
   every `ui` consumer, and after it 1,247 bytes.
3. **A place can belong to an entry.** `useAgentEntryNode` registers as `useAgentEntry`
   does and returns the entry's node; `useAgentEntry` still returns `void`, as published.
   `AgentOwnedPlaceScope` takes the node as `owner`, with `getLabel` for a place named from the DOM.
   It is a separate component so that `AgentPlaceScopeProps` keeps its published shape:
   `label` stays a required `string`, and the type is not a union.
   Whether a `Tabs` panel is shown, and its name, tell the bar's value. So the engine keeps an
   owned place under its owner's privacy:
   - An owner that is not kept, because it is hidden, read-denied, or unreadable, takes
     everything under its places with it, as a hidden region would.
   - An owner whose value no output shows withholds its places' names. With places above
     the owner, an entry keeps them in `place` and says `isPlacePartlyWithheld`; with none,
     it has no `place` and says `isPlaceWithheld`, as in 2.14.0. No entry under them says
     whether its place is shown. This covers an owner that is secret, whose value is a hidden
     choice, whose choice list cannot be read, or whose read failed.
   - An owner is read whole, its fields right after its element, and **all of its callbacks
     finish before any entry under it calls one**, `getIsDisabled` and the other output
     callbacks included. Entries are read one at a time, by depth, and output keeps mount
     order. What needs every entry first, the text guard and the scrubber, applies after.
   - **Under the default policy, a masked place's label is never read.** Whether it can be
     read would otherwise decide whether an entry is shown, and a label that fails for one
     panel and not another would tell which is open. An app's own `canRead` is given the
     masked names, so it can deny by place. A masked label that fails then drops the entry,
     failing closed. That policy must not use a label getter whose failure depends on the
     owner's value.
   - The places above a masking owner stay in the path, so `Outer area > Same child` still
     resolves; `isPlacePartlyWithheld` says the rest is withheld. `isPlaceWithheld` keeps its
     2.14.0 meaning, that `place` is left out, so the two are never set together.
   - **Ownership carries through a composite.** A part registers no entry of its own, so
     inside an `AgentCompositeScope` `useAgentEntryNode` returns the composite's node, and a
     part's places, such as a `Tabs` part's panels, belong to the one entry the composite
     registers. A composite that is read-denied or hidden takes them along. A composite
     nested in another registers no entry either, but it registers a **region** for its own
     anchor, under the outer owner, and its parts' places sit under that region. So an inner
     anchor that is hidden or secret covers the inner composite's places, and one that is
     missing withholds them, while the outer entry's privacy, `canRead` included, still
     covers them all. The node is kept in the composite's existing state, so a composite
     outside a provider calls no more hooks than in phase 3. A place whose owner cannot be
     found (`owner={null}` inside a provider) is hidden, with everything in it, rather than
     left to the enclosing scope.
   - **Outside a provider, a component does no work for the bridge.** `useAgentEntryNode`
     keeps the node on the ref the seam already holds, so it adds no hook, and returns `null`.
     `Tabs` and `Accordion` then call master's hooks and the seam's, and nothing else: no
     `AgentOwnedPlaceScope`, no ref callback, no element map or capture, and no closure or
     prop for each item.
   - **Inside a provider, a component holds each panel and header by its ref**, in a map
     kept by its entry's node, never found by its id: an element that repeats the id, in the
     document, a shadow root, or a frame, must not stand in for it, and a panel taken out of
     the page still holds its marks. A tracked element that is missing throws, so the read
     withholds what is under it and the choice it names.
   - **One node per registry, made once.** A render can be thrown away, such as a transition
     to another registry that suspends. A render only adds the first node for a registry, and
     never replaces one, so a committed render in the old registry keeps its entry's ref.
   - **The provider is present from the first render.** A place wrapper renders only inside
     one, so adding or removing a provider above a component that is already mounted
     remounts the content its places own, such as a `Tabs` panel or an `Accordion` section.
4. **A place with no name adds nothing to a path**, such as a tab whose text is all hidden.
5. **Choices are rendered members.** Each choice of `Tabs`, `SegmentedControl`, `RadioGroup`,
   and `Accordion` is named by its element's whole name, as a person's tools compute it. A
   `RadioGroup` choice therefore includes its hint. A member with no element fails the
   choice list, and the value is withheld.
   - **A choice whose name is all hidden text is a hidden choice.** Its value is often a key
     built from the same text, such as a tab keyed `private-record` whose label is hidden. It
     is left out of the choices, and when it is the value, the value is withheld.
   - **A value that spells hidden text is withheld.** The hidden text a name leaves out stays
     inside the engine for the read, joined as the name's text is: a word that inline markup
     splits, such as `pro<strong>ject</strong>`, is one hidden word. A value, or a choice's
     value, that holds it, as all of it or as whole words, compared as the bridge folds names,
     is withheld and marked `isValueWithheld`, and the choice keeps its
     public label. An entry's withheld value is left out. A choice's reads `"[redacted]"`, so
     `AgentOutputChoice.value` stays a required `string`, as 2.14.0 published it. A selected tab keyed `partial-key` whose name is `General` plus a hidden
     `partial-key` shows `General` and no value. Places are not masked for it: a place shows
     a name, which holds no hidden text.
   - **A choice with no text at all stays, unnamed.** An agent cannot ask for it by name, and
     `expectAgentNamesUnique` reports it to the author, apart from every other failure.
   - Two choices with one name are ambiguous, and `expectAgentNamesUnique` rejects them.
6. **`Accordion` gains an optional `label`.** Given one, the sections sit in a named
   `role="group"`, so the bridge label is the accessible name. Without it, the accessibility
   tree is as it was, the accordion is unnamed, and `expectAgentNamesUnique` reports it.
   - Its value is the open sections' names, as the kinds table says, in mount order. The
     cores keep mount order, so a keyed reorder of `items` does not change it. The component
     keeps using stable keys inside.
   - **`act` must:** a write that names a section by an ambiguous name fails, and a section
     whose name is withheld cannot be named.
7. **A routed `Tabs` registers nothing yet.** Its tabs are links, which phase 5 registers.
8. **`expectAgentNamesUnique` asks the bridge.** Each entry's name, with its place first, goes
   through `query`, and the bridge's answer lists every entry the name fits. Of those, only
   the entries in the entry's own row count, because a step can name the row. So two
   `Remove` buttons in different rows pass, and `Tip` and `Custom tip` in one row fail.
9. **Measured cost.** The agent benchmark's settings screen, which uses `Tabs` and
   `Accordion`, was built with Vite in production mode before and after this phase. Its
   JavaScript went from 313,930 to 317,206 bytes, and from 98,609 to 99,856 bytes gzip
   (level 9): +1,247 bytes gzip for an app that renders no provider. The first review's fixes
   brought it to 317,409 bytes and 99,923 bytes gzip, +1,314 bytes gzip. The second
   review's engine fixes brought it to 317,552 bytes and 100,000 bytes gzip, +1,391 bytes gzip,
   and its component fixes to 317,610 bytes and 100,018 bytes gzip, +1,409 bytes gzip. The
   third review's fixes, which give a composite a node of its own, brought it to 317,697
   bytes and 100,051 bytes gzip, +1,442 bytes gzip. The fourth review's fixes, which give a
   nested composite a region and split out `AgentOwnedPlaceScope`, brought it to 317,783
   bytes and 100,091 bytes gzip, +1,482 bytes gzip. The fifth review's fixes, which split
   `useAgentEntryNode` from `useAgentEntry` and read a nested anchor once a pass, brought it
   to 317,807 bytes and 100,136 bytes gzip, +1,527 bytes gzip. The sixth review's fixes,
   which drop the element maps and the place wrappers outside a provider, brought it to
   317,818 bytes and 100,118 bytes gzip, +1,509 bytes gzip. The seventh review's fixes, which hold
   panels and headers by ref again inside a provider and keep one node per registry, brought
   it to 318,274 bytes and 100,313 bytes gzip, +1,704 bytes gzip. The eighth review's fix,
   which removes an instance's empty element map, brought it to 318,306 bytes and 100,333
   bytes gzip, +1,724 bytes gzip. The
   first review measured 596 bytes in the seam's registration and place code, and none in the name delegate. The
   composed-tree walk for marks is installed by the engine, so it is not in that build.
   Accepted for now. **Phase 5 must** include a size pass on the seam. Phase 5a did: the
   same build is 316,437 bytes and 99,623 bytes gzip, +1,014 bytes gzip. See "What changed
   when phase 5a was built".
10. **The `ui` browser suites prebundle the seam.** `ui` now imports
    `@charcuterie/logic/agent/react`, and the agent tests import `@charcuterie/logic/agent`.
    Each docs suite keeps its `optimizeDeps.include` in its own module, and CI checks the
    `ui-dom`, `requirements`, and Storybook lists against a cold run's optimizer, exactly: an
    entry found mid-run fails, and so does a listed entry that was not optimized. A cold run
    does not optimize the seam for the requirement suites, so their list leaves it out.
    - **Every entry resolves from `packages/docs`**, the configs' root. Vite skips an entry
      it cannot resolve there, with "Failed to resolve dependency", and then finds it
      mid-run. So `packages/docs` lists the runtimes it shares with `ui`, the seam included,
      as devDependencies at `ui`'s ranges.
    - **The Storybook check reads the cache `storybookTest()` owns**, at the repo root, with
      `--metadata-file`. The plugin and the Storybook presets add entries of their own, two
      under generated names (`setup-file.browser.3` and `setup-file.browser.4`).
      `optimizeDeps.storybook.js` lists them as `pluginOptimizeDepsInclude`, so they count as
      declared, and a Storybook upgrade that changes them fails the check.
    - **One gap remains.** `requirements-responsive` has no scenario yet, so it writes no
      metadata to check.
11. **Marks follow the composed tree too.** A mark on a wrapper around the slot an element is
    assigned to covers the element, and everything its entry owns, and an element no slot
    renders is hidden. A component with a closed shadow root names it through
    `AgentRegion`'s `getShadowRoots`, so its slots can be found. The walk ships with the
    engine and is installed by `createAgentBridge`, as the name computation is.
    - **The `getShadowRoots` contract.** Each read calls it once, before any other
      callback, and every mark, part mark, and name in that read uses what it returns. It
      must return the roots as they are when it is called, and throw when it cannot tell.
      A read cannot see a closed root that one of its own callbacks attaches; callbacks
      must not attach shadow roots.
      A throw, or a list that holds anything but a shadow root, withholds every entry under
      the region. A stale list is the one failure the engine cannot see: a root it leaves out
      reads as if it were not there, so what its slots hide reads as shown.

**Phase 6 must:** when an item's `agent` field hides a tab or a section, its panel or section
is a hidden place too. In phase 4, an item is hidden only when all its text is hidden. Its
place is then unnamed, and withheld when the hidden item is the current value. When it is
not, an entry in its panel still says the panel is not shown.

**Phase 5 must** add the source rule from "The components and the stories", as an
acceptance check: every `ui` component that calls a state-kind hook or renders a control
registers, contributes, or is on an exemption list with a reason. With four components
registered, the list would hold nearly every other component, so it lands with the phase
that registers most of them. Phase 5e added it: see "What changed when phase 5e was built".

## What changed when phase 5a was built

Phase 5 is split into small pull requests. Phase 5a is the seam's size pass and two engine
backstops from the phase 4 review. It registers no new component. None of it changes a
decision.

1. **The provider brings its own work.** A page that renders `ui`'s stock controls and no
   provider no longer loads the live descriptor, the descriptor keys, the node bookkeeping,
   the owned place scope, the marks context, or the element maps. This covers what a
   component reaches through `useAgentEntry`, `useAgentEntryNode`, their builder forms,
   `AgentOwnedPlaceScope`, and the element tracking. It does not cover a page that renders
   one of the seam's public scopes itself, with no provider: `AgentPlaceScope` still imports
   `usePlaceScope`, `AgentRegion` and `AgentRowScope` import `useScopeNode`, and
   `AgentCompositeScope` imports the live descriptor, so such a page includes that code.
   - `AgentRegistryProvider` installs that work, `AgentProvidedSeam`, in one module slot when
     it renders, which is before anything below it reads a scope, as `createAgentBridge`
     installs the name computation. `useAgentEntry`, `useAgentEntryNode`, and
     `AgentOwnedPlaceScope` read the slot only where a scope exists. The scope's shape is
     unchanged, so every published return type that names it is unchanged too.
   - `AgentOwnedPlaceScope` outside a provider renders its children and registers nothing.
     Inside one, it renders the place the provider brought, so adding or removing a provider
     above it remounts its children. Its published return type is unchanged.
   - `AgentMarksContext` has its own module, since only a region and a provider read it.
   - `providerOnlyCode.test.ts` pins the module graph: what a component's registration
     reaches through value imports is six small modules, and the provider reaches the rest.
     It reads the source from a fixed list of roots, so it does not see a new import in a
     `ui` file, and a harmless module split can fail it. A production build is the direct
     check, and it is not in CI. It covers one page, which renders only `Tabs`, `Accordion`,
     `RadioGroup`, and `SegmentedControl`. Built with Vite in production mode, that page with
     no provider has no code from `descriptorKeys`, `elementTracking`, `liveDescriptor`,
     `providedSeam`, `usePlaceScope`, or `useScopeNode`, and the same page inside a provider
     has code from all six. It was run for the first and second reviews' fixes. A page that
     renders a public scope directly is not covered: see above.
2. **Element tracking moved into the seam.** `trackAgentElement` and `requireAgentElement`
   are new exports of `@charcuterie/logic/agent/react`. They hold an element by ref, under its
   entry's node, its instance's id, and its key, as `ui` did. The provider installs the maps
   with the rest of its work. Without a provider, nothing is installed, and both throw.
   - A ref callback returns no cleanup, so React 18 logs no warning, and React 18 and React 19
     both detach it with a call with `null`. Each attachment is its own record, and a detach
     removes only its own callback's record, so a stale detach never removes a newer
     attachment, even of the same element.
   - One attachment store, `attachAgentElement` and `findAgentElement`, holds every tracked
     element. It is a plain module that needs no provider. The provider's tracking uses it,
     and so do the two functions `ui` still exports from `src/agentNames.ts`, where 4.32.0
     exported them, with 4.32.0's exact signatures and ref-callback contract. So the old
     `requireAgentElement` finds a panel a stock `Tabs` attaches, and the seam finds an
     element the old `trackAgentElement` attaches, as in 4.32.0. The stock controls reach the
     store only through a provider, so a bundle with no provider that does not import the
     old two keeps none of it.
   - A fixture checks the old two's signatures for exact equality, a test runs them in a fresh
     Node process, and a test mixes them with a stock `Tabs` and the seam, both ways. The stock components use the seam's,
     so a bundle that never imports the old two keeps none of their code.
3. **A descriptor can be built only inside a provider.** `useBuiltAgentEntry` and
   `useBuiltAgentEntryNode` take a function that returns the descriptor. A provider calls it
   once a render; with no provider, nothing calls it. `useAgentEntry` and `useAgentEntryNode`
   keep their published signatures and never call their descriptor, even one that is a
   function with the descriptor's fields. `Tabs`, `Accordion`, `RadioGroup`, and
   `SegmentedControl` pass one, so outside a provider they build no descriptor and no
   callback, as the eighth review asked of `Accordion`. The hooks are unchanged: one context
   read, one ref, and two layout effects. `agentOptOut.test.tsx` checks that each component
   passes a function and that nothing calls it without a provider.
   - **The bar is no agent work beyond the code before the bridge (`afbd7f6`).** `Tabs`,
     `RadioGroup`, and `SegmentedControl` track their tabs' or options' elements to move
     focus, with a closure and a ref callback for each item and a map write, as they did
     before the bridge. `agentOptOut.test.tsx` lists that focus tracking as its baseline
     exemptions. For `Tabs`, `RadioGroup`, and `SegmentedControl`, it checks the hook order,
     item props, and ref callbacks against `afbd7f6`. It allows map writes only into one
     focus map, each keyed by an item's key and holding that item's element.
4. **Smaller code in what remains.** One `requireAgentPart` in `ui` throws for every missing
   part, with the same message the seam uses. `readAgentName` returns a new hidden name before
   a bridge exists instead of a frozen shared one. `Accordion` reads its sections inside its
   `getElement`, and a ref or a section's props are left out with `&&` and a `null` spread.
5. **Measured cost.** The benchmark's settings screen, built with Vite in production mode, as
   in phase 4. Its JavaScript is gzipped at level 9. A part's cost is measured by replacing
   its module with a stub in the same build.

   | Build | Bytes | Gzip bytes | Over no seam |
   | --- | --- | --- | --- |
   | Before the bridge (`afbd7f6`) | 313,930 | 98,609 | 0 |
   | Phase 4 (`e066f9b`) | 318,306 | 100,333 | +1,724 |
   | Provider work on the scope | | 99,785 | +1,176 |
   | Descriptors built by a function | | 99,778 | +1,169 |
   | One missing-part helper in `ui` | | 99,742 | +1,133 |
   | Element tracking behind the provider | | 99,694 | +1,085 |
   | One shared message, no frozen name | | 99,642 | +1,033 |
   | `Accordion` capture read in `getElement` | | 99,635 | +1,026 |
   | Refs and section props left out with `&&` | | 99,628 | +1,019 |
   | Phase 5a, first draft | 316,456 | 99,627 | +1,018 |
   | After the first review's fixes | 316,437 | 99,623 | **+1,014** |

   | Part | Phase 4 | Phase 5a |
   | --- | --- | --- |
   | The seam's modules a component reaches | 756 | 260 |
   | `ui`'s element maps | 135 | 0 |
   | The components' own code: descriptors, place wiring, `Accordion`'s `label` group | 833 | 758 |
   | Total | 1,724 | 1,018 |

   The parts were measured on the first draft. After the first review's fixes, the total is
   1,014.

   The target was under 1,024 bytes gzip. The rest is the components' own code. Moving more
   of it would need a declarative descriptor that the provider reads, which is a larger API
   change than a size pass.
6. **A control that cannot be named keeps each source.** Its sources were walked, but only
   their joined text joined the hidden set. Now each source is its own hidden piece, with its
   hidden runs: each `aria-labelledby` target, its own `aria-label` and its content, the
   control's `aria-label`, each label, and the control's content. So a value that repeats one
   of two targets, or an `aria-label` that `aria-labelledby` overrides, is withheld. A backstop
   in the class of rule 6 of "One output projection".
7. **A secret entry and a masked place keep their hidden text.** A secret's choices are never
   read, and under the default policy a masked place's label is never read, so the names
   they would read left no hidden text. Now the engine keeps the hidden text inside the
   entry's element, for a secret or a choice list that failed, and inside each masked place's
   element. It calls no page callback for it but the `getElement` the pass reads anyway, so a
   masked label getter is still never called. A value elsewhere that spells that text is
   withheld. A name read from outside both elements is not covered; this is a backstop too.
   - Every masked place is read, whether or not an entry is registered under it, so an empty
     panel's hidden heading counts too.
   - A descendant with its own `aria-label` or `alt` stands for its content in a name, but not
     here: the walk goes on below it, so hidden text under a named wrapper counts too.
8. **The first review's other fixes.**
   - The entry's node in each registry is kept in a module `WeakMap` keyed by its latest-ref,
     not on the ref. React's development server renderer seals the objects `useRef` returns,
     so adding a field threw on a server render inside a provider, as in 2.15.0.
   - Fixtures pin what 2.15.0 and 4.32.0 published: a scope value built from `composite`,
     `parent`, and `registry` for each scope's return type, `Parameters<typeof
     useAgentEntry>[0]["kind"]` for both entry hooks, and the element tracking at `ui`'s source
     path.

## What changed when phase 5b was built

Phase 5b registers the DOM-owned controls. It reads and registers only: no verb acts until
phase 7. `Picker`, `CatalogPicker`, row scopes, and `DataTable`'s `getRowLabel` are later
parts of phase 5. None of it changes a decision.

1. **Each control is one entry, owned by the DOM, with its design kind.**

   | Component | Kind | Value it reads |
   | --- | --- | --- |
   | `Button`, `IconButton` | `button` | none |
   | `Checkbox` | `checkbox` | the input's `checked` |
   | `Switch` | `checkbox` | the switch's `aria-checked` |
   | `Slider` | `number` | `aria-valuenow`, with `aria-valuemin`, `aria-valuemax`, and its `step` |
   | `Field` around a `<textarea>`, or an `<input>` it renders as `text`, `search`, `email`, `url`, `tel`, or `password` | `text` | the element's `value` |
   | `Field` around an `<input>` it renders as `number` | `number` | `valueAsNumber`, with `min`, `max`, and `step` |
   | `TextLink`, `ButtonLink`, `UnstyledLink` | `link` | `href` |
   | a routed `Tabs` | `link`, one for each tab, with component `Tabs` | `href` |

   - The entry reads its element when an agent reads, never in a render. Its name is always
     the element's accessible name through `readAgentName`, from its own sources, with hidden
     text removed. A `Field`'s `label` names it only while the page shows that label: a label
     hidden with `display: none` names nothing.
   - **Own sources only.** All DOM-derived agent text, an entry's name, a composite's choice
     labels, a place's label, a description, and an error, comes only from sources that belong
     to the component that registered it, by element identity, never by what an element looks
     like:
     - the element's own content, its own `aria-label`, and an `alt` inside it;
     - the `<label>` elements that point at it or wrap it;
     - the label, description, and error parts its component tracks: `Slider` and `Switch`
       pass the label they point `aria-labelledby` at, `Field` passes its `<label>`, and
       `Field` and `Checkbox` pass their description and error;
     - for a composite, each choice's own member element and that element's own sources, so a
       tab names its choice, and a panel's place is named by its own tab.

     An `aria-labelledby` target that is the element, inside it, one of its `<label>`
     elements, or one of its label parts is its own.
   - **Any borrowed reference withholds the whole name, choice, or place.** Any other
     `aria-labelledby` target is borrowed. The string is withheld whole: a name is `""` with
     `isNameWithheld`, a choice is a hidden choice, and a place has no label and sets
     `isPlaceWithheld` or `isPlacePartlyWithheld`. This rule is for names, choices, and places
     only. A tracked description or error is not a name: it is read as its own rendered text,
     and its naming attributes are ignored (see below).
     The name never falls to a later source, such as the control's own `aria-label` or
     `<label>`. No part of it is filtered, and whether it is private is never asked: it is
     simply not used. So no string depends on what the read finds later, or on the order
     entries mount. Another control's read of an element, such as a composite's choice named
     by a slider, sees none of that slider's label parts, so it is withheld too. Only the
     private text in it joins the hidden set (see "Private text is withheld everywhere"
     below): a withheld heading `Email` blanks nothing else that says `Email`.
   - **Own sources still respect marks.** When an own source outside the element, its
     `<label>` or a tracked part, sits under `data-agent-secret` or `data-agent-hidden` that the
     element is not under too, the whole string is withheld the same way. A caller's
     `trackAgentControlPart(ref, "label")` is held to the same rule.
   - **Own sources in a masked place are withheld at the end of the pass.** Masked places are
     the places under an entry whose value no output shows, or a hidden one. A string whose
     own source outside its control sits in one is withheld as a borrowed one is. The read
     does not decide this while it reads a name, since a later owner can mask a place that
     holds a `<label for>` of an earlier control, such as a stock tab. Each name, description,
     error, choice name, and place label notes which elements outside its control its own
     sources sit in, and final projection withholds it once every owner has run and every
     masked place is known. `canRead` sees the page form, which never depends on masks, so a
     late mask changes no policy answer and causes no second pass. A known limit, left for
     phase 6: when a label in a later masked panel withholds an earlier tab's selected choice,
     the panels can still tell which tab is open, since what a panel holds keeps its `place`
     and its `isShown`.
   - **A tracked description or error is the part's own rendered text, read relative to its
     control.** It is never a name computation: no `aria-labelledby`, `aria-label`, `<label>`,
     or `alt` on the part or inside it is followed, so what a person reads in the part is all
     it gives. Its marks are judged from the registered control, as a label part's are, never
     from the part itself: a part under `data-agent-secret` or `data-agent-hidden` that the
     control is not under gives nothing, and marked or hidden text inside a part is left out of
     it, as it is for a name. This holds for parts outside the control and for marked spans
     inside it. A part outside the control notes where it sits for the mask check, and every
     source it read is checked again when the read ends.
   - **Descriptions and errors come only from tracked parts**, by element identity. The
     `aria-describedby` attribute is not read for output: an external id in it contributes
     nothing and withholds nothing, so a `Field` whose `aria-describedby` lists its own
     description and error and an id elsewhere still shows its own description and error, and
     never the text that id points at. `aria-labelledby`, `aria-label`, or `aria-describedby`
     on a tracked part is not followed either.
   - **Private text is withheld wherever the page repeats it: the echo check.** Each read keeps
     the private text it left out: text under `data-agent-secret` or `data-agent-hidden`, other
     hidden text, all of the text of a part marked whole, and all of the text of a secret
     entry's tracked description and error. The engine keeps a secret entry's parts from the
     part elements its `getElement` noted, a composite's contributing controls' included,
     without calling `getDescription` or `getError`. Private text is kept as each element's own
     joined text, with adjacent text nodes in it coalesced into one run, and as the whole part's
     joined text, so a bold fragment the page repeats on its own is caught as well as the whole
     sentence. A bare text node that is a slice of a longer run in the same element is never
     kept, so the `8` that `Must be {8} characters` renders on its own blanks nothing. A
     part's private text is collected as the part is read for output: its rendered text alone,
     so an `aria-label` or `alt` inside it neither adds a word nor hides the text it labels.
     Every builder of private text reads its source the way output reads that source: names
     with their naming attributes, and tracked parts as rendered text. A control named by
     another source, such as its own `aria-label`, still keeps its content's hidden text, as
     one named by its content does: an `IconButton`'s hidden icon text is private too. So is
     hidden text below a descendant's own shown label, such as a `role="img"` span's, though
     the label alone gives the name. A hidden element's naming attribute and its rendered text
     are kept as two phrases, as well as joined. The hidden text kept from a secret entry's
     element, whose choices are never read, includes text under a `data-agent-secret` mark
     nested inside that element.
   - **Words are set apart as Chromium's own name sets them apart.** A `<br>` sets words
     apart, in parts and in names, only when it is itself shown and not private, by the tests a
     text node passes, and it is checked again when the read ends. An element that is not
     inline, by its computed display, sets its text apart whether or not it gives any. So a
     flex item that holds only a hidden `<br>` still sets words apart:
     `One<span aria-hidden="true"><br></span>Two` in a stock `Button`, a flex box, is
     `One Two`, and `North<span></span>South` there is `North South`. The same markup in an
     inline span, such as in a field's description, gives `OneTwo`. An element with
     `display: none`, such as one with the `hidden` attribute, renders no box, so neither it nor
     anything inside it sets words apart: `Left<span hidden>…</span>Right` is `LeftRight`. Its
     hidden text is still kept. The page's own name keeps a private `<br>`, as it keeps private
     text. Tests check these names against Chromium's
     accessibility tree, read through the DevTools Protocol.
   - At final projection, a value, a choice's value, a choice's
     label, a description, an error, or a place label that spells any of it, as whole words or
     as all of it, is withheld: a value or choice value with `isValueWithheld`, a choice as a
     hidden choice, a description or error left out with `hasError` kept, and a place label as
     one withheld. Rule 19's guard checks every computed name against it too, and the whole-path
     guard checks each joined place path, so `Area > Vault` is withheld when `Area Vault` is
     private. Plain text a name declined to borrow is not private and joins nothing.
   - **The echo check is a backstop, like rule 6's scrubber, not one of rules 1 to 5.** Rules 1
     to 5 decide what the bridge itself may emit. The echo check only catches private text that
     the page itself renders again somewhere that is not private, and only when it matches a
     kept piece or joined run as whole words, or as all of the text. Text the page rewords,
     splits differently, or spells inside a longer word is not caught. **Secret values are not
     in the echo set.** Rule 6's scrubber replaces an exact secret value of 4 or more characters
     in every emitted string, descriptions, errors, choices, and places included. A shorter
     secret value is covered only by rule 19, and only in computed names. Adding secret values
     as echo phrases would blank whole descriptions over a one-character secret.
   - **Own text inside the element keeps phase 4's rules.** Hidden text gives nothing. Text
     under `data-agent-secret` inside the element that the element does not render under too
     gives nothing either, and joins the hidden set: a control inside a secret region keeps its
     own name, and a tab labelled `Restricted <span data-agent-secret>Zone</span>` is named
     `Restricted`.
   - **`canRead` sees the page's own names**, as rule 11 of phase 2 says, for owners and leaves
     alike: every source, borrowed text and private text included, hidden text left out. The
     page form and the own-source form of a name come from the same callback call, so a name
     the callback read that is withheld gives `canRead` its page form, and so does one whose
     every word is private and that shows as `""`, such as a `Button` whose text is all under
     `data-agent-secret`. Each source the page form read is checked again at the end of the
     read, as the output form's are, so a fallback `aria-label` that a later callback changes
     inside a shadow root throws the pass away, and an owner whose
     `aria-labelledby` points at `Restricted Owner` is denied by a policy on that name even
     though its own `aria-label` says something else. A place's label carries both forms in the
     same way. So an exact deny on `Restricted Zone` still denies what that tab's panel holds.
   - **What this costs an app.** Markup that names a control only through an `aria-labelledby`
     outside it no longer gives the agent a name: the agent uses the ref and the place. This
     is the safe direction. Every stock component names itself from its own sources in every
     viewport, which `agentOwnSources.test.tsx` checks. A component that later registers a
     control named from outside, such as a `Menu` named by its trigger, makes that element its
     own tracked part. Phase 6's policy work may let an app opt in to borrowing.
   - **The read stays one pass.** Each callback runs once a read, an owner's all finish before
     any entry under it calls one, and each name and each source is sampled under its own key.
     Nothing sampled depends on a masked place, since masks are applied at final projection, so
     a place a later owner masks leaves every earlier sample valid and causes no second pass.
     So a read whose samples all agree at its end, as they do on a page that does not change
     while it is read, takes one pass. A read whose samples disagree, because the DOM or a
     callback changed during it, is read again once, and then fails closed. A control's own name, read with its label parts, is sampled apart from another
     control's read of the same element.
   - **A name from the element's own visible `<label>` text is its author's label**, as
     `Field`'s `label` string was before the DOM read it. Rule 19 checks a computed name for
     every secret at any length, so a one-character password would blank any computed name
     that holds the character, even after the field is cleared. A label name is not computed,
     so only a secret long enough to scrub changes it. A descendant's `aria-label` or an
     image's `alt` inside the label can say anything, such as what was typed, so a label name
     with one is computed. A name from `aria-labelledby`, `aria-label`, or the element's own
     text is still checked as rule 19 says.
   - A control is disabled when it matches `:disabled`, has `aria-disabled="true"`, or renders
     under `inert` in the composed tree, a shadow host included. The seam asks the engine
     through `readAgentMark`, which the engine installs, as it installs `readAgentName`; before
     a bridge exists it fails closed. The engine logs each answer with the page's marks, so
     `inert` that a later callback sets inside a shadow root throws the read away. A control
     is read only when it is `readOnly` or has `aria-readonly="true"`. The engine then offers
     no verbs.
   - `Field`'s kind is the type its clone renders, with the clone's precedence: a `type` the
     spread copies, an own and enumerable one, wins, even one whose value is `undefined`,
     which renders a text input. The type is read as the browser reads it: ASCII letters in any
     case, as HTML folds an enumerated attribute, and a type HTML does not know, `""` included,
     is `text`. `checKbox` with a Kelvin sign is `text`, not a checkbox.
   - `Field`'s and `Checkbox`'s description, and `Field`'s error, are the text of the elements
     the component renders for them, held by ref. A secret entry reports only whether it has
     an error. A password `<input>`, or a secret `autocomplete` token, is secret, as the engine
     already decided.
   - `IconButton` renders its button itself, through `Button`'s new `useButtonElement`, so its
     one element is one entry with component `IconButton`. `AnchorLink` registers nothing,
     since the link that renders it registers already. `Field` around any other child, such as
     a checkbox `<input>` it leaves a checkbox, a `Picker`, or a `Button`, registers nothing.
   - **`Picker`'s and `CatalogPicker`'s triggers register nothing until phase 5c.** Each
     trigger's name says the chosen value, which only the picker may report, under its choice
     policy. Their accessible names are unchanged. `CopyButton` is a `Button`, and
     `SearchInput`'s clear button is an `IconButton`, so each registers. `BadgeButton`,
     `RangeSlider`, `MarkdownEditor`, and `SearchInput`'s own `<input>` do not register yet.
   - Phase 4's note 7, that a routed `Tabs` registers nothing, is now done: its tabs register as
     links.
   - A link that an app's `RouterLinkProvider` renders gets a `ref` only when the caller gave
     one or a provider registers it, so with no provider it gets exactly the props it got
     before the bridge. Inside a provider, a router link that does not pass `ref` to its `<a>`
     leaves the element unattached, so its entry is withheld: it fails closed.
   - The links inside `HtmlView`'s retained HTML are `TextLink`s, so they register too, under
     the same output rules as every name. `html-view` and both editors now reach the seam,
     which reaches only `react`; `sourceRules.test.ts` records it.
2. **Three seam hooks: `useAgentControl`, `useBuiltAgentControl`, and
   `useNativeAgentControl`.** Each takes the caller's own ref and returns the ref to put on
   the element. Without a provider, each returns the caller's ref itself and does the same
   work as `useAgentEntry`: one context read, one ref, and two layout effects. The arguments
   are plain values, so a list of links builds nothing for each link, and `Field` makes no
   closure. `useAgentControl` with a `null` kind registers nothing, inside a provider too.
   `useBuiltAgentControl`'s function runs only inside a provider, and returning `null`
   registers nothing. `useNativeAgentControl` takes the child element and the slot props
   the clone spreads over it, and tells their kind apart only inside a provider.
   - Inside a provider, the returned ref is a callback, the same one while the caller's ref
     stays the same, so React attaches it once. It holds the element in a module `WeakMap`
     keyed by the entry's latest-ref, and passes it on to the caller's ref as React would: an
     object gets `current`, and a callback gets the element, then its cleanup or `null`. It
     returns no cleanup, so React 18 logs no warning. Each attachment is its own record, so a
     stale detach never removes a newer one, and a missing element fails closed.
   - `trackAgentControlPart` takes the returned ref and a part, `description`, `error`, or
     `label`, and returns the part's ref callback. A `label` part is the control's own name
     source. A component calls it only when the hook returned a ref, so a page with no
     provider does no more than test that ref.
   - The DOM reader, the ref tracking, and the native kind check live in `controlTracking.ts`,
     which only the provider reaches. `providerOnlyCode.test.ts` pins it.
3. **The bar holds.** `agentOptOut.test.tsx` checks each control against the code before the
   bridge plus the seam hook: the exact hook order, no map writes through the unmount, no
   ref callback, no build, no part asked for, and the caller's own ref passed through by
   identity, in the same callback sequence as a plain element under `StrictMode`. An injected
   router link gets exactly its pre-bridge props, with no `ref` key unless the caller gave
   one. A routed `Tabs` keeps its items' props and hook order. Each picker's trigger calls the
   seam hook once a render with no kind and keeps the overlay's own ref. A server render
   inside a provider registers nothing and sets no ref, in development and production.
4. **Measured cost.** `benchmarks/agent/size/controls.html` renders one of each control above,
   with no provider: a routed `Tabs`, a text `Field`, a number `Field`, `Checkbox`, `Switch`,
   `Slider`, `TextLink`, `ButtonLink`, `UnstyledLink`, `IconButton`, and `Button`.
   `pnpm --filter @charcuterie/agent-benchmark size`, after `pnpm build`, builds it and the
   settings screen with Vite in production mode and prints their JavaScript, uncompressed and
   gzipped at level 9.

   | Screen | Phase 5a (`6048d8b`) | Phase 5b | Over phase 5a |
   | --- | --- | --- | --- |
   | Settings | 316,437 bytes, 99,623 gzip | 317,193 bytes, 99,940 gzip | +317 gzip |
   | Controls | 246,862 bytes, 76,868 gzip | 247,923 bytes, 77,324 gzip | +456 gzip |

   Each component's part was measured with `node size/measure.ts --source
   size/controls.html`, which builds the library from source, by restoring that component's
   phase 5a file. From source, the screen is 76,912 gzip bytes before and 77,348 after
   (+436). The seam hook module's part is what is left of that total, since gzip does not
   add exactly. Restoring every `ui` file gives the phase 5a size exactly, so the seam's new
   code costs a page nothing until a component uses it. `Button` cannot be restored alone,
   since `IconButton` and the picker triggers import its new `useButtonElement`; restoring
   those files with it gives 36 bytes for `Button` and `IconButton` together, the sum of their
   rows.

   | Part | Gzip bytes |
   | --- | --- |
   | The seam hook module, once for every control | 173 |
   | `Field` | 47 |
   | `Slider` | 32 |
   | `TabLink` (a routed `Tabs`) | 30 |
   | `Button` | 28 |
   | `TextLink` | 26 |
   | `Checkbox` | 23 |
   | `ButtonLink` | 23 |
   | `UnstyledLink` | 23 |
   | `Switch` | 23 |
   | `IconButton` | 8 |
   | Total, from source | 436 |

   `Field`, `Slider`, and `Switch` each pass their label as a `label` part, which is 1, 22,
   and 9 of their bytes. The settings and controls builds have no code from `controlTracking`, and the same
   controls screen inside a provider has it. The first review's reconstruction of the
   controls screen measured +417 against this branch's first head, and the first draft here
   measured +397; the committed screen is the figure from now on.
5. **Tests.** The bridge tests are `*.agent.test.tsx` files and the seam's browser tests.
   Open question 3 has no recommended default, so no Gherkin scenario is added. Each test of
   a hidden or read-denied control has a visible, readable control beside it that registers,
   so an empty registry cannot pass it.
   - React 18.3 and React 19.2, development and production, were checked outside the
     repository: the seam hooks on native elements, and `ui`'s controls under React 19, since
     `ui` needs React 19. Every entry read as expected, the caller's refs got the element and
     then `null`, an unmount emptied the registry, and nothing was logged. A server render
     registered nothing and set no ref.
   - The fixtures pin each changed component's type exactly, at the root and at its source
     path, `Picker` and `CatalogPicker` included, and compile against 2.15.0 and 4.32.0,
     against 2.16.0 and 4.32.1, and against this head. The pickers' emitted declarations are
     byte for byte those of 4.32.0 and 4.32.1. `phase5bConsumer.tsx` pins the new seam
     exports and `useButtonElement` against this head alone.
   - `expectAgentNamesUnique`'s test of a name past the snapshot's limit caps a three-entry
     snapshot over real queries. It catches the same ambiguity in a few milliseconds, where
     a page of 102 entries took up to 6 s on CI; the test beside it still reads a real cap.

## What changed when phase 5c was built

Phase 5c registers `Picker` and `CatalogPicker` as composites. It reads and registers only:
no verb acts until phase 7. Row scopes and `DataTable`'s `getRowLabel` (5d), and the
source-rule acceptance check and the consumer measurement (5e), are later parts of phase 5.
None of it changes a decision. It replaces phase 5b's interim rule that a picker's trigger
registers nothing.

1. **Each picker is one `singlePicker` entry, owned by its caller.**

   | Field | `Picker` | `CatalogPicker` |
   | --- | --- | --- |
   | Component | `Picker` | `CatalogPicker` |
   | Anchor | the trigger | the trigger |
   | Name | its `label` prop | its `label` prop |
   | Value | its `value` prop, or `null` when no option matches it | its `value` prop, or `null` when no item matches it |
   | Choices while open | each option the list renders, in its order, named by the option's own element | each row the panel renders, in its order, named by the row's own element: its label, its description, and its group |
   | Choices while closed | the chosen option, named by the text the trigger shows | the chosen item, named by the text the trigger shows: its label |
   | Description and error | the `Field`'s around it | the `Field`'s around it |
   | Actions | `setValue` | `setValue` |

   - **The trigger is the anchor.** It stays mounted while the panel opens and closes. The
     entry takes its marks and its disabled state from it: `disabled`, `aria-disabled`, or
     `inert` above it.
   - **The trigger's name never names the entry.** It is `"<label>: <chosen>"`, so it says
     the chosen value. The entry is named by the author's `label`, and the chosen value
     reaches the output only as the value and a choice, under choice policy and the output
     projection. The trigger's text is read as a choice, from the trigger's own content, and
     never as free text: a chosen member whose text is all hidden is a hidden choice, and the
     value is withheld.
   - **A chosen member the panel does not render is still a choice.** A closed panel renders
     no members, and an open `CatalogPicker` renders only the rows of the tab it shows. In
     both cases the chosen choice is named by the text the trigger shows, after the members
     the panel renders, which come in the order the page renders them. So a closed `CatalogPicker`'s one choice is its label alone, while the
     same item's row is named by its label, its description, and its group.
   - **A `Picker` option whose label shows no text is a choice named with no text.** Such
     a label is legal: an empty string, an empty fragment, whitespace, or a decorative icon,
     with `textValue` naming the trigger, as `"<label>: <textValue>"`. Chromium names the
     option with no text. Every rendered option is read from its own element, with its marks
     and the read's recheck, as any other option is: one whose content gives no text is a
     choice named `""`, not a read failure, and one marked hidden, by its text or as a whole,
     is left out. The selected option's check mark is master's `aria-hidden` text node,
     unchanged. The list tracks it in the link, and the read names each option through
     the new `readAgentNameExcluding(element, excluding)`, as Chromium leaves it out of the
     option's name. It was an `excluding` option of `readAgentName` until the final SemVer
     audit. The name never reads the excluded element, or anything under it, by any route:
     the option's content, an `aria-labelledby` target, or a `<label>`. So none of its text
     is shown, counts as hidden, withholds a value, or is checked again. The fifth review
     found that a target in it was still read, since only the content walk skipped it; now
     the targets and labels in it are dropped before anything reads them, and an
     `excluding` that is not strictly inside the element, including the element itself,
     excludes nothing. The sixth review found one more route: a slot's flattened assigned
     nodes skip every slot forwarded into it, so an excluded slot forwarded through a
     nested shadow root was still read. The seventh review found that checking each
     flattened node's composed chain backward missed a slot in a closed root no region
     names, and stopped at the depth limit. So a slot's content is now found forward, as the
     DOM's "find flattened slottables" does: its assigned nodes, or else its fallback, with
     each slot among them entered in turn, and an excluded node skipped before it is
     entered. A slot whose assigned nodes are all excluded gives nothing, since its fallback
     does not render. Slots nested deeper than the limit give no text, and make only that
     name hidden; none of their text is kept, so nothing else is withheld for it. The
     eighth review found four more gaps in that walk, and one in the check that an excluded
     element is inside the named one. So each slot is now read as an element, one level at a
     time: its assigned nodes, or else its fallback. An excluded slot is skipped before
     anything it forwards is read, and a slot's display sets words apart, as a block
     element's does and as Chromium's name does, for a `display: contents` slot too. Each
     name read also knows every shadow root above the element, closed ones included, since
     code that holds an element can reach them; a slot that forwards into the element's
     tree is in one of those or in a tree below the element. So a forwarded node's chain
     passes through each slot, and a slot's `aria-hidden`, `data-agent-hidden`, or
     `data-agent-secret` covers what it forwards, and an element assigned through a closed
     root above counts as inside. Only an HTML `<slot>`, in any realm, forwards; an SVG
     element named `slot` is an ordinary element, and an SVG element outside any `<svg>`
     renders nothing. The ninth review found five more gaps. The roots a read adds are now
     logged for each element it names, and the end of the read checks them again from the
     DOM, so an element moved into another closed root during the read is read again in
     that root, never judged by the roots it left. Under SVG, text renders only below the
     elements whose children SVG draws, `svg`, `g`, `a`, `switch`, `text`, `tspan`,
     `textPath`, and `foreignObject`, and below an `<svg>`'s own `<title>`, which names it
     in Chromium too; a source under any other SVG element, such as an unknown `slot`, is
     hidden. Chromium's name leaves out most SVG content, `<text>` included, so the engine
     keeps reading what SVG draws there and differs from Chromium on purpose. A slot's own
     `aria-label` does not stand for what it renders, since a slot has no role. The content
     walk keeps its own stack, in the order a recursive walk reads and logs each node, so
     no depth exhausts the call stack; it reads 4,096 levels, as the chain walks do, below
     which a branch gives nothing and the name counts as hidden, while its siblings keep
     their text. An excluded element is skipped before the depth is checked. The tenth
     review found six more gaps. The end of a read now also asks each region for its shadow
     roots again, and each element whose own root the read entered for that root again, so
     a closed root attached during the read, which its region then names, makes the bridge
     read again with that root. Whether SVG draws an element is checked before any name
     source, so an SVG `slot`, `use`, `symbol`, `defs`, `mask`, `clipPath`, or `pattern`
     gives nothing, its own `aria-label` included. SVG draws the children of `svg`, `g`,
     `a`, `text`, `tspan`, `textPath`, and `foreignObject`, and of a `<switch>` only its
     first container or graphic child whose `requiredExtensions` and `systemLanguage`
     hold, as Chromium lays it out. A `<title>` or `<desc>` of any drawn SVG element is
     read: a title gives its text as its parent's content, as Chromium's name of an SVG
     `<a>` does, and a desc gives text only where a name points at it. A slot's own
     `aria-label` or `title` is skipped on every path, an `aria-labelledby` target
     included. The test helper that reads Chromium's name no longer marks the element with
     an attribute, which page code can copy and text can spell: it resolves the element
     itself through a temporary global, and reads one element at a time. The eleventh
     review found more cases where the engine's copy of SVG's drawing rules disagreed with
     Chromium, such as its `systemLanguage` matching. So the engine no longer copies what
     decides whether something renders: it asks the browser. A source is shown only when
     the browser laid it out: an element needs a client rect, of any size, and
     `checkVisibility`, with offscreen `content-visibility: auto` content skipped, must
     pass; the stricter of the two decides. A `<title>`, a `<desc>`, and a
     `display: contents` element, a slot by default, have no box, so each is judged by the
     element it renders under. Text that holds more than white space needs a client rect of
     its own too, unless it is a title's or desc's, so light-DOM text that a closed root no
     region names renders in no slot gives nothing. Three cases layout does not answer are
     judged so as to show less: text directly in a closed `<details>`, text directly in a
     `content-visibility: auto` element outside the viewport, and a `<use>` with an empty
     box, which draws nothing. What is under a `<select>` or a `<textarea>` is judged by the
     control's box, since the control draws it. Under a closed panel the control shares,
     nothing is laid out, so layout is not asked there, and a source under an SVG element
     is hidden. The `<switch>`, `systemLanguage`, and `requiredExtensions` code is gone. In
     a DOM with no layout, such as jsdom, every source is hidden. A region's
     `getShadowRoots` now runs a second time at the end of each read, while the document's
     observer still watches, so a document change it makes then makes the read run again;
     the callback must have no side effects. The test helper that reads Chromium's name now
     throws when the element leaves the document during its read. Each protocol round
     trip is slow on a busy CI runner, so the helper now reads a batch of elements in two
     round trips each, the accessibility node and then the node it describes, plus one or
     two for the batch, where it took seven for each element; the largest Chromium
     comparisons read one batch, and the layout comparison is three tests. The twelfth
     review found that the no-layout fallback applied where layout could answer, such as
     under an onscreen `content-visibility: auto` element, and let through what layout
     would have hidden. Now the fallback applies only under a closed panel the control
     shares, `hidden`, `display: none`, or `content-visibility: hidden`, and only after
     layout has failed; there it fails closed on what layout would have caught: anything
     under SVG, HTML in a `foreignObject` included; anything in a closed `<details>` but its
     summary; an element no slot renders, which the browser gives no computed style; and
     text whose parent may hold a closed root no region names, a custom element, or an
     element with a child named for a slot or one with no computed style. A built-in
     element with such a root, holding text alone, cannot be told apart from one with no
     root, so there its text shows: under a closed panel, a `div` whose closed root has no
     slot gives its light-DOM text, which Chromium does not render. Script cannot find a
     closed root on a built-in element without changing the page. In every case, laid out or not, text, a
     `display: contents` element, and a `<title>` or `<desc>` are drawn only where the element
     above them draws them: a closed `<details>` draws only its summary, an offscreen
     `content-visibility: auto` element nothing, and a `<title>` or `<desc>` only its own
     text, never an element inside it, where Chromium also reads that element's text. With no
     layout engine at all, such as in jsdom, every source is hidden. Each read now asks the
     browser about each element once, and keeps each element's live computed style, and a
     text node's rect is measured once for each parent, since a parent renders all its text
     or none, and not at all in a parent that cannot hold a shadow root. Reading 500 options
     through a bridge, with its end-of-read check, took about 92 to 108 ms at `50903c4`, 155
     to 176 ms at `ab71d62`, and 129 to 145 ms now; with an SVG title in each option, about
     152 to 209, 220 to 244, and 201 to 232 ms. The rest is one text rect for each parent,
     which finds light-DOM text no slot renders. The Chromium helper now checks that every
     element is still in the document after its last round trip. A document with no
     browsing context, made by `document.implementation.createHTMLDocument`, has no window,
     so every source is hidden as not rendered; a window whose document element has no
     client rect, as jsdom's, has no layout engine, and every source is hidden there too.
     The tests for both now run in Chromium, and `jsdom` is no longer a dependency. A
     `content-visibility: auto` region that skips its content hides every source in it, as
     Chromium's accessibility tree does. Text, or a `display: contents` element, directly in
     such a region has no box to ask, so the first element with a box that the region
     renders, through `display: contents` elements, filled slots, and open roots, answers
     for it: the region skips when that element passes `checkVisibility()` and fails
     `checkVisibility({ contentVisibilityAuto: true })`. Before, only a region in the
     viewport drew such text, so text in a `display: contents` element just below the fold
     was hidden where Chromium showed it. The fourteenth review found that a guess from the
     viewport for a region that renders no such element, within one viewport's width and
     height of it, as Chromium lays regions out, showed text that a clipping element above
     the region, an `overflow: clip` or `overflow: auto` element or another region, kept
     Chromium from laying out. Counting every such region as skipping hid the label of an
     onscreen `<li style="content-visibility: auto">Label</li>`, a common long list, and a
     check that the region was strictly onscreen after every clip above it missed cases the
     fifteenth review found: a scroll during a read, which layout sees at once and Chromium
     draws frames later; a mirrored frame; and `::details-content` as the clip. Chromium's
     `contentvisibilityautostatechange` came next: a region with no element to ask followed
     the state Chromium last reported. It fires after a rendering update, when a region
     starts or stops skipping and once for its first state, and it is not composed. The
     sixteenth review found that a kept state goes stale: a region moved into a shadow root
     or a frame that was not yet listened to, a region made `hidden`, moved, and made
     `auto` again, for which Chromium sends nothing, a page listener that stops the event,
     and a panel closed with `display: none`. So no state is kept. A region that renders no
     element with a box counts as skipping, always, and its text is hidden, even where
     Chromium shows it. **In a `content-visibility: auto` region, put the label inside an
     element, for example `<li style="content-visibility:auto"><span>Label</span></li>`. A
     region that holds only text has no element the bridge can ask, so its text is hidden.**
     A region with such an element follows `checkVisibility`, which Chromium answers as it
     lays the region out at the moment of the call. Chromium's accessibility tree keeps the
     name it read while a region drew after the region starts skipping, until its content
     changes, so a region drawn and then skipped can be named there and hidden here.
     Each protocol round trip took about 0.6 to 1 s on CI, so the Chromium helper now sends
     every element's round trips in a batch at once, and the slowest parity tests, the
     words-apart one and the display-values one, which took up to 22 and 19.6 s there, are
     each split in two or four. The Chromium helper's deep-page tests built 4,200 nested
     slots and took up to 19.5 s on CI; `DOM.getDocument` already fails past about 135
     levels, so they build 300, and each checks that `DOM.getDocument` fails for its page.
     The deep-content name test is split in three. Before, the read took the check mark's `✓` for hidden text,
     so opening the picker turned the accepted choice into a hidden one and withheld the
     value. The third review drew the mark as CSS generated content instead, but a
     consumer's Tailwind, built from the packed `dist`, does not generate that rule, since
     the build emits the glyph as `\u2713`; there the mark measured 0 x 0. So the option's
     DOM, its `textContent`, and its look are master's again, for every `Listbox`. The trigger renders no
     value text for an empty string, on purpose, so while no rendered option names the
     chosen one, its choice is named with no text; text missing for any other reason still
     fails closed. One limit is the engine's, and fails closed: a visible choice that repeats
     a hidden choice's label is hidden too (`splitChoices`), and a hidden choice's label is
     `""`, so while the list shows a hidden option, an option with no text is withheld with
     it.
   - **The portaled panel anchors its own part.** It does not render under the trigger, so
     the trigger's marks are not its marks. A panel under `data-agent-hidden` gives no
     members, and the chosen choice comes from the trigger. A shown panel under
     `data-agent-secret` makes the whole entry secret, as a composite's part does. The engine
     keeps a secret's text for the entry after the mark is gone, as it does for any secret.
     As in a composite, a hidden panel is ignored before its secret mark is read: a panel
     under both marks gives nothing, never makes the visible trigger's entry secret, and
     leaves no secret history for it.
     `readAgentMark`, now exported from `@charcuterie/logic/agent/react`, reads the panel's
     marks in the composed tree, as the engine's own checks do.
   - **A `Field` around it lends its description and error.** A `Field` tracks its
     description and error for the element its ref reaches, here the trigger. Inside a
     provider, `useNativeAgentControl` around a child that registers its own entry now
     tracks that element as a part host, with no entry of its own, when its new optional
     `hasParts` argument is `true`; `Field` passes it when it has a description or an error.
     Without it, the hook returns the caller's ref, as in 2.17.0. The picker reads the
     parts with `readAgentControlParts(trigger)`, new in `@charcuterie/logic/agent/react`,
     from its `getElement`, and reports them as a `Field`'s own text control does: a secret
     entry reports only `hasError`. Before, the picker's entry had no description and no
     error. `readAgentControlParts` runs only inside an agent read, as a descriptor callback
     does, and throws anywhere else, after a provider has rendered too. The host holds only a
     DOM element, from any realm, told by the platform's own `nodeType` getter, whose brand
     check throws for anything that is not a node, so a handle's own `nodeType`, even one
     that throws, is never read. A custom child whose ref gets an imperative handle, such as
     `null`, a number, an object, or a function, mounts as it did before: the handle is held
     as nothing and reaches the caller's ref unchanged, once, with its cleanup. React
     attaches and detaches a ref callback in turn, so a `null` while it is attached is the
     detach, and a `null` handle attaches. Before the second review, a number handle crashed
     the page inside a provider; before the third, so did a throwing `nodeType`, and a `null`
     handle reached a callback ref twice and lost its cleanup.
   - **`CatalogPicker`'s clear button belongs to the picker's entry.** (Superseded in the
     final SemVer audit: the button registers again, as in 4.33.0, inside an owned place
     with no name whose owner is the picker's entry, so a hidden or read-denied picker takes
     it along. What follows is the first design.) While the panel searches, its
     "Clear search" button used to register as a `button` entry of its own, even when
     `canRead` denied the picker or the trigger was under `data-agent-hidden`. The panel now
     draws the same button with `renderButtonElement`, which registers nothing, in place of
     `SearchInput`'s own. A person sees, hears, and uses the same button. It was not wrapped
     in `AgentRegion isHidden`, because a hidden entry's name joins the hidden phrases, so
     every other "Clear search" button on the page would lose its name. The panel's search
     field and tab rail already registered nothing.
   - **Phase 5b's rules hold.** Every name and choice comes from the picker's own elements,
     held by ref: the trigger, the text on it that shows the chosen value, the panel, and each
     rendered member. A choice that spells a secret field's error is withheld, and so is the
     value it names.
2. **Not `AgentCompositeScope`.** A picker builds its one entry with
   `useBuiltAgentEntryInComposite` (`CatalogPicker`: `useBuiltAgentEntryNodeInComposite`)
   and holds its elements in a small link of its own, `pickerAgent.ts`, which is internal.
   `@charcuterie/ui`'s `exports` refuses `./src/pickerAgent.ts`, with a `null` target
   carved out of `./src/*`, which the docs check and the source rules already read as an
   internal path; the module's doc says so too. The link is kept in a `WeakMap` keyed by
   the picker's visibility core's `getState`, which the core makes once for its life, so a
   picker needs no new hook, and two pickers in one composite never share a link. The
   `WeakMap` itself is made by the first link a provider reads, so importing a picker makes
   none. `AgentCompositeScope` was not used for three reasons:
   - it imports the live descriptor, which would add size to a page with no provider;
   - it would collect `CatalogPicker`'s own search field and rail as parts;
   - a standalone `Listbox` would need a hook to register its panel.

   The link holds each rendered member's element only while it is mounted. `Picker` uses
   the list's own map of its options, which the list keeps to move focus; each
   `CatalogPicker` row gets a new ref callback each render, as each option does. So a member
   that leaves the panel leaves nothing behind, element or callback.
3. **The list shows the accepted value.** `Listbox.tsx`'s list is one function,
   `PickerListbox`, which `Picker` renders with two internal props: `acceptedValue`, the
   picker's `value` prop, for the selected option and for the option it opens on, and
   `agentLink`, the picker's link, only inside a provider. `acceptedValue` is the value
   of the option that matches `value`, or `null` when none does, so a `value` that matches
   no option selects none, and the list opens on its first option, as on master. `Listbox` is the same function,
   typed with its public props alone, so its generated docs and its type are unchanged. No
   context carries either prop. Before, the list kept its own selection after a click. So when a parent
   ignored a choice, the trigger showed the old value, while the reopened list showed the
   ignored one as selected and focused it. Now the trigger, the selected option, and the
   focused option all show the value the parent accepted. A standalone `Listbox` keeps its
   behavior: its `selectedValue` seeds the selection. `CatalogPicker`
   already rendered from `value`; its accept and ignore tests pass on master too, and guard
   that behavior.
4. **No provider, no new work.** Outside a provider, each picker calls one builder hook
   once a render, with a builder the seam never calls. It calls no control hook for its
   trigger, makes no link, and sets no ref callback of its own. The trigger keeps the
   overlay's ref and passes the caller's `ref` through, the value text has no ref, and no
   element is written into a map. A standalone `Listbox` calls the same hooks as before the
   bridge, reads no context more, and calls no seam hook. The
   trigger renders through `renderButtonElement`, a new internal export of `Button.tsx`: the same
   `<button>` as `useButtonElement` with no hook, so the trigger no longer calls
   `useAgentControl`. The exact type of `useButtonElement` is unchanged. A server render
   inside a provider registers nothing and sets no ref.
5. **Measured cost.** `benchmarks/agent/size/pickers.html` is a new screen with a `Picker`
   and a `CatalogPicker`, with no provider. The figures are from
   `pnpm --filter @charcuterie/agent-benchmark size`, after `pnpm build`. The phase 5b figures
   for the new screen come from the same build with phase 5b's six `ui` files restored, which
   also reproduces phase 5b's settings and controls figures exactly.

   | Screen | Phase 5b (`4af15c5`) | Phase 5c | Over phase 5b |
   | --- | --- | --- | --- |
   | Settings (two `Picker`s) | 317,193 bytes, 99,940 gzip | 319,575 bytes, 100,874 gzip | +934 gzip |
   | Controls | 247,923 bytes, 77,324 gzip | 248,074 bytes, 77,385 gzip | +61 gzip |
   | Pickers | 308,585 bytes, 98,229 gzip | 312,064 bytes, 99,565 gzip | +1,336 gzip |

   The cost is the pickers' builder and link, which ship with the component, and the name
   helpers they import. The first review's fixes added 116 gzip to settings, 18 to
   controls, and 178 to pickers. Of that, the `Field` parts are about 58 on settings and
   118 on pickers, and the catalog's own clear button about 74 on pickers; the rendered
   order and the other fixes are the rest. The second review's fixes added 71 gzip to
   settings and 94 to pickers, and none to controls; the third review's took 4 from settings
   and 23 from pickers. The fourth review's, the engine's `excluding` option and the
   tracked check mark, added 6 to settings, 11 to controls, and 35 to pickers. The phase 5c
   column was measured again at the twenty-fourth review; the reviews after the fourth,
   the composite rule, the clear button's place, and the builder hooks among them, added
   173 gzip to settings, 24 to controls, and 208 to pickers. A one-off read of 500 closed pickers inside a provider took a median
   of about 59 ms for `Picker` and 57 ms for `CatalogPicker`, against 67 ms for 500 `Button`s
   on the same run, in Chromium at the wide viewport.
6. **Tests.** *(Historical note from PR #475: PR #502 later removed the review-loop test files `Field.handle.agent.test.tsx`, `pickerAgentImport.test.ts`, `chromiumTextHelper.browser.test.ts`, `contentVisibilityRegions.browser.test.ts`, and `agentCompositeKinds.test.tsx`, as well as the extra `useAgentControl.browser.test.ts` checks for a `null` handle, a throwing `nodeType`, and a `null` → element → `null` handle flip, and the synthetic/repetitive review-loop cases in `names.browser.test.ts`, `Picker.agent.test.tsx`, and `CatalogPicker.agent.test.tsx`. Production behavior and the remaining core tests in those files were unchanged.)*
   - `Picker.agent.test.tsx` and `CatalogPicker.agent.test.tsx` cover the entry, closed and
     open; each open choice's label against Chromium's own name for its element, and the
     trigger's Chromium name, in all four viewports; a secret region; a hidden region; the
     panel's own hidden and secret marks, and both at once; the rendered order; a member
     that leaves the panel; a picker inside a plain and a secret `Field`; a hidden chosen
     choice; a disabled picker; three
     reads of a static page, one pass each; and the value an accepting and an ignoring
     parent leave.
   - `CatalogPicker.agent.test.tsx` checks the clear button while a visible, a read-denied,
     and a hidden picker searches, against a "Clear search" `IconButton` outside it, which
     keeps its own name. The hidden-catalog test has a visible catalog beside it as a
     positive control, and searches the hidden one. Every test added in the first review
     fails against `879f8be`.
   - `useAgentControl.browser.test.ts` checks that the native-control hook around a child
     with its own entry registers nothing, and that the child's entry reads the parts
     tracked for its element, in a plain and a secret region; that `readAgentControlParts`
     throws outside a read after a provider has rendered; and that a custom child whose
     handle is `0`, a number, an object, or a function forwards it, and its cleanup,
     unchanged, with a provider and without. For a `null` handle, a handle whose own
     `nodeType` throws, and a handle that turns from `null` to the child's element and back,
     it counts every call an object ref and a callback ref get, and every cleanup, against
     what React gives with no hook between. `Field.handle.agent.test.tsx` checks the same in
     a stock `Field`, across a re-render that changes each handle.
   - `pickerAgentImport.test.ts` imports `pickerAgent.ts` fresh, with its imports stubbed,
     and finds no `WeakMap` constructed in it; reading two links then makes one. Importing
     it is all a picker does with it outside a provider, since the seam never calls the
     builder, which `agentOptOut.test.tsx` checks by render.
   - `Picker.agent.test.tsx` checks a chosen option whose label is empty, open and closed,
     against Chromium's names, and that a chosen member with text whose element is missing
     still fails closed. Every test added in the second review fails against `fc2c272`. It
     checks an accepted option whose label is an empty fragment, whitespace, or an icon,
     closed and then open, in a plain and a private picker, and an open option marked
     hidden, by its text or as a whole. Every test added in the third review fails against
     `e99c2d7`.
   - `ListboxOption.consumer.test.tsx` renders a selected option from the packed `dist`, in
     a frame whose only CSS is what a consumer's Tailwind builds from `dist`, as
     "Building an app" documents, through `fixtures/consumerStyles.css`. It checks that the
     option's own layout applies, as a positive control, and that the check mark has a
     nonzero size and the text `✓`. `names.browser.test.ts` checks `readAgentName`'s
     `excluding`: an excluded element's hidden text does not count as hidden, its shown text
     is left out, and inside a read the name without it is kept apart from the element's
     own, in both orders. It also checks an excluding element that is the named one, or
     outside it, which excludes nothing; and, for an `aria-labelledby` target that is the
     excluded element, one inside it, an `aria-hidden` one inside it, and a `<label>` with
     hidden text inside it, the returned name, that it has no hidden text, and that an
     unrelated choice and value with the same text stay shown in a snapshot. Every test the
     fifth review added fails against `495345b`. It checks the same three things for an
     excluded slot, visible and `aria-hidden`, forwarded through a nested open shadow root;
     both cases fail against `fd8b46b`. It checks the same for an excluded slot, visible
     and `aria-hidden`, in a closed root no region names, forwarded through the option's
     own open root, and for an excluded slot with 4,096 nested fallback slots; and that
     slots nested past the limit, with nothing excluded, make only that name hidden and
     withhold no unrelated choice or value. All four fail against `e44d063`. It checks a
     forwarding slot under each of the three marks, in a closed root no region names; an
     excluded element that closed root assigns into the option; a fallback branch nested
     4,200 deep beside a visible sibling; a `display: block` and a `display: contents`
     fallback slot, with an inline one beside them; and an SVG element named `slot`. Each is
     compared with Chromium's own name, through the DevTools protocol, where Chromium gives
     one; the protocol's helper now searches for an element when the document is too deep
     to send whole. All eight fail against `f1e4271`. It checks an option moved into
     another closed root during a read; an SVG `slot` inside an `<svg>`, beside text,
     `foreignObject` content, and an `<svg>`'s title that still read; a slot's own
     `aria-label`; and 512 and 4,000 nested spans, with an excluded innermost span past
     the old limit. `chromiumTextHelper.browser.test.ts` checks that the protocol helper
     throws, never names another element, when no element carries its probe exactly,
     though another attribute spells it; each probe is now a random UUID, and each search
     hit's attributes are checked. All five fail against `4607ad4`. `names.browser.test.ts`
     checks a closed root attached during a read, which its region then names; seven SVG
     elements SVG does not draw, each with its own `aria-label`; a `g role=img` named by
     its title through `aria-labelledby`, an SVG `<a>` named by its title, and a `desc`
     that gives text only where a name points at it; an HTML slot named through
     `aria-labelledby`, with its own `aria-label`; and an SVG `<switch>`, whose drawn
     branch Chromium's layout confirms. Each is compared with Chromium's own name where
     Chromium gives one. `chromiumTextHelper.browser.test.ts` checks that the helper reads
     the element itself when page code copies its attributes to an earlier element, and
     when a text node spells its probe in a page too deep to send. `marksComposed.browser.test.ts`
     now expects a region's roots to be read again at the end of a read. All 14 fail
     against `6dbccaa`. `names.browser.test.ts` checks a document change that a region's
     second `getShadowRoots` call makes; a `<switch>` branch with
     `systemLanguage="zz,en-US"`, flat and nested, which Chromium does not draw; a
     conditional `<g>` whose title an option's `aria-labelledby` names; a drawn `<use>`
     with its own `aria-label`, alone and as a `<switch>`'s first branch; light-DOM text a
     closed root no region names renders in no slot; and every `display` value, a closed
     and an open `<details>`, `content-visibility`, `hidden="until-found"`, and nested open
     roots, each compared with Chromium's own name and, for SVG, with its layout.
     `chromiumTextHelper.browser.test.ts` checks that the helper throws when the element
     leaves the document during its read. All seven fail against `50903c4`. The test of a
     closed root no region names now expects its unslotted light-DOM text to be hidden,
     where it read as shown. `names.browser.test.ts` checks a closed `<details>` under an
     onscreen `content-visibility: auto` ancestor; SVG under a closed panel, with an option
     in a drawn and an undrawn `foreignObject`; an element inside a `<title>`; and a
     `display: contents` element's `aria-label` in a closed `<details>`, open and under a
     closed panel, each compared with Chromium where it gives a name.
     `names.browser.test.ts` checks that every source is hidden in a document with no
     browsing context, and in a window whose layout gives no box, as jsdom's, in a closed
     panel and an open one. `Picker.agent.test.tsx` checks a closed
     picker, in a visible and a hidden panel, whose chosen label has text no slot renders.
     `chromiumTextHelper.browser.test.ts` checks an element taken out of the document during
     the helper's last round trip. All seven fail against `ab71d62`; the picker in a visible
     panel passes there too. `Picker.agent.test.tsx` checks a picker and buttons below the
     fold, in an offscreen `content-visibility: auto` section, which give nothing there, as
     in Chromium: the picker withholds its value, each button's name is empty with hidden
     text, and an SVG title and a closed `<details>` there give nothing; it fails against
     `c47da6c`. `names.browser.test.ts` checks text in a `display: contents` wrapper, a
     nested one, and a plain one, and bare text, in a `content-visibility: auto` region
     onscreen, just below the fold, and far below it, against Chromium; it fails against
     `c47da6c`. It now expects text in a region with no element with a box, bare or in
     `display: contents` wrappers, to be hidden, where Chromium shows it. Another test
     checks text alone in a region an `overflow: clip` element, an `overflow: auto` element,
     or another region clips out, against Chromium; it fails against `19e8258`. Another
     checks a region in a shadow root that renders an element through its slot, onscreen
     and far below, against Chromium; it passes at `19e8258`, which guessed from the
     viewport, and fails when the search does not follow the slot. The region
     tests are in `contentVisibilityRegions.browser.test.ts`. Each case has two options:
     one whose region holds its label alone, which is always hidden, and one whose label is
     in a `<span>`, named as Chromium names it: onscreen, just below the fold, and far
     below; a list item that is a region; regions under an `overflow: clip` element, with
     `overflow-clip-margin`, under `overflow-x: clip`, a `display: contents` element with
     `overflow: hidden`, a fixed element, another region, and scrollers; in a top-layer
     popover; clipped far away by `::details-content`; in a frame mirrored upside down; a
     scroll during a read, named once Chromium draws the region; moved into an open root, a
     closed root, or a frame far below, and back; made `hidden`, moved far below, and made
     `auto` again; moved far below while a page listener stops the event; and in a panel
     closed with `display: none`, where a closed panel keeps the wrapped label, as it keeps
     every name. The moves, the `hidden` toggle, the stopped event, and the closed panel
     each fail against `d7d8af9`. A frame element a region skips hides everything in its
     frame, through the same `checkVisibility` pair: a frame drawn in a region and then
     pushed far below keeps its last layout, so Chromium still names an option in it, and
     the engine hides that option on purpose. That test fails against `2b8f1ed`. The slot
     test also has a region that slots its text alone: Chromium names it onscreen, and the
     engine hides it, as it hides any region's label alone. The final review found that
     the second `getShadowRoots` call, added in the tenth review, broke the contract that
     2.17.0 published, "Each read calls it once, before any other callback," and a broken
     contract takes a major version. A read runs synchronously, so a closed root appears
     during it only when one of its own callbacks attaches one, which a callback must not
     do. The end-of-read call and its retry are gone, and the 2.17.0 wording is back, with
     that rule added. The end-of-read checks that call no callback stay: each named
     element's ancestor roots, and the document's observer. The order test expects the
     released order again. The test of a closed root that `getChoices` attaches now
     checks the documented limit: the read that attaches it names the option without it,
     and the next read uses it. The test of a document change that the second call made
     is gone. No other test depended on the second call. A SemVer audit against
     `logic-v2.17.0` and `ui-v4.33.0` then found five breaking changes. Two stay, so both
     packages take a major: text alone in a `content-visibility: auto` region is hidden
     onscreen too, and under a closed panel the DOM fallback hides SVG text and text in a
     custom element that may render in no slot. The changeset lists them, and the empty
     names in a DOM with no layout, under **Breaking changes**, with how to migrate. Three
     are undone. `readAgentName` and `readElementName` take one argument again, as
     `elements.map(readAgentName)` needs, and the excluding read is the new
     `readAgentNameExcluding(element, excluding)`; `phase4Consumer.tsx` maps
     `readAgentName` over elements, and `phase5cConsumer.tsx` pins both signatures.
     `useNativeAgentControl` returns the caller's ref around a child it does not register,
     as in 2.17.0, unless its new optional `hasParts` is `true`; `Field` passes it when it
     has a description or an error, the only parts `readAgentControlParts` reads.
     `phase5bConsumer.tsx` pins the widened signature. `CatalogPicker`'s "Clear search"
     button registers again, as in 4.33.0. It sits in an `AgentOwnedPlaceScope` with no
     name, owned by the picker's entry, so the entry has no place, and a hidden or
     read-denied picker takes it along. While a hidden picker searches, its hidden button's
     name joins the hidden phrases, so a visible "Clear search" elsewhere is named with no
     text. `useAgentControl.browser.test.ts` checks that the hook returns the caller's
     object ref, callback ref, or `undefined` around a child with no parts, inside a
     provider; `CatalogPicker.agent.test.tsx` checks the button's entry while the picker
     searches. Both fail against `f5b6c7b`. The next review found that inside an
     `AgentCompositeScope`, the owned place followed the composite's entry and missed a
     `data-agent-hidden` on the picker's trigger, so a hidden picker's "Clear search" was
     published. The place's element is now the picker's trigger, so the place takes the
     trigger's DOM marks, an `AgentRegion`'s attributes included, as well as its owner's,
     and a trigger that cannot be found throws and withholds the button.
     `CatalogPicker.agent.test.tsx` checks a hidden and a private trigger in a visible
     composite: the hidden one leaves only the composite, and the private one makes the
     button's entry secret. Both fail against `7e2d9c7`. The changeset's breaking changes
     now also list `useNativeAgentControl`'s fifth parameter, the callback ref a `Field`
     with parts gives a custom child, the clear entry's `isSecret` and `isPlaceWithheld`,
     the hidden phrase "Clear search", a wrapped label in a skipped region, and a slot's
     own `aria-label`. The next review found that a `button` composite holding a picker
     published `hasReadFailure`: a composite fills each field it leaves out from its first
     shown part, so it took the picker's `read`, which the button's wire shape rejects. A
     first fix limited the merge in `liveDescriptor.ts` by the composite's kind, and the
     review after it found that this changed composites 2.17.0 published correctly: a
     `text` composite lost a `RadioGroup`'s choices, so a hidden choice's key showed as its
     value, and lost a `Slider`'s range, and a `link` composite took a picker's value in
     place of its `TextLink`'s destination. Before 5c, a picker registered nothing, so it
     gave a composite nothing. So `mergeCaptures` is back to 2.17.0, and the limit is the
     picker's, in one place, `toPickerPart` in `pickerAgent.ts`: a picker gives its fields
     only to a composite whose own kind is `singlePicker`, the one kind its value fits, and
     gives any other composite only its marks, through its trigger and `isSecret`. To know
     the kind, the builder is given the composite it is inside, or `null`, with `getKind`,
     read when the engine reads. Inside a
     composite, `CatalogPicker`'s "Clear search" button is one more of the composite's
     parts, as in 4.33.0; on its own, the picker's node owns it, under the trigger's marks.
     `agentCompositeKinds.test.tsx` checks the three 2.17.0 composites, and
     `CatalogPicker.agent.test.tsx` checks that a picker searching inside a `button`
     composite publishes only the composite; each fails against `6ed38b6`. The changeset
     names what still names a control under a closed `<details>` or in a skipped region:
     a `<label for>` the browser draws, outside it, or in the summary, while a wrapping
     `<label>`, a `<label for>` inside, and an `aria-labelledby` target in the summary give
     `""`. It also says when `isPlaceWithheld` and `isShown: false` appear in a snapshot,
     and narrows the TypeScript note. The review after that found that a picker inside a
     `singlePicker` composite, inside a `link` composite, gave its value to the outer link:
     only the outermost composite registers an entry, and a nested one hands up its merged
     fields. `AgentComposite` now has `outer`, and `getIsPickerComposite` in
     `pickerAgent.ts` asks every level, so a picker gives its fields only when every
     composite up to the entry is a `singlePicker`. This is what dropping the picker's
     fields at each level would give, except that it keeps 2.17.0's merge exactly: a nested
     composite fills those fields from its other parts, as when a picker registered
     nothing. The review also found the builder argument changed code that still compiles,
     through `arguments.length` and defaulted parameters, so `useBuiltAgentEntry` and
     `useBuiltAgentEntryNode` call their builder with no argument again, and the pickers
     use new `useBuiltAgentEntryInComposite` and `useBuiltAgentEntryNodeInComposite`. A
     composite's own `kind` is read through `createPassRead`, once a read, for the merge and
     for every part that asks: a `get kind()` on a composite with one `Picker` ran 11 times
     in one snapshot, and runs once now. `agentCompositeKinds.test.tsx` checks the nested
     `link` case and the `kind` count, and `providerOnlyPaths.browser.test.ts` checks that a
     `function` builder sees no argument; each fails against `8187d18`. A nested
     `singlePicker` still passes the value through. The changeset says a `canRead` policy
     inside a composite is asked about the composite, limits the `<label for>` migration to
     labelable elements, adds a slot's own `title`, restates the TypeScript rule, and keeps
     only what is new about "Clear search" under **Breaking changes**. The test of a window with no layout fails against `ab71d62`; the test of a
     document with no browsing context passes at both, and guards the removal of `jsdom`. `Picker.test.tsx` checks that a `value` that matches no option
     opens the list on its first option, and that Arrow Down moves on. Every test added in
     the fourth review fails against `a6014ee`. `CatalogPicker` with such a `value` keeps
     the search box focused, with its first row active and none selected, on master as on
     this head, so it needed no change.
   - `Picker.test.tsx` and `CatalogPicker.test.tsx` check, as a person sees it, with no
     bridge, that an ignoring parent leaves the old value on the trigger and as the reopened
     list's selected and focused option, and an accepting parent the new one. The selected
     option's text ends in `✓`, as on master. `CatalogPicker.agent.test.tsx`'s test of a
     member that leaves the panel now expects the link's tracked check mark among its fixed
     parts.
   - Three `Field.agent.test.tsx` tests, which name a field by a picker's trigger, now also
     expect the picker's own entry, named by its own label. The fields' names are still
     withheld whole. In the one with a plain `Size` picker, that picker's own choice is no
     longer expected to be missing from every output, only from the fields' entries, since it
     is now the picker's own choice to show.
   - `agentOptOut.test.tsx`'s picker test now expects exactly one builder hook call
     for each render it counts, and no `useAgentControl` call. A new test opens a standalone
     `Listbox` with no provider and expects master's own hooks: no seam hook, no context
     more, and writes only into the list's own map of its options. `agentOwnSources.test.tsx` and the server render test
     cover both pickers.
   - `phase5cConsumer.tsx` pins `readAgentMark`, `readAgentControlParts`, `readAgentName`
     with its `excluding` option,
     `renderButtonElement`, `PickerListbox`, the new optional props, and `Listbox`'s
     unchanged type against this head alone, and expects `@charcuterie/ui/src/pickerAgent.ts`
     not to resolve. The three earlier fixtures
     compile against this head, and against the published 2.17.0 and 4.33.0.

## What changed when phase 5d was built

Phase 5d registers row scopes. It reads and registers only: no verb acts until phase 7. The
source-rule acceptance check and the consumer measurement are phase 5e. None of it changes a
decision.

1. **Four lists make each row an `AgentRowScope`, inside a provider only.**

   | Component | Row key | Row name |
   | --- | --- | --- |
   | `DataTable` | `getRowKey(row)` | the new optional `getRowLabel(row)`, or else `selection.getRowLabel(row)`, or no name |
   | `GroupedList` | the item's `key` | the item's `label` |
   | `Board` | the card's `key` | the card's `title` |
   | `ReorderList` | the item's `key` | the item's `label` |

   - Each list asks `useAgentRegistry` once a render. Outside a provider, it renders exactly
     the rows it rendered before, with no row scope, and `DataTable` never calls
     `getRowLabel`. Inside one, each row's element sits in an `AgentRowScope` with the row's
     key as its React key, so a row whose key changes remounts, and its entries get new
     refs, as the design says. A row whose name changes on the same key keeps its refs.
   - A `GroupedList` or `ReorderList` row that is leaving with motion keeps its scope until
     it is gone, so its entries keep their row while they are inert.
   - A `Board` card that moves to another lane unmounts in one lane and mounts in the
     other, so it is a new row with new refs. A card's portaled `Menu` sits in its row
     through the React tree, as any portal keeps its logical parent.
   - **`ReorderList` is included** because it has the same shape as the three the design
     names: a required key, a required plain-text `label` that already names its row's
     controls, and controls the app draws in each row through `renderItem`. A row keeps
     its scope and its key when it moves, and its refs in a normal render. Under
     `StrictMode` in development, a move can give its controls new refs; that behavior
     predates phase 5d and is left as it is.
   - **Not included, and why.**
     - `VirtualizedGrid` falls back to the index as a key, and a key that follows a
       position binds entries to a slot, not to a row. Scrolling a virtualizer is also
       outside this design.
     - `ActionTiles`, `PortraitTiles`, `Stepper`, and `Breadcrumbs` take a `ReactNode`
       label, so they have no plain-text name to give a row, and a row with a key and no
       name adds little to what a ref gives.
     - `MediaTile` is one tile, which the app lays out in its own grid, so the app wraps it.
     - `Toolbar`, `DropRail`, `TableColumns`, and `ScheduleBoard` draw each item as one
       control of their own, named after the item, and `LaneTimeline`, `ComparisonChart`,
       and `ValuePairs` draw no control in an item.

     An app that renders its own rows wraps each one in `AgentRowScope`. A later phase can
     add any of these when an app needs it.
2. **A row's name is author text, as a `label` prop is.** Every name source above is a
   string the app passes in, not text read from the DOM. `GroupedList`'s `label`,
   `Board`'s `title`, and `ReorderList`'s `label` are the row's own visible name, which
   the row's controls already repeat in their accessible names. `DataTable`'s
   `getRowLabel` is new author text, so its doc says to return text the row already shows,
   never a secret or text the page hides from agents. The engine keeps the rules it has
   had for rows since phase 2:
   - An entry under `data-agent-hidden`, a hidden `AgentRegion`, or `canRead`'s refusal is
     left out, so its row's name reaches no output through it. A row registers no entry,
     so a row with no readable entry shows nothing.
   - `canRead` sees `row` and `rowKey`, so an app can refuse a row by its name or key.
   - A row's name is scrubbed for every secret value of 4 or more characters the page's
     secret fields hold or held, as a place's label is.
   - A row name that cannot be read drops the entry, failing closed.
   - A secret entry keeps its row's name, as it keeps its place: the secret mark covers
     the value and the free text, not the author's names.
   - **The four lists check their row names, as a place's label is checked.** Review round
     1 found the gap: a `GroupedList` row named "Sam Rivera", whose "Remove" button hid
     "Sam Rivera" under `data-agent-secret`, next to an `AgentPlaceScope` labeled "Sam
     Rivera". The place was withheld, but the button still gave `row: "Sam Rivera"`. A
     place's label is withheld when it spells private text the read kept (the echo check
     of phase 5b), or when the text guard finds the scrubbed path unsafe; a row's name had
     only the scrub. The fix holds a row's name to the same two checks, but only for a row
     that asks: `AgentRowScope` and `AgentRowDescriptor` take a new optional
     `isLabelChecked`, and the four lists set it. A row whose name fails leaves out `row`
     and says `isRowWithheld: true`, as a place says `isPlaceWithheld: true`, so an agent
     can tell a withheld name from a row with no name. `canRead` still sees the page's own
     name, as it does for a place. Both fields are optional and new, and a row that does
     not set the flag reads as in 3.0.0, so this is a `logic` minor, not a major: the 5c
     audit counted hiding more text from an existing caller as a breaking change, and no
     existing caller sets the flag. A row checkbox in a `DataTable` with
     `selection.getRowLabel` keeps its own name, "Sam Rivera" in the repro: it is an entry
     named by its own visible `<label>`, which phase 5b treats as author text and does not
     echo-check. That behavior predates phase 5d, and only its `row` is withheld.
   - **The gap left, for the next `logic` major.** An app's own `AgentRowScope` without
     `isLabelChecked` still shows its row's name as given. The next major turns the check
     on for every row and removes the flag.
3. **The row scope's work moved behind the provider.** `AgentRowScope` imported
   `useScopeNode` and the latest-ref, so a stock list importing it would have brought the
   node bookkeeping into every page that renders one, against phase 5a's rule that the
   provider brings its own work. It now works as `AgentOwnedPlaceScope` does: outside a
   provider it reads one context and renders its children, and inside one it renders the
   row the provider installed, `Row` on `AgentProvidedSeam`. Its return type and what it
   registers are unchanged; its props gain only the optional `isLabelChecked` of item 2.
   As with `AgentOwnedPlaceScope`, adding or removing a provider above a mounted row now
   remounts the row's children, which follows the rule that the provider is present from
   the first render. The four lists wrap each row in one inside a provider, so the same
   change above a mounted list remounts every row, with its focus and cell state.
   `useAgentRegistry` moved to its own module, so a list can ask whether a provider is
   there without the provider's code; its type is unchanged. `providerOnlyCode.test.ts`
   adds both to what a component reaches, and `optOutEffects.browser.test.ts` checks that
   each reads one context and runs no effect outside a provider.
4. **Measured cost.** `pnpm --filter @charcuterie/agent-benchmark size`, after
   `pnpm build`, at `master` (`d13c6a1`, which has the same packages as `25db8ed`) and at
   this branch.
   The benchmark's members table now passes `getRowLabel`.

   | Screen | `master` (`d13c6a1`) | Phase 5d | Over `master` |
   | --- | --- | --- | --- |
   | Settings (a `DataTable`) | 322,805 bytes, 101,867 gzip | 323,137 bytes, 101,899 gzip | +32 gzip |
   | Controls | 248,074 bytes, 77,385 gzip | 248,074 bytes, 77,385 gzip | 0 |
   | Pickers | 312,112 bytes, 99,578 gzip | 312,112 bytes, 99,578 gzip | 0 |

   The first draft imported the phase 3 `AgentRowScope` as it was, and cost +213 gzip
   over its base. Item 3 is the difference. The row-name check of item 2 adds 5 gzip.
5. **Tests.** Each list has a `*.agent.test.tsx` that runs in all four windows: rows named
   by the list's source, with `expectAgentNamesUnique` passing for two same-named controls
   in two rows; two rows with one name, which keep their own refs and fail
   `expectAgentNamesUnique`; a key change, which gives new refs, and a name change on the
   same key, which keeps them. `DataTable.agent.test.tsx` also covers the fallback to
   `selection.getRowLabel`, a top-level `getRowLabel` that wins over it, no label source
   (a `rowKey` for `canRead` and no `row`), a blank name, a `canRead` that refuses a row, a
   hidden table, a row name that spells a secret field's value, and a table inside a
   `GroupedList` row, whose controls carry the nearer row. `GroupedList.agent.test.tsx`
   checks a hidden list beside a visible control. `agentOptOut.test.tsx` checks that,
   outside a provider, the four lists render no row scope and never call `getRowLabel`,
   with a provider run as its positive control, and `agentServerRender.server.test.ts`
   checks that a server render inside a provider registers no row and no entry, with a
   direct registration as its positive control. `agentRowNames.test.tsx` runs the review's
   repro, a place and a row named by the same hidden text, through each of the four lists,
   and a `DataTable` named by `selection.getRowLabel`; it also checks that a name the page
   does not hide is shown, and that an app's own `AgentRowScope` without the flag keeps
   3.0.0's behavior. `rowLabelCheck.browser.test.ts` checks the flag in `logic` alone.
   `phase5dConsumer.tsx` pins `getRowLabel`'s type at the root and the source path, the
   new optional `isLabelChecked` and `isRowWithheld`, and the unchanged type of
   `useAgentRegistry`. Every new test fails against `master` except those that guard
   behavior `master` already had: the hidden-list check, the opt-out check, and the checks
   of a row whose name is shown as given.

## What changed when phase 5e was built

Phase 5e adds the source rule from "The components and the stories" as an acceptance check,
and measures the settings screen for the last time in phase 5. Its reviews found that
`BadgeButton` and `NavLink` were left out of phase 5, so phase 5e registers them. It changes
no other published code. None of it changes a decision.

1. **The rule is a test that reads the source.** `packages/ui/src/agentSourceRule.test.ts`
   holds the rule and its lists. `packages/ui/scripts/agentSourceRule.ts` reads `ui`'s
   source with the TypeScript compiler and its type checker. It sits outside `src`, so the
   package does not ship it.
   - **A story could not prove it.** A check that renders stories sees only what some
     story renders, so a control that no story shows would pass. The source has every
     path, so the check reads that.
   - **The unit is a module that renders**: a file with JSX or a React `createElement`
     call, or one that calls a function that renders, as `IconButton` calls
     `useButtonElement`. A module that holds only hooks or helpers is not a unit. Its
     facts reach the modules that call it.
   - **A state-kind hook** is `use<Kind>` or `create<Kind>` from `@charcuterie/logic`, for
     each kind in the engine's `AgentKind` that has one. The test reads `AgentKind` from
     `logic`'s source, so a new kind with a hook joins the rule with no edit. Today that
     is `useVisibility`, `useVisibilityGroup`, `useSinglePicker`, `useMultiplePicker`,
     and `useStatus`, and their cores. `useRovingFocus` is not one, since focus has no
     entry (section 2).
   - **A control** is a `<button>`, `<input>`, `<select>`, `<textarea>`, `<summary>`, or
     `<dialog>`; an `<a>` with an `href` or a spread; an element with a widget role or a
     window role (`dialog`, `alertdialog`); an element that is not one of these but has a
     `tabIndex` and a press handler, such as a clickable `<div>`; an editable element; or
     a DOM `createElement` of any of these.
     - **`<dialog>` counts**, since it is a window that the kinds table lists under
       `visibility`. A focusable element with no press handler, such as a scroll region,
       does not count: it holds focus, not an action.
     - **A tag is read wherever it is written**: in JSX, in React's `createElement`, in
       the JSX runtime's `jsx` and `jsxs`, and in a `cloneElement`'s props. An element call
       is found by any import name, through a namespace or a default import, through a
       `const` that holds it, and through a destructuring of React. A tag held in a
       variable, a top-level constant, or a map, such as a link that is the router's link or
       an `<a>`, is read from its type.
     - **A role is read wherever it is written**: as an attribute, in a spread object, in
       a typed spread whose role is a set of string literals, and on a `ui` component that
       passes its props to an element.
     - **Where the reader cannot tell, it counts what the code could be.** A tag or a role
       whose type is not a known string counts as a control, and so does a component from
       another package. Seven components from other packages are listed as not controls,
       each with a reason, such as `FloatingPortal`. The chart plots are not on that list:
       TanStack's plots take focus for keyboard tooltips. React's element calls used as a
       value and not called, a React member read with a computed key, and a React
       namespace passed on whole count as controls. A `logic` member read with a computed
       key, and a `logic` namespace passed on whole, count as state-kind hooks.
   - **Facts move along references.** A call, or a value reference to a lowercase name,
     brings the target's facts into the caller, so `Picker` renders the `<button>` that
     `renderButtonElement` draws. A JSX tag, or a value reference to a PascalCase name,
     only records that the module composes the target, which answers for its own controls
     in its own row. A type reference is not a reference. A cycle is safe.
   - **Names are resolved through the checker's aliases**: imports, re-exports, default
     exports, named or not, `export * as`, and namespace imports, of `ui` modules and of
     packages. So a `ui` module that passes on a `logic` hook under another name passes on
     the hook. A package member is followed through a namespace (`logic.useVisibility()`),
     a key (`L["useStatus"]()`), a destructuring (`const { useVisibility } = L`), and a
     `const` that holds it. Where the checker cannot follow, as into a package the program
     does not resolve, the reader reads the exports by name.
   - **Its known limits**, each a way a control can pass unseen or a module can pass as
     registering when it does not:
     - It does not follow a dynamic `import()`. A `lazy` component whose loader names its
       module's export is composed. One whose loader returns the module's default export
       is not, so the module that renders it loses only the "composes" link. The imported
       module still has its own row.
     - It reads no branch and no argument. A seam hook read as a value counts as
       registering even if nothing calls it, and so does a helper that reaches the seam
       only on a branch that never runs. So does `useAgentControl(ref, "X", null)`,
       though a `null` kind is the documented way to register nothing. The pinned list of
       registering modules catches a new module that does any of these.
     - It works per module. A module that registers one entry and renders a second,
       unregistered control passes. Each registering component's `*.agent.test.tsx`
       checks what its entries hold.
     - A role in a spread counts only when its type is a set of string literals. A role
       that a component passes on from its caller as an open `string` does not make that
       component a control; the caller's literal role is read where the caller writes it.
       A `tabIndex` in a spread is not read, so a spread focusable element with a press
       handler is missed.
     - It reads only what the source writes as a tag, an attribute, or a props object. A
       role set with `setAttribute`, and markup set with `dangerouslySetInnerHTML`, are not
       read.
     - `<video controls>`, `<audio controls>`, `<iframe>`, and a `<details>` with no
       `<summary>` are not controls to it. Each holds controls that the browser draws, and
       the kinds table has no kind for any of them.
     - It does not check that what a contributing module hands to an entry is the control
       it renders, or that an `overdue` or `phase` row's kind fits the module.

     In `ui` today, `Combobox` sets a role with `setAttribute`, and `Chart`'s portable
     renderer sets its markup with `dangerouslySetInnerHTML`. Both are listed for other
     reasons. `ui` has no `lazy` component, no uncalled seam hook, and none of those four
     elements.
2. **Each covered module has one status.** A module is covered when it calls a state-kind
   hook, renders a control, or renders a module that is covered. Of the 136 modules that
   render, 100 are covered:

   | Status | Modules | What the check asks |
   | --- | --- | --- |
   | Registers | 17 | It reaches one of the seam's entry or control hooks, itself or through a call. |
   | Contributes | 0 | It calls no state-kind hook, and reaches one of the seam's exports that keep an element or a part for another component's entry (`trackAgentElement`, `attachAgentElement`, or `trackAgentControlPart`), itself or through a helper. A helper that only reads the seam is not enough, and neither is a scope. |
   | Composes only | 28 | It calls no state-kind hook and renders no control of its own, only other `ui` modules. |
   | Exempt | 55 | It is in `exemptions`, with a reason and a note. |

   `Field` registers too, but it renders its caller's control by cloning it, so it is not
   covered. No module contributes today, and the test pins that: a module that starts to
   contribute must be listed in `contributors`, with the module that renders it and
   registers the entry. `AccordionSection` and `CatalogPickerPanel`
   counted as contributing in the first draft, because each calls a helper that reads the
   seam. Neither reaches an export that hands a part to an entry; each receives a callback
   from its owner. So each is now a `part` of its owner.

   Two of the seam's exports do not count as contributing. `requireAgentElement` only
   looks up an element that another call kept, and hands nothing to an entry.
   `AgentCompositeScope` merges the entries registered inside it into one entry, but
   rendering it registers none of the module's own controls, so it counts as a scope. A
   module that renders it still registers each control through a hook, or hands it to an
   entry.
3. **The lists cannot go stale.** The lists are typed, and the test checks every row:
   - A listed module that no longer exists, that now registers or contributes, or that is
     no longer covered fails, and so does a module listed twice.
   - A composes-only module must have no control and no state-kind hook of its own.
   - A `part` must be rendered by the module it names, and that module must register or
     contribute, itself or as a `part` of a module that does. A part must call no
     state-kind hook of its own, since state is an entry's. The test cannot check that the
     owner's entry covers the part: an owner may read its parts through refs it keeps
     itself, as `RadioGroup` does, so the check accepts any owner that registers.
   - A `phase` row names a later phase and a kind. The kinds table must list the kind, and
     its Phase column must list that phase, as `visibility` lists phase 8. The fourth review
     showed that matching the delivery item's words was too loose: phase 8 mentions "the
     Remove button's declared edge", which let a `button` pass as a phase 8 entry.
   - An `overdue` row names a built phase and a kind, checked the same way.
   - A `noEntry` component that the kinds table lists, such as `CopyButton`, must render a
     module that registers and that the kinds table lists under the same kind, which is
     its entry, rendered as a tag. A component only named as a value does not count.
     `CopyButton` renders `Button`, and both are `button`s.
   - A module in `contributors` must contribute, and the module it names must render it
     as a tag and register, or be listed in `contributors` with an owner that does. Every
     module that contributes must be listed, even one that renders no control itself.
   - An `unscheduled` component must not be named in the delivery list.
   - Every note must say something.
   - The test also checks that the reader sees the whole package: more than 100 modules,
     the ten hook and core names, and exactly the 17 modules that register.
     `agentSourceReader.test.ts` runs the reader on a small package that it writes for
     each run, with one case for each way a control or a hook can reach a module, and the
     cases that must stay unseen. So a reader that went blind fails, not passes.
4. **The exemptions, by reason.**

   | Reason | Count | Modules |
   | --- | --- | --- |
   | `part` | 7 | A tab, a radio option, a segmented option, a catalog member, an accordion section, and a catalog panel, each tracked by the component that renders it, and `AnchorLink`, which the link that renders it registers. |
   | `phase` 8 | 13 | `Dialog`, `Modal`, `OverlayPanel`, `Popover`, `Menu`, `MenuAction`, `Lightbox`, the command palette's panel and options, `Listbox` and its options, and the overflow menus of `Toolbar` and `Nav`. Phase 8 adds overlay entries, reveal edges, and `option` entries. `Lightbox`'s step buttons are `Button`s and register; its own control is the thumbnail trigger, a reveal edge. |
   | `noEntry` | 9 | The deprecated `Select` (section 2), `Tooltip`, `Chart`, `ComparisonChart`, `CopyButton`'s off-screen copy fallback, `FileDropZone`'s file input, `Shell`'s skip link, `HtmlView`'s allowed tags, and `ReactRouterLink`, which the link that renders it registers. |
   | `overdue` | 3 | Links that phase 5's delivery item names and phase 5 did not register. See item 5. |
   | `unscheduled` | 23 | See item 5. |

   - **`Tooltip`** holds no control. Its text names or describes its trigger, and the kinds
     table does not list it.
   - **`Chart` and `ComparisonChart`** render TanStack's plots, which take focus and show
     a tooltip for the point under the keyboard. The kinds table lists no chart, and an
     agent reads the same values from the data the app passed in.

   No other phase from 6 to 13 adds a component's entry: phases 6 and 7 add policy and
   `act`, 9 to 11 add transports, 12 adds the Preact seam, and 13 adds the guide. So a
   control that phase 8 does not cover, and that no earlier phase named, has no phase yet.
5. **What phase 5 left undone, and what has no phase yet.** Delivery item 5 says links
   register in phase 5. Each of these is a follow-up:
   - **Done in phase 5e:**
     - `BadgeButton` (`button`) was in the kinds table and left out of phase 5b. It now
       registers with one `useAgentControl` on its `<button>`, as `Button` does, with its
       own agent test and rows in the opt-out and server render tests.
     - `NavLink` (`link`) now registers with one `useAgentControl`, which passes the bar's
       measuring callback on. `Nav` mounts a destination once, in the bar or in the folded
       panel, never both, so it is one entry in every layout. Folding the bar unmounts the
       bar's links and mounts the panel's, which register again. `NavLink.agent.test.tsx`
       checks the bar, a fold, the open panel, an unfold, a rail, and a bottom bar, and
       that the bar still folds, which it cannot do unless its measuring callback gets
       each link.
   - **`overdue`, links that phase 5 names:** `MarkdownLine`'s content links, and the
     links in `ActionTiles` and `PortraitTiles`. None is a one-line change, since each
     draws its links in a map over its items, and a hook cannot run in a map: each needs a
     component for each link.
     - `MarkdownLine` has a second problem. With an `href`, the plain runs on each side of
       a markdown link are separate anchors to that one `href`, so one destination can be
       two entries with different names. That needs a naming rule.
     - A tile draws a link or a `<button>` for each item, not through `TextLink`, so each
       needs a test that its name is the tile's label.
   - **In the kinds table, still unscheduled:** `SearchInput`'s own `<input>` and
     `MarkdownEditor`'s `<textarea>` (`text`), `RangeSlider` (`number`, with two thumbs
     to design), and the read-only status of `Toast` and `MediaTile`.
   - **A button that a list draws for an item, not through `Button`:** `BoardCard`,
     `Breadcrumbs`, `GroupedListRow`, `LaneTimelineBar`, `ScheduleItem`, and
     `SortableTableHeader`.
   - **A value no kind holds yet:** `ColorPicker` and its custom panel, `DatePicker` and
     its grid, `Combobox` and its options, `TimecodeInput`, `HtmlEditor`, and the two
     CodeMirror views.
   - **A filter the design has no kind for:** `CatalogPickerRail`, a toolbar of pressed
     buttons in the open catalog panel, each a group tab that filters the members. Phase
     5c leaves it out of the picker's entry. It is not an `option` entry, so phase 8 does
     not cover it.
   - **A gesture the design has no verb for:** `DropRail`, whose targets take a drop.
6. **Not built: "no element is bound to two entries".** The same bullet in "The
   components and the stories" and section 3 asks for it. It is a check of a rendered page,
   since an element is bound at run time, and phase 5e builds only the source half.
   `Picker.agent.test.tsx` already checks the case the design names: a picker is one
   entry. A rendered check of every registering component is a follow-up.
7. **Measured cost.** `pnpm --filter @charcuterie/agent-benchmark size`, after
   `pnpm build`, at `master` (`37dd897`). None of the three screens renders
   `BadgeButton` or `Nav`, so the figures are phase 5d's.

   `measure.ts` takes a new flag, `--without-seam`. It builds the same screen with
   `@charcuterie/logic/agent/react` replaced by `size/noSeam.ts`, a module that does
   nothing: a control hook returns the caller's ref, an entry hook registers nothing, and
   a scope renders its children.

   | Screen | With the seam | Without the seam | The seam's cost |
   | --- | --- | --- | --- |
   | Settings | 323,137 bytes, 101,899 gzip | 321,657 bytes, 101,431 gzip | +468 gzip |
   | Controls | 248,074 bytes, 77,385 gzip | 246,865 bytes, 76,943 gzip | +442 gzip |
   | Pickers | 312,112 bytes, 99,578 gzip | 310,957 bytes, 99,171 gzip | +407 gzip |

   That is the seam's code and the agent code that the bundler drops with it, so it is a
   lower bound. It is not all the bridge's code: a component's descriptor builder stays,
   because the component still builds it before it calls the stub, and the bundler cannot
   prove that code free of side effects. Phase 5a measured the components' own code at
   758 of its 1,014 bytes.

   The bridge's whole cost to the settings screen is the sum of the increments each phase
   measured on it: 1,014 bytes gzip through phase 5a, then +317 (5b), +934 (5c), and +32
   (5d), so **2,297 bytes gzip**. Each increment came from one build with and without that
   phase's change, so the sum leaves out every change that was not the bridge's. The
   table in section 1 records both figures.
8. **Tests.** The rule and the reader's cases run in the `ui` node project, in about seven
   seconds, most of it building the TypeScript program. Each check was run against a
   wrong input before it passed: a module left off the lists, a row for a module that is
   gone, one that registers, and one that is not covered, a composes-only row for a module
   with a control, a part whose owner does not register, a short note, and a reader that
   did not follow a call. Each one failed, with a message that names the module and what
   to do. Each reader case that the two reviews asked for failed on the reader before its
   fix and passes now, and so does each reason check, which the reader's tests run on a
   small design of their own. `packages/ui/README.md` adds the rule to "Adding a component".
   - **The test files ship in `src`, and import `../scripts/`, which does not ship.** That
     is harmless: `ui`'s published entries never import a test file, so a consumer never
     resolves the missing path. Other tests in `src` already reach a folder that does not
     ship: `ListboxOption.consumer.test.tsx` loads `fixtures/consumerStyles.css`, and
     `publishedTypes.test.ts` compiles `fixtures/oldConsumer.tsx`.

## Sources

- UI SDK agent docs: <https://ui-sdk.dev/docs/agents>, and `docs/agents.md` and
  `skills/ui-sdk/references/agent-ready.md` in `@ui-sdk/core` 0.1.0-beta.23.
- UI SDK repository: <https://github.com/vercel-labs/ui>, and pull request 1106:
  <https://github.com/vercel-labs/ui/pull/1106>.
- WebMCP draft: <https://webmachinelearning.github.io/webmcp/>.
