# `@charcuterie/logic`

The five Charcuterie state kinds, as framework-free cores with React 19 and Preact
bindings. No components — those are `@charcuterie/ui` (M3).

```
@charcuterie/logic            React 19 binding (default entry)
@charcuterie/logic/core       framework-free factories, zero dependencies
@charcuterie/logic/preact     Preact binding (no preact/compat)
@charcuterie/logic/jotai      optional store adapter
@charcuterie/logic/signals    optional store adapter
@charcuterie/logic/query      request/response data layer (TanStack Query)
@charcuterie/logic/openapi    the typed HTTP seam, for a backend with an OpenAPI spec
@charcuterie/logic/agent      the agent bridge's engine (read only so far), zero dependencies
@charcuterie/logic/agent/react  the agent bridge's React seam: the provider, the scopes, and readAgentName
```

## `@charcuterie/logic/query` — the data layer

The fleet's one way to fetch: TanStack Query for caching, and the defaults two
apps had already tuned before this existed.

```tsx
import { QueryProvider } from "@charcuterie/logic/query"
import {
  createApiClient,
  createApiHooks,
} from "@charcuterie/logic/openapi"
import type { paths } from "./__generated__/api.gen.ts"

const fetchClient = createApiClient<paths>({ baseUrl: "/" })
export const api = createApiHooks(fetchClient)

const App = () => (
  <QueryProvider>
    <Jobs />
  </QueryProvider>
)

const Jobs = () => {
  // path, params, and response are all typed off the OpenAPI spec:
  const { data } = api.useQuery("get", "/jobs")
  return <JobList jobs={data ?? []} />
}
```

`createQueryClient` keeps react-query's own defaults — **retries stay on**, so
the layer recovers from a transient blip — and deep-merges any override. A
polling app that wants a failed request to *not* retry (because backoff would
keep stale data on screen) opts out explicitly:
`createQueryClient({ defaultOptions: { queries: { retry: false } } })` — the call
rip-deck and board-games make. All three libraries are **optional** peers, and
the two subpaths opt into different ones: `./query` needs only
`@tanstack/react-query`, and `./openapi` adds `openapi-fetch` +
`openapi-react-query`. An app with no OpenAPI document imports `./query` alone
and installs neither — [why they are separate
subpaths](../../docs/decisions/2026-08-13-the-openapi-seam-is-its-own-subpath-not-part-of-query.md).

The `paths` type is generated from the backend's OpenAPI document by
`openapi-typescript` and committed as a `.gen.ts` file that Biome and ESLint
ignore — see [the generated-schemas
decision](../../docs/decisions/2026-08-11-typed-api-calls-via-openapi-typescript-generated-schemas-committed.md).
This is the **request/response** layer; the RxJS **push** layer (SSE/WebSocket)
is the separate, future `@charcuterie/streams`.

## The five kinds

| Kind | Question it answers | Used by |
| --- | --- | --- |
| `createVisibility` | Is this shown? | Modal, Drawer, Popover, Tooltip, Disclosure |
| `createVisibilityGroup` | Which **one** is shown? | Tabs, Accordion, a Menu's submenus |
| `createSinglePicker` | Which **one** is chosen? | Radio, Select, segmented control |
| `createMultiplePicker` | Which **set** is chosen? | Checkbox group, multi-select filter |
| `createRovingFocus` | Which one is **tabbable**? | Listbox, Menu, Toolbar, Tab list |
| `createStatus` | Where in a **lifecycle**? | Badge, LiveStatusIndicator, ProgressBar |

The last two are new in v2; see
[the five-state-kinds decision](../../docs/decisions/2026-07-29-five-state-kinds.md).
`createLinkedIds` sits alongside them as shared `aria-controls` / `aria-labelledby`
bookkeeping — it holds no user-facing state, so it is not a sixth kind.

### `useFlipList` is not a kind either

It holds no state at all. It reads layout before a commit, reads it again after, and
plays the difference back as a transform — so there is no core, no store, and no Preact
twin to keep in step. It lives in the React entry because that is where its two halves
(a render-phase measurement, a layout effect) have to sit.

```tsx
const listRef = useFlipList({ signature: ids.join(",") })

<ul ref={listRef}>
  {ids.map((id) => <li data-flip-key={id} key={id}>…</li>)}
</ul>
```

