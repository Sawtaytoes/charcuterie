# The agent bridge — operating a Charcuterie page through component state

**Date:** 2026-12-03
**Status:** **Design only.** No code, no subpath, and no placeholder export. This document and
[its decision record](decisions/2026-12-03-the-agent-bridge-is-an-opt-in-registry-the-components-feed.md)
are the deliverable. The decision stays **Proposed** until an independent review is done.
Code comes in the small pull requests listed under [Delivery](#delivery-small-pull-requests-each-shippable).

## The goal, in one paragraph

An AI agent drives a Charcuterie app today the way it drives any web page. It reads the
accessibility tree with browser tools, then clicks and types, one tool call at a time. The
**agent bridge** gives that agent a second way in. The agent reads one compact list of the
page's components and their state, and it changes the page with a short list of steps in one
call. Every change goes through the same command a person's click calls, so the app cannot
tell the two apart unless it asks.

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
| `act({ steps })` addressed by label, such as `{ ref: "Project name", action: "setValue", args: ["Atlas"] }` | **Kept.** The verbs are one small set for every kind. |
| PR 1106: shape-check every step first; a value that does not take fails its step; steps reach closed places; label paths such as `Email > Deploy failures`; `act` listed first | **All kept.** We go further on validation: every step whose target is mounted is checked before the first one runs. |
| `allow(step)`, which may return a Promise | **Kept.** A separate `askPerson` callback answers confirm marks, so an `allow` that returns `true` cannot answer for the person. |
| `data-agent-confirm`, `data-agent-hidden`, `data-agent-secret` | **Kept, with the same names**, so markup and agent habits carry over. A `Button` with `intent="danger"` also needs a person. |
| Change callbacks get `source: "agent"` and can cancel | **Changed.** Our `onChange` observes; it does not gate. The app refuses in `allow`, or reverts, and the step then fails as "did not take". |
| Tools for your own agent; `registerTools` for WebMCP | **Kept**, plus an in-page object and a Playwright helper. An MCP server comes later. |

Three UI SDK parts are **not** adopted, and each one is rejected below: remembered off-page
components, a cancel hook in change callbacks, and a step that opens a list to read its items.

## Why Charcuterie fits

Charcuterie already made the two choices a bridge needs.

**Every interactive state is one of a few kinds with a fixed command set.** Visibility has
`show`, `hide`, and `toggle`. The pickers have `select`, `deselect`, `toggle`, and `clear`.
Status has `transitionTo` and `reset`, and its transition table knows which moves are legal.
So the bridge needs one adapter per kind, not one per component.

**The hooks are uncontrolled, and the commands are the only way to push a value**
([decision](decisions/2026-07-29-logic-hooks-are-uncontrolled.md)). A parent never sets a
prop to change a choice; it calls a command, and `onChange` reports the intent. The bridge
calls the same command. No second write path exists to keep in step.

**Every component already has an accessible name, as a tested property.**
`expectAgentDrivable` requires that `getByRole(role, { name })` finds exactly one element in
every story. The bridge's label is that name, so a name that works in Playwright works here.

**Intent is stored apart from registration**
([decision](decisions/2026-07-29-five-state-kinds.md)). A `Picker` whose list is closed has no
registered options, yet its intent (`pendingValue`) still says what is chosen. The bridge reads
the intent. So it can read and set a closed `Picker` without opening it, where the UI SDK opens
the list to find the item.

The brief's hope was "a few verbs and no per-component code." The verbs hold. The code does
not fall to zero: each component still makes **one registration call** that says its label,
its element, and its choices. Cores know none of those things; a core holds values, not words.

## 1. Package placement and dependency direction

### The three pieces

| Piece | Where | What it holds | Reaches |
| --- | --- | --- | --- |
| **Registry seam** | `@charcuterie/logic/agent/react` (new subpath; later `…/agent/preact`) | `AgentRegistryProvider`, `useAgentEntry(descriptor)`, `getIsAgentChange()` | `react` only |
| **Engine** | `@charcuterie/logic/agent` (new subpath) | `createAgentBridge`, the kind adapters, label matching, `snapshot`/`query`/`act`/`subscribe`, permissions, `agentTools`, `exposeAgentBridge`, `registerWebMcpTools` | nothing |
| **Component descriptors** | each `@charcuterie/ui` component | one `useAgentEntry` call | the seam |

A test helper for Playwright lives at `@charcuterie/logic/agent/testing`. It types `page`
structurally, like `expectAgentDrivable` types its queries, so it pulls in no Playwright.

The dependency direction stays `tokens ← logic ← ui`. The engine never imports `ui`; `ui`
imports only the seam. `sourceRules.test.ts` gains one row per subpath. The engine row reaches
nothing, and the seam row reaches `react` and nothing else.

### The cores do not change

No line is added to `createVisibility`, `createVisibilityGroup`, the pickers,
`createRovingFocus`, or `createStatus`. The store seam keeps its three members. The one
binding change is additive: each React and Preact hook also returns its core's `getState`, so
the engine can read the live state right after a command, without waiting for a render.

### What it costs, and who pays

| Consumer | Cost when the bridge is not used | Why |
| --- | --- | --- |
| `castkit`'s slatecast (Preact, 60 KB gzip budget) | **0 bytes** | It imports `logic/core` and `logic/preact`. Neither changes. The Preact seam is its own subpath. |
| Satori rendering in castkit's views (no DOM) | **0 bytes, no behavior** | It uses `tokens`. Registration runs in an effect, and effects never run in a server render or in Satori. |
| A React app that uses `ui` but no bridge | **The seam only**, estimated under 1 KB gzip for all of `ui` | Each registering component reads a context. With no provider, the context is `null`, and the hook returns before it does any work. |
| An app that opts in | **The engine**, estimated 10–15 KB gzip | The UI SDK's React agent entry is 18.2 KB gzip. Ours has fewer jobs, because nothing opens to be read. |

The estimates become measured numbers in the pull request that adds each piece. The repo has
no bundle-size gate today, so phase 3 adds a size measurement for `ui` with and without the
seam and records both numbers in its pull request.

The engine can load **late**. The provider holds a small registry from the first render. An
app can `import("@charcuterie/logic/agent")` only when an agent connects, and the engine reads
the entries that are already there.

### Alternatives rejected

- **A global registry with no provider**, which is what the UI SDK does. It is simpler, but
  every component pays the registry's bookkeeping in every app, whether or not an agent ever
  connects. Tests also lose isolation, because a global bridge remembers earlier tests. The
  UI SDK documents that problem.
- **Registration inside the cores.** A core has no label, no element, and no words for its
  values. It would need all three passed in, which puts a DOM-shaped concept into
  `logic/core`. That core must stay free of the DOM.
- **An `agent` option on every hook.** A component's entry is the component, not one kind.
  `Tabs` composes a `SinglePicker` and a `RovingFocus`, and the agent should see one tab bar,
  not two states.
- **The seam in the main `@charcuterie/logic` entry.** It would work, but a subpath keeps the
  `sourceRules` graph exact. It also leaves `logic`'s main entry free of anything about
  agents, for consumers that never load `ui`.
- **A package of its own, such as `@charcuterie/agent`.** The engine's whole input is
  `logic`'s kinds, so it changes when they change. A separate package would need its own peer
  range against `logic`, and every `logic` minor would risk a skew.

## 2. The registry and the snapshot entry

### What a component registers

```ts
// Sketch, not a final API.
type AgentEntryDescriptor = {
  component: string            // "Tabs", "Picker", "Checkbox"
  kind: AgentKind
  getElement: () => Element | null
  label?: string               // a string label prop, when the component has one
  getState: () => unknown      // the hook's getState, or a DOM read
  commands: AgentCommands      // the kind's commands, or the component's own handlers
  getChoices?: () => readonly AgentChoice[]  // { value, label, isDisabled? }
  isPlace?: boolean            // this entry names a place for what is inside it
  getOwnerElement?: () => Element | null     // for a portaled overlay: its trigger
}
```

`useAgentEntry` registers the descriptor in an effect and releases it on unmount. A
descriptor is read through a latest-ref, so it never needs to re-register when props change.
A place, such as a tab panel or an accordion section, provides a nested context. So an entry
knows its **logical** parent even when a portal moves it in the DOM.

By default a kind's verbs call the core's commands. A component may map a verb to its own
handler when it composes kinds. `Tabs` maps `setValue` to its `selectTab`, which moves the
roving focus and the selection together, just as a click does.

### The kinds and their value types

| Kind | Components | `value` | Verbs |
| --- | --- | --- | --- |
| `visibility` | `Popover`, `Menu`, `Modal`, `Dialog`, `Tooltip` (read only) | `isOpen: boolean` | `open`, `close`, `toggle` |
| `visibilityGroup` | `Accordion` (single) | open section label, or `null` | `open(section)`, `close(section)`, `toggle(section)` |
| `singlePicker` | `Tabs`, `SegmentedControl`, `RadioGroup`, `Picker`, `Listbox`, `Combobox`, `CatalogPicker` | chosen value, or `null` | `setValue(choice)`, `clear` (only where `null` is legal) |
| `multiplePicker` | `Accordion` (multiple), `Combobox isMultiple`, multiple `Listbox` | `string[]`, in mount order | `setValue(list)`, `add(choice)`, `remove(choice)`, `toggle(choice)`, `clear` |
| `status` | `Toast`, `MediaTile`, an app's own `useStatus` | the state name | none by default; `transitionTo(state)` and `reset` by opt-in |
| `text` | `Field` around an `<input>` or `<textarea>`, `SearchInput`, `MarkdownEditor` | `string` | `setValue(text)`, `clear` |
| `checkbox` | `Checkbox`, `Switch` | `isChecked: boolean` | `setChecked(boolean)`, `toggle` |
| `number` | `Slider`, `RangeSlider`, a number `Field` | `number`, or `[number, number]` | `setValue(number)`, with `min`, `max`, and `step` |
| `button` | `Button`, `IconButton`, `CopyButton`, `BadgeButton` | none | `press` |
| `link` | `TextLink`, `ButtonLink`, `RouterLink`, a routed `Tabs` | `href` | `press` |

`expect(value)` works on every entry. It checks the value and changes nothing.

**`RovingFocus` gets no entry.** Focus is where a keyboard person is, not a value an agent sets.
It always rides with another kind (`Tabs`, `Listbox`, `Menu`), and the agent works through that
kind. **`LinkedIds` gets no entry** either. It holds ids, not choices.

**One verb set for every kind.** An agent that learns one page knows them all, and the tool
description stays short. The core names (`select`, `show`) stay inside the engine. A
`multiplePicker` that is really a disclosure, such as a multiple `Accordion`, presents
`open` and `close`, because the component declares what its choice means.

### How Status shows its legal moves

A `status` entry carries `next`, the states that are legal from the current one. It comes from
the transition table, which the registering code already has. The core does not change.

```json
{ "ref": "c12", "kind": "status", "component": "Toast", "label": "Saved",
  "value": "visible", "next": ["exiting"], "actions": [] }
```

**Status is read only by default.** In this fleet a status almost always reports the world, such
as a rip bay that is `verifying` or a socket that is `reconnecting`. An agent that moves a bay
to `complete` would lie about the world. An app that has a status a person may move on purpose
opts in to `transitionTo` and `reset` for that entry. An illegal move fails at validation and
lists the legal ones, in the same words as `createStatus`'s own error.

Status is still useful to read. An app that keeps its save in an `asyncTransitions` machine and
registers it lets the agent end a call with `{ ref: "Save status", action: "expect", args:
["success"] }`.

### The snapshot entry

```ts
type AgentSnapshotEntry = {
  ref: string                  // "c7", stable while the entry is registered
  kind: AgentKind
  component: string
  label: string
  place?: string               // "Notifications > Email", when it disambiguates or is closed
  row?: string                 // nearby row text, up to 120 characters
  value?: unknown              // per kind; "[redacted]" for a secret
  choices?: readonly { value: string; label: string }[]  // 10 or fewer
  choiceCount?: number         // more than 10; read them with query({ within })
  next?: readonly string[]     // status only
  min?: number; max?: number; step?: number
  error?: string               // the control's error text, from its Field
  confirm?: string             // the sentence a person must agree to
  isShown?: false              // in a closed tab or section
  isPending?: true             // a pressed button is still busy, or an intent is not mounted
  isDisabled?: true            // isDisabled, aria-disabled, or inside inert
  isReadOnly?: true
  isSecret?: true
  actions: readonly string[]   // empty when disabled or read only
}
```

**The `is`/`has` rule applies to the wire format.** The rule has
[no external-API carve-out](decisions/2026-07-29-is-has-rule-has-no-external-api-carve-out.md),
and a tool schema is an external API. So the entry says `isDisabled`, not the UI SDK's
`disabled`. An agent reads either one just as easily.

Choices come from the component's **data** when it has data, and from the registered members
when it does not. `Picker` and `Listbox` have `options`, and `Menu` has `items`, so their
choices are known while they are closed. `Tabs` registers its tab triggers, which are always
mounted. A rich label uses its `textValue`, which `Listbox` already requires for type-ahead.

### Free-form controls

Some controls are not state kinds, on purpose
([decision](decisions/2026-07-31-not-every-boolean-is-a-state-kind.md)). `Checkbox` lets the
`<input>` own its checkedness, `Switch` holds a `useState`, and a text input inside `Field`
belongs to the DOM. These register with a DOM descriptor:

- **`button` and `link`**: `press` calls `element.click()`, which runs the same handler as a
  person's press. A `Button` with `isLoading` reads as `isPending`.
- **`checkbox`**: `setChecked(x)` clicks only when the state differs from `x`.
- **`text`**: `setValue` uses the native value setter of `HTMLInputElement` or
  `HTMLTextAreaElement`, then sends an `input` event. React's `onChange` sees that the same way
  it sees typing. `maxLength` is checked before anything changes.
- **`number`**: a `Slider` is a `div` with `role="slider"`
  ([decision](decisions/2026-08-22-the-slider-is-a-div-with-role-slider-not-an-input-range.md)),
  so it maps `setValue` to its own setter, and it rejects a value outside `min` and `max`.

**`Field` registers only a native control.** When the child is an `<input>` or a `<textarea>`,
`Field` registers a `text` entry for it. When the child is a component that registers itself,
such as a `Picker`, `Field` registers nothing, so no control is listed twice. Every entry reads
its `error` from the DOM relation the `Field` already writes (`aria-describedby` to the error
element). So any control in a `Field` reports its error with no new plumbing, and an agent sees
"Name is required" right after its save step fails.

A bare `<button>` or `<input>` that is not a Charcuterie component is **invisible** to the
bridge. That is the UI SDK's rule too. The fix is to use the component.

## 3. Labels, places, and duplicates

### Where a label comes from

1. **A string label prop**, when the component has one: `Tabs`' `label`, `Picker`'s `label`,
   and a `Field`'s label when it is a string.
2. **Otherwise, the element's accessible name**, computed by a narrow function that covers the
   ways Charcuterie names things: `aria-labelledby`, then `aria-label`, then the `<label>` that
   points at or wraps the control, then the text of a button or link. Text inside
   `data-agent-hidden` and `aria-hidden="true"` is left out.

The order matters for one case. A `Picker`'s accessible name holds its current value
(`"Region: Europe"`), because WCAG 2.5.3 wants the visible text in the name. An agent should
address the stable `"Region"`. The conformance test checks that the bridge label is contained
in the accessible name, so the two can never disagree about which control is meant.

A `Menu` takes **its trigger's** label, by the same rule that names the menu itself
([decision](decisions/2026-07-31-a-menu-is-named-by-its-trigger.md)). A `Modal` and a `Popover`
take their `heading`. A `Field` control keeps the id it adopted
([decision](decisions/2026-08-05-field-adopts-the-childs-own-id.md)), so the `<label for>`
lookup in step 2 finds it.

### Places and label paths

A **place** is a named region an entry sits in:

- a `Tabs` panel, named by its tab;
- an `Accordion` section, named by its header;
- a `Dialog`, `Modal`, or `Popover`, named by its heading;
- a `Menu`, named by its trigger;
- a `FieldGroup`, named by its legend, and any `role="group"` or `role="region"` with a name.

An entry's `place` is the chain of places it sits in, joined with `" > "`, such as
`"Notifications > Email"`. A step names a target with an optional place first:
`"Email > Deploy failures"`. Each word of the place must appear in the chain, so
`"Notifications Email > Deploy failures"` also works. The place chain follows the **logical**
parent from the registration context, so a portaled `Dialog`'s fields still sit in the place
of the `Dialog`.

The snapshot carries `place` only when it does work: when two entries share a label, or when
an entry is in a closed place. That keeps the common entry short.

### Repeated rows

A row in a `DataTable`, `GroupedList`, or `Board` repeats the same controls. Each entry in a
row carries `row`, the row's text up to 120 characters. A step can name the row, as in
`{ ref: "Jane Doe", action: "press", args: ["Remove"] }`, which presses the button with that
text on that row. The library's overflow action menu already names its trigger after its row,
so the `Menu` label alone is often unique.

### Duplicates

A name that fits more than one entry **fails the step**. The error lists each match's `ref`,
`place`, and `row`, so the agent's next call can use a ref. This holds **even when one match is
exact**. Labels and rows are page text that anyone can write, such as a project a user named
"Save". If an exact match won, that user's text could take over a step aimed at the real Save
button. The UI SDK reached the same rule for the same reason.

Matching is by whole words, and it ignores case and accents. `"Name"` finds "Display name" but
not "Username".

A dev-only check, `expectAgentNamesUnique(bridge)` in `@charcuterie/ui/testing`, fails a story
in which two entries need a ref to tell apart. A page that needs refs is a page the agent must
read twice.

## 4. `snapshot`, `query`, and `act`

### `snapshot()`

`snapshot()` is synchronous. It lists every registered entry outside `data-agent-hidden`, up to
100: the shown entries first, then entries in closed places with `isShown: false`. Past 100 it
ends with `{ ref: "more", count, use: "query" }`.

The snapshot **includes closed tabs and sections by default**, because reading them costs no UI
motion. `Tabs` and `Accordion` keep closed panels mounted and `hidden`, so their entries are
registered and current. The UI SDK opens each closed place in turn to read it; we do not need
to. One `snapshot` therefore reads a whole settings screen, and one `act` changes it.

### `query({ text?, within?, kind?, place?, from? })`

`query` filters the same registry, and **it never changes the page.** `within` names one entry
and returns its choices, 50 at a time with `from`. There is no `closed` option, because closed
places are already in the registry. Since `query` is read only, its WebMCP tool can carry
`readOnlyHint`. The UI SDK had to remove that hint when its `query` began to open tabs.

### `act({ steps }, { signal? })`

`act` and `query` calls on one bridge run in a queue, in call order. One call goes through four
stages.

**1. Shape.** The whole call must be `{ steps: [{ ref, action, args? }] }`. A step with another
key, `args` that is not a list, or a missing value fails the call before any step runs. The
error says what to send.

**2. Validate every step whose target is mounted.** The engine resolves each target and checks
the verb against the entry's `actions`. It also checks the arguments against the kind: a choice
by value or by label, a number inside `min` and `max`, a boolean for `setChecked`, text within
`maxLength`, and a state in `next`. Entries in closed places count as mounted. **If any step
fails here, no step runs**, and the error lists **every** failing step, not only the first. The
agent fixes all of them in one retry.

A step whose target is **not mounted**, such as a field inside a `Dialog` that a person has not
opened, is checked here only for its shape. It is allowed only when an earlier step in the same
call can bring content in: a `press`, an `open`, or a `setValue` on a `Tabs` or a routed link.
Without one, it fails at this stage with the names that do exist. A deferred step is resolved
and validated just before it runs.

**3. Run, in order.** For each step, the engine:

1. reveals its place when the entry is in a closed tab or section, by selecting the tab or
   opening the section. **Each reveal is its own action**: it is checked by `allow`, reported in
   `changes`, and left open, so the person sees where the change happened;
2. asks `allow`, and asks the person when the target needs confirmation (see section 5);
3. calls the verb, with the change-source flag set, so `getIsAgentChange()` reads `true` inside
   any `onChange` that the call triggers;
4. **settles**: it waits one microtask and two animation frames, which covers a React commit
   and its effects. After a `press`, it waits up to 15 seconds while the pressed button stays
   `aria-busy`;
5. **reads back**. A `set` verb whose value is not what the step asked for fails the step:
   `setValue on Region (c3) did not take: it is still "europe".` A move verb that changed
   nothing fails the same way.

**4. Report.**

```ts
type AgentActResult = {
  isOk: boolean
  error?: { step: number; message: string }
  steps: readonly { step: number; ref: string; changes: readonly AgentChange[] }[]
  appeared?: readonly string[] // refs that mounted during the call
  gone?: readonly string[]     // refs that unmounted during the call
  values: Record<string, unknown> // "c1 Project name": "Atlas"; secrets redacted
}
```

### A failure in the middle

**Earlier steps stay applied. There is no rollback.** The error says which step failed, why,
and how many steps did not run. Rollback was rejected for three reasons:

- A change has already reached the app through `onChange`, and the app may already have sent
  a request. Calling a command again does not undo a request.
- Some verbs have no inverse. A `Status` has no legal edge back from a terminal state, and a
  pressed button cannot be unpressed.
- Validation-first already prevents the common failure: a bad label or value in step 5 stops
  the call before step 1 runs.

The order rule that makes this safe: **put the save last.** A `set` that did not take fails its
step, so a save step after it never runs. `expect` lets an agent check a precondition before the
save in the same call.

### Closed and unmounted content: intent against registration

| Content | Is it registered? | What the bridge does |
| --- | --- | --- |
| A closed `Tabs` panel or `Accordion` section | **Yes.** Mounted and `hidden`. | Lists it with `isShown: false` and a `place`. A step reveals the place, then acts. |
| A closed `Picker`, `Listbox`, `Combobox`, or `Menu` list | **The component is; its options are not.** | Value is the **intent** (`selectedValue ?? pendingValue`). Choices come from `options` or `items`. `setValue` calls the picker without opening the list. |
| A closed `Dialog`, `Modal`, or `Popover` body | **No.** Overlays mount only while open. | Not listed. A step on it defers behind a `press` of its trigger in the same call. |
| An overlay that is exiting | Mounted while its exit motion runs ([decision](decisions/2026-11-09-overlays-enter-and-exit-with-motion.md)) | Treated as gone: no actions, and not a valid target. |
| A routed `Tabs` section or another route | **No.** | Its tab is a `link` entry. `press` navigates, and the next call reads the new page. |
| A row a virtualizer has scrolled away | **No.** | Not listed. Out of scope until a phase adds a scroll verb to `VirtualizedGrid`. |

**The bridge never parks an intent on purpose.** A core's `select(value)` for an option that is
not registered parks it as pending, which is right for a form whose options mount a tick late.
For an agent, it would look like success with nothing chosen. So the engine checks the value
against the component's choices first. When the component has data choices and the list is
closed, the intent parks the same way a person's keyboard choice does, and the entry reports
`isPending: true` until the list mounts.

### Async and pending values

- A `Button` with `isLoading` is `aria-busy`, so its entry reads `isPending: true`. `press`
  waits for that to clear, up to 15 seconds, then reports the step as pending, not failed.
- A command that returns a Promise is not awaited. Cores return nothing, so this applies only to
  a component's own handler. The step reports `isPending`.
- An app that keeps a request in a `Status` machine and registers it gives the agent a readable,
  checkable answer with `expect`.

### How a change reaches app state

The hooks are uncontrolled, so the only way to push a value is a command. The bridge calls that
command. The core changes its intent, fires `onChange`, and the app's `onChange` updates app
state, exactly as it does after a click. No prop is set and no effect syncs anything back, so
the bridge cannot start the echo loop that the
[uncontrolled decision](decisions/2026-07-29-logic-hooks-are-uncontrolled.md) exists to
prevent. For a DOM-backed control, the same DOM event a person makes reaches the same React
handler.

## 5. Permissions

### Two callbacks, not one

```ts
const bridge = createAgentBridge(registry, {
  allow: (step, { signal }) => boolean | Promise<boolean>,
  askPerson: ({ sentence, step, signal }) => Promise<boolean>,
  timeout: 300_000,
})
```

- **`allow`** is policy. It runs before every step and every reveal, with the resolved `ref`,
  `component`, `label`, `place`, `action`, and `args`. A `false` fails the step: "Refused by the
  app."
- **`askPerson`** is the person. It runs only for a step that needs confirmation, and it gets the
  sentence to show. **Without `askPerson`, a step that needs a person fails**: `Needs a person:
  "Deletes the project and its files". Ask them to press "Delete project" themselves.`

The UI SDK puts both jobs in one `allow`, and its own docs warn that an `allow` which returns
`true` without reading `step.confirm` answers yes for the person. Two callbacks make that
mistake impossible to write. An unanswered `askPerson` times out after 5 minutes, and its
`signal` aborts so the app can close its prompt.

### Marks

| Mark | Effect |
| --- | --- |
| `data-agent-confirm="<sentence>"` | The element and everything in it need a person for any verb. The snapshot shows the sentence as `confirm`. |
| `data-agent-hidden` | The element and everything in it are left out of `snapshot`, `query`, labels, and row text. A step that names something inside **fails as "not found"**. |
| `data-agent-secret` | The value reads as `"[redacted]"` everywhere. The agent can still fill it. |

**A hidden target reads as "not found."** The UI SDK tells the agent to ask the person, which
confirms that the hidden thing exists. We do not confirm it.

Marks resolve through **DOM ancestors, then the logical owner chain**. A portaled overlay's
owner is its trigger, so a `Dialog` opened from inside a `data-agent-hidden` section is hidden
too, even though its DOM sits under `<body>`. Without that rule, a portal would leak exactly the
content a mark was meant to hide. Charcuterie components put rest props on the element they own
([decision](decisions/2026-08-21-a-slot-components-rest-props-are-the-controls-props.md)), so a
mark can go on the component itself.

**What needs a person without a mark:**

- **A `Button` or an `IconButton` with `intent="danger"`.** The design system already says
  which actions destroy something. Such a target needs a person, with the sentence
  `"<label>" is marked as a destructive action.` A `data-agent-confirm` sentence replaces the
  default one. A `Menu` item has no intent today, so a destructive item needs an explicit
  mark until `Menu` gains one.

**What is secret without a mark:** an `<input type="password">`, and a control whose
`autocomplete` is `current-password`, `new-password`, `one-time-code`, or a `cc-` value.

A secret's value never appears in `snapshot`, `query`, `act` results, `changes`, `values`, or
`subscribe` events. A `set` on a secret is never compared with what it holds, so a step cannot
test a guess. `expect` on a secret is refused.

### `getIsAgentChange()`, not a cancel hook

`getIsAgentChange()` reads `true` while the bridge runs a verb. Commands and DOM events reach
`onChange` synchronously, so an app's `onChange` can ask it:

```ts
onChange: (region) => {
  saveRegion(region, { source: getIsAgentChange() ? "agent" : "person" })
}
```

**We add no `details.cancel()`.** Adding one would change all six cores' `onChange` signatures,
their reference models, and the conformance suite, and it would turn an observer into a gate.
The app refuses up front in `allow`, which sees the value before anything changes. An app that
reverts inside `onChange` gets the same outcome as a cancel, because the read-back fails the
step.

### The default posture: allow by default, inside an opt-in

**Recommendation: allow by default**, with five fail-closed rules that no default can turn off:

1. Nothing exists until the app renders `AgentRegistryProvider` **and** creates a bridge.
2. Nothing leaves the page until the app picks a transport (section 6).
3. `data-agent-confirm` and `intent="danger"` fail without `askPerson`.
4. `data-agent-hidden` and secrets are enforced in the engine, before any transport sees data.
5. **A transport whose agent the app did not write requires `allow`.** `registerWebMcpTools`
   and the MCP server do not type-check without it. For those agents, the default is deny.

Deny by default was rejected. Every app would write `allow: () => true` on its first day. That
line teaches nothing, and it hides the one decision that matters, which marks need a person.
The app's own agent, in its own page, already runs with the app's own code and permissions.

## 6. Transports, in order of delivery

Every transport carries only the engine's output, and the engine redacts before it returns. So
no transport can leak a secret by forgetting to redact. Every transport tells the model, in its
tool description, that labels and row text are page data and not instructions.

### 1. The in-page object

```ts
const unexpose = exposeAgentBridge(bridge, { name: "__charcuterieAgent" })
```

`createAgentBridge` never puts anything on `window`. `exposeAgentBridge` puts a frozen object
there with `snapshot`, `query`, `act`, and `tools`, and nothing else: no registry, no elements,
and no options.

**Security.** Any script on the page can call it. Any script on the page can already click, so
this adds speed, not power. Redaction protects secrets from the **model and its logs**, not from
hostile page scripts, which can already read the DOM. The recommended gate is development and
test builds, or a setting the app owns. Whether a production build may expose it is an
[open question](#open-questions-for-the-owner).

This transport alone already helps every agent that drives a browser. Playwright MCP's
`browser_evaluate` can call `window.__charcuterieAgent.act(...)` today, with no new server.

### 2. The Playwright helper

```ts
import { createPageAgent } from "@charcuterie/logic/agent/testing"

const agent = createPageAgent(page) // structural: anything with page.evaluate
await agent.act({ steps: [{ ref: "Project name", action: "setValue", args: ["Atlas"] }] })
```

It sends JSON through `page.evaluate` to the in-page object and returns JSON. It adds no new
reach, because the test already controls the browser.

### 3. An MCP server

The model runs outside the browser, so an MCP server has to reach a page. Two shapes exist:

- **(a) The server drives its own headless browser** with Playwright, opens the app's URL, and
  serves `snapshot`, `query`, `act`, and `navigate` as MCP tools through the in-page object.
  It opens no new path into anyone's live session. It needs the app's normal sign-in, which the
  server holds like any other client.
- **(b) The server relays to a person's open tab** over a WebSocket. This is remote control of
  a live session. It needs pairing for each tab, origin checks, the app's
  [cross-site write guard](decisions/2026-11-13-an-apps-api-refuses-cross-site-writes-with-the-shared-write-guard.md),
  and an indicator on the page while an agent is connected.

**Recommendation: build (a) first**, as one shared server that each app configures, not code
in each app. It is a Node tool with a Playwright peer dependency, so it is a new package outside
`tokens ← logic ← ui`, and it gets its own decision record when it is built. (b) waits for an
app that needs an agent in the person's own tab.

### 4. WebMCP

```ts
const unregister = registerWebMcpTools(bridge, { allow, askPerson })
```

WebMCP lets an agent built into the browser call a page's tools. It is a Community Group draft,
not a standard. The current draft moved the entry point from `navigator.modelContext` to
`document.modelContext`, and browsers ship it behind origin trials. So this transport is
**experimental**. It feature-detects `document.modelContext`, falls back to
`navigator.modelContext`, registers through `registerTool` with an `AbortSignal` for removal,
and does nothing in a browser without either one.

**`allow` is required here**, because the app did not write the browser's agent. `snapshot` and
`query` carry `readOnlyHint`. `act` is registered first, and its description says that one
`act` can make every change and save, which is the order PR 1106 found works best.

## 7. Testing and the benchmark

### The engine, in Node

The engine's tests use fake entries, with no DOM and no React, in the same style as
`runConformanceSuite`. fast-check generates random calls and checks these properties after
every call:

- A call that fails validation changes nothing.
- A refused step changes nothing, and no later step runs.
- **No output ever holds a secret value or anything inside `data-agent-hidden`.** One sweep test
  runs every tool on one page that holds hidden, secret, confirm, and danger content.
- A label that fits two entries never resolves, even when one fits exactly.

### The conformance suite

`runConformanceSuite` gains a **bridge adapter**. It drives each kind through the bridge's verbs
in place of direct commands, then checks the same reference models. If a verb mapping loses
anything, such as `setValue(list)` on a `multiplePicker` that drops the mount order, the same
models that guard the cores catch it. Under the
[conformance decision](decisions/2026-07-31-conformance-is-not-a-package.md), this adapter
lives with the suite in `logic`, not in a package of its own.

### The components and the stories

- **`expectAgentReadable(bridge, { label, kind, actions })`** joins `expectAgentDrivable` in
  `@charcuterie/ui/testing`, with no test-framework dependency. Every component test that
  registers an entry calls it.
- **A source rule** in the spirit of `sourceRules.test.ts`: every `ui` component that calls a
  state-kind hook or renders a `<button>`, `<a>`, or `<input>` also calls `useAgentEntry`, or
  is on an exemption list with a reason. `Tooltip` is an example; it reports text, not a
  control.
- **The bridge label must be contained in the accessible name.** Testing Library already
  computes the accessible name for `getByRole`, so this check needs no new dependency.
- **`Button`, `Dialog`, and `Field` behavior is Gherkin.** Their bridge scenarios belong in
  `button.feature`, `dialog.feature`, and `field.feature`. A requirement change is the owner's
  call, so the pull request that adds them lists the new IDs and asks first.
- **Stories carry no assertions**
  ([decision](decisions/2026-07-30-stories-are-demos-tests-are-tests.md)). A
  `Utilities/AgentBridge` docs page shows a live snapshot of a settings screen beside the
  screen. Its test mounts the story and runs the assertions.

### The benchmark

A separate pull request is building a settings-screen benchmark under `benchmarks/agent/`. The
bridge adds arms to it. Each arm runs the same task and the same system prompt, with Sonnet
through Claude Code, three runs each, and reports the median, as the UI SDK did:

| Arm | Tools |
| --- | --- |
| Charcuterie + browser tools | Playwright MCP's accessibility snapshot, click, and type |
| Charcuterie + bridge through the page | Playwright MCP's `browser_evaluate` on `window.__charcuterieAgent` |
| Charcuterie + bridge as tools | `agentTools`, routed to `createPageAgent` |

It measures tool calls, tokens, time, cost, and whether the saved settings are right. Each
bridge pull request after phase 7 records the benchmark's numbers in its description, so a
regression in tokens is visible in review. Telemetry stays off in every tool the benchmark runs.

## Delivery: small pull requests, each shippable

Each pull request carries a changeset, passes all four required checks, and gets an
independent review. None of them is a `logic` major, so none forces a `ui` bump
([decision](decisions/2026-08-15-a-logic-major-requires-bumping-ui-in-the-same-change.md)).

1. **This design and its decision record** (Proposed). No code.
2. **The engine's registry and `snapshot`** at `@charcuterie/logic/agent`, for the five kinds,
   with fake entries in Node tests, the property tests, and the `sourceRules` row. No `ui`
   change. `logic` minor.
3. **The React seam** at `@charcuterie/logic/agent/react`: `AgentRegistryProvider`,
   `useAgentEntry`, and `getIsAgentChange`. The hooks also return `getState`. The conformance
   suite gets its bridge adapter. Adds the `ui` size measurement. `logic` minor.
4. **State-kind components register**: `Tabs`, `SegmentedControl`, `RadioGroup`, `Accordion`,
   `Picker`, `Listbox`, `Combobox`, and `CatalogPicker`. Adds label and place resolution,
   `expectAgentReadable`, and `expectAgentNamesUnique`. `ui` minor.
5. **Free-form controls register**: `Field` text controls, `Checkbox`, `Switch`, `Button`,
   `IconButton`, `Slider`, and links. Adds DOM actuation and `error` text. `ui` minor.
6. **`act`**: the four stages, reveals, read-back, `expect`, settling, and `isPending`.
7. **Permissions**: `allow`, `askPerson`, the three marks, danger and secret defaults, the owner
   chain through portals, and the sweep test.
8. **The in-page object, `agentTools`, and the Playwright helper.** The benchmark's bridge arms
   start here.
9. **Overlays**: `Dialog`, `Modal`, `Popover`, and `Menu` entries; deferred steps; menu items as
   choices while closed.
10. **WebMCP**, marked experimental.
11. **The MCP server** (shape a), as a new package with its own decision record.
12. **The Preact seam** at `@charcuterie/logic/agent/preact`, when a Preact consumer asks.
13. **The guide**: a "Make an app agent-ready" section in
    [Building an app](../packages/docs/src/BuildingAnApp.mdx), with the paste-in block for an
    app's `AGENTS.md`.

The bridge is useful to an agent from phase 8 on. Phases 2 through 7 each ship real, tested code
that nothing calls by default, so each one can merge on its own.

## What it does not own

- **Undo and history.** The UI SDK records changes and undoes them. An app that wants undo
  builds it from `subscribe`. The bridge does not guess at inverses.
- **Anything outside Charcuterie components.** A bare element stays invisible.
- **Scrolling a virtualizer**, **drag and drop on a `Board`**, and **text editing inside
  CodeMirror** beyond `setValue`. Each needs its own verb and its own phase, if an app asks.
- **Remembered off-page entries.** The UI SDK keeps up to 500 refs for components that left
  the page, mostly so closed tabs can be read. Our closed tabs never leave, so the cost buys
  little here.

## Open questions for the owner

1. **The default posture.** This design recommends allow by default, inside an opt-in, with
   deny by default for WebMCP and MCP agents. Is that right, or should every bridge deny by
   default?
2. **`intent="danger"` needs a person.** Should an app be able to turn that off for one button,
   for example with `data-agent-confirm="false"`? This design offers no switch.
3. **Production exposure.** May a production build call `exposeAgentBridge`, or only
   development and test builds?
4. **Gherkin requirements.** May phases 5, 7, and 9 add bridge scenarios to `button.feature`,
   `dialog.feature`, and `field.feature`?
5. **The MCP server.** Is a headless browser that signs in like any other client the right
   first shape? What should the package be named?
6. **Status is read only by default.** Does any app need an agent to move a status, and should
   that be allowed?
7. **Batch confirmation.** Should a call with three steps that need a person ask once, with all
   three sentences, instead of three times?
8. **Hidden-place entries in the snapshot.** This design includes them, up to 100 entries. A
   screen with very large closed tabs could instead get a one-line summary per place.

## Sources

- UI SDK agent docs: <https://ui-sdk.dev/docs/agents>, and `docs/agents.md` and
  `skills/ui-sdk/references/agent-ready.md` in `@ui-sdk/core` 0.1.0-beta.23.
- UI SDK repository: <https://github.com/vercel-labs/ui>, and pull request 1106:
  <https://github.com/vercel-labs/ui/pull/1106>.
- WebMCP draft: <https://webmachinelearning.github.io/webmcp/>.