Two apps had grown this independently — queuepilot's poster grid and Docket's phase
list — which is the threshold for it belonging here rather than in either of them.
Duration and easing come from `--duration-normal` / `--easing-standard`, so a re-order
moves at the same speed as everything around it and `prefers-reduced-motion` is already
handled: `@charcuterie/tokens` collapses every duration to `0ms` inside that query, and
the hook returns early on a zero.

## Shape

Every core is `{ getState, subscribe, ...commands }` plus pure selectors:

```ts
import {
  createVisibilityGroup,
  selectIsKeyVisible,
} from "@charcuterie/logic/core"

const tabs = createVisibilityGroup()

const release = tabs.register("overview")

tabs.show("overview")

selectIsKeyVisible(tabs.getState(), "overview") // true
```

`getState()` returns a **frozen object whose identity changes only when the state does**.
That is load-bearing, not housekeeping: `useSyncExternalStore` re-renders on identity, so
a core that rebuilt its derived arrays on every read would re-render a whole listbox for
nothing — and, in the Preact binding, loop.

The React and Preact hooks flatten that into one object:

```ts
const { register, show, visibleKey } = useVisibilityGroup()
```

They are **uncontrolled**: `visibleKey` is an initial value, and `onChange` is the
observation escape hatch. See
[the uncontrolled-hooks decision](../../docs/decisions/2026-07-29-logic-hooks-are-uncontrolled.md).

## Intent, registration, and what falls out

The four member-having kinds store *what the consumer asked for* and derive the public
answer from that plus who is currently mounted. Three properties come free:

- **A value set before its member mounts is not lost.** It parks in
  `pendingKey`/`pendingValue(s)` and is promoted on registration — which is what makes a
  form's initial value survive its options mounting a tick later.
- **A remount round-trips.** StrictMode's double mount, a route change, a virtualised list
  scrolling a row out and back — the intent was never discarded, so it comes back
  selected.
- **The invariants are true by representation.** "At most one visible" is one field.
  "`selectedValue` is always a registered option or `null`" is a derivation, not a rule six
  commands have to remember.

Registrations are a **multiset**, not a set. Two things register the same key more often
than you would guess, and with a plain set the first unmount unregisters it out from under
the survivor.

`createRovingFocus` breaks the symmetry in one direction on purpose: unregistering the
*focused* member moves focus to its neighbour rather than parking it, because a keyboard
user whose row disappeared expects the next row.

## Store injection

```ts
import { createStoreFromJotai } from "@charcuterie/logic/jotai"

useVisibility({ createStore: createStoreFromJotai(jotaiStore) })
```

The seam has exactly three members — `get`, `set`, `subscribe` — and the default is a
20-line observable ref with no dependencies. Jotai is not a dependency; see
[the store-injection decision](../../docs/decisions/2026-07-29-store-injection-not-a-jotai-dependency.md).

## Testing

```bash
pnpm vitest run --project logic       # cores, node
pnpm vitest run --project logic-dom   # React + Preact bindings, chromium
```

`src/conformance/` holds **one** model-based suite that runs against five adapters: the
core, the core over a Jotai store, the core over a `@preact/signals-core` store, the React
19 binding, and the Preact binding. fast-check generates random command sequences, applies
each to both a naive reference model and the real thing, and asserts after **every** step.

The DOM adapters mount a host component that renders `null` and rebuild `getState()` from
the **last committed render** — so a binding that failed to re-render reads stale and the
model catches it on the next assertion.

Mutation-checked, because a green suite that cannot fail proves nothing:

| Deliberate regression | Result |
| --- | --- |
| multiset → plain `Set` in `registrations.ts` | 15 core properties fail |
| Preact `useStoreValue` stops subscribing | 10 Preact properties fail, React unaffected |

> **Sandbox note.** The `logic-dom` project needs a chromium build. The agent container
> ships browsers for its **own** globally-installed Playwright at a root-owned
> `/opt/pw-browsers` and points `PLAYWRIGHT_BROWSERS_PATH` there. As of 2026-08-24 that
> directory holds chromium **1234** and this repo's Playwright wants **1234**, so the run
> works with no override — but the two agree **by coincidence**, not by design. Each side
> moves on its own schedule, and two repos in the fleet already disagree.
>
> When the run dies naming a build number that is not in `/opt/pw-browsers`, install this
> repo's build somewhere writable rather than changing the repo:
>
> ```bash
> PLAYWRIGHT_BROWSERS_PATH=/tmp/pw-browsers pnpm playwright install chromium-headless-shell
> PLAYWRIGHT_BROWSERS_PATH=/tmp/pw-browsers pnpm vitest run --project logic-dom
> ```
>
> `/tmp`, not `$HOME/.cache/ms-playwright` — M2 recommended that path and it was wrong even
> then. `--dry-run` on the install prints the exact revision without downloading.
>
> ⚠️ **Never bump this package's Playwright to match the container**, and never edit
> `vitest.browser.config.ts` for it. The pinned version is what CI installs and what the
> conformance suite is measured against. ⚠️ **Never report the browser suite as unrunnable**
> — it runs fine under the override; say that you used it.

## What is deliberately not here

Floating positioning, dismiss layers, focus traps, typeahead, virtualisation, and date
logic. Those arrive in M4 on `@floating-ui/react`, which is *controlled by construction* —
you pass state in, it never stores it — so `VisibilityGroup` stays the sole owner. Radix,
Base UI, and Ark UI all own `open` themselves, which is the conflict this package exists to
avoid.

## Priority layouts

`selectPriorityLayout` from `@charcuterie/logic/core` compares measured layout
candidates. Each section declares a numeric `priority`, allocated `width` and
`height`, optional minimum dimensions, and an optional media `aspectRatio`.
Required content fits first; useful area is then maximized in descending
priority order. `idealArea` caps a section once it has enough space. Candidate
order breaks ties. The function is framework independent; apps own their
measurements, content, and rendering.

Optional sections declare a separate numeric `visibilityPriority` and a candidate
may mark them `isHidden`. Visible content must fit its minimum dimensions first.
Among fitting candidates, higher visibility priorities survive before lower ones;
focus `priority` then spends the remaining space. Hidden optional sections consume
no minimum dimensions and contribute no useful area. Omit `visibilityPriority`
for required sections such as controls. Apps enumerate measured visibility states;
the selector never changes the candidate or silently clips content.

## Charts

`@charcuterie/logic/charts` exposes the shared TanStack chart definition and standalone SVG renderer. `/charts/react` and `/charts/preact` expose `ChartPlot` for native framework surfaces, with common `ChartOptions`, hover/touch/keyboard interaction, and optional reduced-motion-aware transitions. TanStack is pinned to 0.18.0 while alpha. Importing the core or existing bindings does not load this engine.

The existing `renderChartSvg` in `/core` remains the portable fallback for constrained clients. Both engines accept grouped bars, signed stacks (`barLayout: "stacked"`), lines, and null samples. Null is unavailable, never zero. Apps supply series and labels; no engine performs requests or calculates report data.

### Compact portable chart previews

`renderChartSvg` accepts `isSparkline: true` for small, always-visible trends in
constrained displays. Pass the preview's `width` and `height`; the SVG stretches
into its container without axis labels or dense point markers. Missing values
still break lines, isolated observations remain visible, negative values remain
in the domain, and the title and description remain accessible. Full charts keep
their existing default presentation. Interactive chart facades continue to render
full detail; `isSparkline` applies to the portable renderer.

## The agent bridge engine

`@charcuterie/logic/agent` is the engine of the [agent bridge](../../docs/2026-12-03-agent-bridge-design.md):
a registry of what a page offers, and the reads an agent uses to see it. This
release is the read half — `snapshot` and `query`. Nothing here can change a page.

```ts
import {
  createAgentBridge,
  createAgentRegistry,
} from "@charcuterie/logic/agent"

const registry = createAgentRegistry()

registry.register({
  component: "Checkbox",
  kind: "checkbox",
  label: "Weekly digest",
  ownership: "dom",
  read: () => true,
})

const bridge = createAgentBridge(registry, {
  canRead: (entry) => entry.place !== "Billing",
})

bridge.snapshot()
// [{ ref: "k3x9m2q7z4bec1", kind: "checkbox", component: "Checkbox",
//    label: "Weekly digest", value: true, actions: ["setChecked", "toggle"] }]

await bridge.query({ within: "Region", text: "europe" })
```

When `within` fits more than one entry, `query` returns an error with `refs`: the ref
of every entry it fits, in mount order. Read each one by its ref, or ask again with a
place that tells them apart. The message describes the matches for a person; use
`refs`, never refs parsed out of the message, which page text can spell.

```ts
const answer = await bridge.query({ within: "Remove" })

if ("refs" in answer && answer.refs) {
  for (const ref of answer.refs) {
    await bridge.query({ within: ref })
  }
}
```

Every output goes through one projection. It drops entries in a region marked
`data-agent-hidden` and entries `canRead` refuses, redacts a filled secret's value,
never emits a secret field's error or description text, and withholds a value that is
a hidden choice. A field is secret when it is marked `data-agent-secret`, when it is a
password field, or when any `autocomplete` token is a password, a one-time code, or a
`cc-` value. `query` matches only what `snapshot` would show, and no diagnostic quotes
the agent's own text.

`canRead` decides first, from the page's own names: the label, the place, and the row
as the components give them. A secret elsewhere on the page cannot change what the
policy sees. A secret's error state comes only from `getHasError`, and a secret
`status` lists no states. The engine never rewrites its own strings, such as kinds,
actions, and diagnostics, even when a secret spells one. A read started from inside
`canRead` or a descriptor callback is refused: `snapshot` returns no entries, `query`
returns an error, and neither calls anything. A read that spans a change to the
registry, such as a commit inside a callback, or any synchronous change to the DOM, such
as an `invalid` handler that adds `data-agent-secret`, is thrown away and runs once more.
If the page changed again, it fails closed: `snapshot` returns no entries, and `query`
returns "The page changed during the read. Read it again." Changes inside a shadow root
or an iframe are caught only by checking again, at the end of the read, the privacy
marks and the name sources it read. Call `registry.markChanged()` when a
registered descriptor's fields change without `update`; the React seam does this for you.

Each `read` must return its kind's wire shape: a boolean for `checkbox` and `visibility`,
a string for `text`, `status`, and `link`, a string or `null` for `singlePicker` and
`visibilityGroup`, a string array for `multiplePicker`, and a number or a pair of numbers
for `number`. Anything else is a read failure. A place path or an ambiguity message is
checked whole, because two safe names can join into a secret. One that holds a secret or
hidden text is withheld (`isPlaceWithheld: true`), never rewritten.

Names are author text. A `label`, a place's label, and a row's label must hold no user
data and no text from a hidden region. The engine withholds a secret entry's name that
holds the entry's own value, and a computed name that holds a secret or hidden text it
knows; such an entry says `isNameWithheld: true` and is reached by its ref. Give a secret
field `getHasError`, so its error is read as a fact. A callback that throws never puts its
message in an output: the entry says `hasReadFailure: true`, or is left out when the
failure is in its marks, its name, its place, or `canRead`.

The cross-field check is a backstop with limits. Text a page echoes from a secret or a
hidden region into a field that is not secret is the app's bug, and the engine may not
catch it. The scrub finds only exact matches of 4 or more characters in text, and it
never scrubs a number value, so a quantity of 482 stays visible beside a PIN of 482.
Mark the field secret, or keep the text out of it.

### The React seam

`@charcuterie/logic/agent/react` is how a React tree feeds the registry. It reaches
`react` alone, and not the engine, so a page can render the provider from its first
paint and load `@charcuterie/logic/agent` only when an agent connects.

```tsx
import {
  AgentPlaceScope,
  AgentRegion,
  AgentRegistryProvider,
  createAgentRegistry,
  useAgentEntry,
} from "@charcuterie/logic/agent/react"

const registry = createAgentRegistry()

const App = () => (
  <AgentRegistryProvider registry={registry}>
    <AgentPlaceScope label="Notifications">
      <DigestCheckbox />
    </AgentPlaceScope>
    <AgentRegion isHidden>
      <RecoveryCodes />
    </AgentRegion>
  </AgentRegistryProvider>
)

// Later, when an agent connects:
const { createAgentBridge } = await import("@charcuterie/logic/agent")
const bridge = createAgentBridge(registry)
```

- **`useAgentEntry(descriptor)`** registers in a layout effect and releases on unmount,
  and while a Suspense fallback hides it. It reads the descriptor through a latest-ref,
  refreshed in the layout phase, so a prop change never re-registers. It returns
  nothing. **`useAgentEntryNode(descriptor)`** registers the same way and returns the
  entry's node, for a component that renders places it owns. Neither calls its
  descriptor, even one that is a function. **`useBuiltAgentEntry(build)`** and
  **`useBuiltAgentEntryNode(build)`** take a function that returns the descriptor: a
  provider calls it once a render, and with no provider nothing does, so a component
  outside one builds no descriptor, and it is called with no argument.
  **`useBuiltAgentEntryInComposite(build)`** and
  **`useBuiltAgentEntryNodeInComposite(build)`** call it with the `AgentCompositeScope`
  the entry is part of, an `AgentComposite`, or `null`: its `getKind()` reads the
  composite's own `kind`, once a read pass, and `outer` is the composite it is nested in,
  so a part can choose what it gives, as `Picker` does.
- **`trackAgentElement(node, instanceId, key)`** is a ref callback that holds an element a
  component renders, by ref, under its entry's node, and **`requireAgentElement`** reads it
  back in a descriptor callback, or throws. Use them only inside a provider, where
  `useAgentEntryNode` gives a node. The callback returns no cleanup: React 18 and React 19
  both detach it with a call with `null`, which removes only what that callback attached.
  **`attachAgentElement`** and **`findAgentElement`** are the store behind them, which needs
  no provider: code that tracks elements by hand shares it with the stock controls. A page with no provider loads none of the work behind
  them, nor the live descriptor or the place scope: the provider brings it.
- **`AgentPlaceScope`** names a region an entry sits in, with `label`.
  **`AgentOwnedPlaceScope`** names a place a control renders and owns, such as a tab
  panel: pass `owner`, the node `useAgentEntryNode` returns, and `getLabel`, which reads the
  name from the DOM when the engine reads. Whether an owned place is shown, and its name,
  tell the owner's value, so the engine keeps them under the owner's privacy. An owner that is
  hidden, read-denied, or unreadable takes everything under its places with it. An
  owner whose value no output shows, because it is secret, a hidden choice, or
  unreadable, withholds its places' names, and no entry under them
  says whether its place is shown. An entry keeps the places above the owner in `place`
  and says `isPlacePartlyWithheld: true`; with none above it, `place` is left out and it
  says `isPlaceWithheld: true`, as in 2.14.0. **`AgentRowScope`** binds
  entries to a row's key, and names the row with `rowLabel`, author text like a
  `label` prop. With `isLabelChecked`, a `rowLabel` that spells private text a
  control's name left out in the same read is withheld as a place's label is: the
  entry leaves out `row` and says `isRowWithheld: true`. The check does not search the
  rest of the page, so never pass private text. `@charcuterie/ui`'s `DataTable`,
  `GroupedList`, `Board`, and `ReorderList` render one with `isLabelChecked` for each
  row inside a provider. Like `AgentOwnedPlaceScope`, it does no work outside a
  provider, and the provider brings the row's registration code.
  **`AgentCompositeScope`** makes one control one entry, marked by its own anchor
  element (`getElement`, required, such as the trigger's): inner `useAgentEntry` calls
  in its own scope contribute to it instead of registering, in
  the order they first mounted. A part must pass `getElement`: a part under
  `data-agent-hidden`, or with no element, adds nothing, and a part under
  `data-agent-secret` makes the entry secret. An entry inside a place, a row, or a
  region within the composite registers on its own. A part's places belong to the
  composite's entry. A composite nested in another adds no entry, but its places also sit
  under its own anchor, so an inner anchor that is hidden or secret covers them.
- **`AgentRegion`** renders a `div` with `data-agent-hidden` or `data-agent-secret`, and
  passes the marks through context too, so a portal it opens inherits them, even into
  a nested `AgentRegistryProvider` with a registry of its own. Marks follow the
  composed tree, so a mark on a wrapper around a slot covers what the slot renders,
  and an element no slot renders is hidden. A component with a **closed** shadow root
  passes `getShadowRoots`, a stable function, so its slots can be found. Each read
  calls it once, before any other callback, and every mark and name in the read uses
  what it returns. It must return the roots as they are when it is called, and throw
  when it cannot tell: a throw withholds everything in the region, and a stale list
  exposes it. A read cannot see a closed root that one of its own callbacks attaches;
  callbacks must not attach shadow roots.
- **`getIsAgentChange()`** reads `true` while the bridge commits, so an `onChange` can
  tell an agent's change from a person's.
- **`readAgentName(element)`** reads a control's name from the DOM:
  `aria-labelledby`, then `aria-label`, then its `<label>`, then its own text. Hidden
  text gives nothing: text that does not render, or that renders under an element
  with `data-agent-hidden`, `hidden`, `aria-hidden="true"`, `display: none`,
  `visibility: hidden`, or `content-visibility: hidden`, along the **composed tree**.
  The walk goes through the slot a node is assigned to, then the shadow host, and from
  an iframe's document to its `<iframe>`, with the read's closed roots. A panel closed
  with `hidden` or `display: none`, as `Tabs` and `Accordion` close theirs, hides the
  control, not its name. `aria-hidden="true"` closes no panel: it hides content from
  assistive tech while it stays on screen, so it always hides a source, and a control
  under it has a hidden name. A computed `visibility` other than `visible` always hides a
  source, an SVG `visibility` attribute and an `<iframe>`'s own `visibility` included, so **a custom panel that closes with
  `visibility: hidden` has its DOM-derived names withheld until it opens. Close a
  custom panel with `hidden` instead.** Text in a `content-visibility: auto` region shows
  only while the browser lays out the region's content, which an element with a box in
  the region says through `checkVisibility`. **In a `content-visibility: auto` region,
  put the label inside an element, for example
  `<li style="content-visibility:auto"><span>Label</span></li>`. A region that holds
  only text has no element the bridge can ask, so its text is hidden.** A control that is not in the document, sits in
  a removed frame, does not render, or sits under `data-agent-hidden`, has a hidden name, whatever names it
  from outside, and its entry is left out. This is stricter than accessible-name
  rules, which let an `aria-labelledby` target name a control while hidden. It
  returns `{ text, hasHiddenText }`: `hasHiddenText` says hidden text was left out,
  so a choice whose name is all hidden text can be treated as a hidden choice, while
  a choice with no text at all is merely unnamed. The hidden text stays in the read: a
  value, or a choice's value, that spells it is withheld (`isValueWithheld`), and the
  public label stays. Call it only from a descriptor callback, never for display or
  identity: inside a read, every name and every source it used is checked again at
  the end of the read, and a source that left the document, or that reads differently
  now or read differently twice, throws the read away. The computation ships with the
  engine and is installed by `createAgentBridge`, so until a bridge exists the text is
  `""` and counts as hidden, and a page with no bridge does not pay for it.
- **`readAgentNameExcluding(element, excluding)`** is `readAgentName`, with
  `excluding`, an element strictly inside `element` in the composed tree, left out of
  the name whole: none of its text is shown, none counts as hidden, and an
  `aria-labelledby` target or `<label>` that is it or under it is dropped. It is for a
  component's own decoration that Chromium leaves out of the name too, such as a
  selected option's `aria-hidden` check mark. Any other `excluding` excludes nothing.
  Call it only from a descriptor callback, as `readAgentName`.
- **`readAgentMark(element, selectors)`** says whether `element`, or an element it
  renders under in the composed tree, matches `selectors`, as the engine's own mark
  checks read: across shadow roots, through slots, and up through a same-origin frame.
  It is for a composite whose part sits outside its anchor, such as a portaled panel:
  the part's own `data-agent-hidden` or `data-agent-secret` mark is not the anchor's.
  Call it only from a descriptor callback. Until a bridge exists it returns `true`, so
  a check such as `inert` fails closed.

Outside `AgentRegistryProvider`, all of it is a no-op, and a server render registers
nothing. The React kind hooks also return their core's `getState`. `@charcuterie/ui`'s
`Tabs`, `SegmentedControl`, `RadioGroup`, `Accordion`, `Picker`, `CatalogPicker`, and its
DOM-owned controls register through this seam.
Render the provider from the first render: adding or removing it above a component that
is already mounted remounts the content its agent places own, such as a `Tabs` panel, and
every row of `@charcuterie/ui`'s `DataTable`, `GroupedList`, `Board`, and `ReorderList`.

No other entry point imports this one, so an app that never opts in bundles none of it.
