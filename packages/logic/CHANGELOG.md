# @charcuterie/logic

## 2.17.0

### Minor Changes

- 4459d83: The agent bridge reads the DOM-owned controls (phase 5b). Nothing acts yet.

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

## 2.16.0

### Minor Changes

- 6048d8b: The agent bridge's seam costs a page that renders no `AgentRegistryProvider` 1,014 bytes gzip
  instead of 1,724, measured on the agent benchmark's settings screen.

  - `@charcuterie/logic/agent/react`: the provider now brings the live descriptor, the node
    bookkeeping, the owned place scope, and the element maps, so a page without one never loads
    them. New `useBuiltAgentEntry` and `useBuiltAgentEntryNode` take a function that returns
    the descriptor, which only a provider calls. `useAgentEntry` and `useAgentEntryNode` keep
    their signatures and never call their descriptor. New `trackAgentElement` and
    `requireAgentElement` hold an element a component renders by ref, inside a provider. Each
    ref callback releases only its own attachment, on React's call with `null`, and returns no
    cleanup. `AgentOwnedPlaceScope`
    remounts its children when a provider is added or removed above it. A server render inside
    a provider no longer throws in development: an entry's node is no longer kept on its ref,
    which React's development server renderer seals.
  - `@charcuterie/logic/agent`: a control that cannot be named keeps each name source as its own
    hidden piece, so a value that repeats one `aria-labelledby` target, or an overridden
    `aria-label`, is withheld. A secret entry and a masked place keep the hidden text inside
    their elements, so a value elsewhere that spells it is withheld. That covers a masked place
    with no entry under it, and hidden text under a descendant with its own `aria-label`.
  - `@charcuterie/ui`: `Tabs`, `Accordion`, `RadioGroup`, and `SegmentedControl` build their agent
    descriptors only inside a provider, and use the seam's element tracking. `src/agentNames.ts`
    still exports `trackAgentElement` and `requireAgentElement`, with their 4.32.0 signatures,
    working with no provider, and sharing one element store with the stock controls through
    the new `attachAgentElement` and `findAgentElement`.

## 2.15.0

### Minor Changes

- 00cf383: `Tabs`, `SegmentedControl`, `RadioGroup`, and `Accordion` register with the agent bridge, under `AgentRegistryProvider`. This is phase 4 of the agent bridge design.

  - **Each choice is named by the text its element shows.** A choice whose text is all hidden is a hidden choice: it is left out, and when it is the value, the value is withheld, because its key often repeats the hidden text. A choice with no text at all stays, unnamed, and `expectAgentNamesUnique` reports it.
  - **`Tabs`**, the panel bar, is a `singlePicker` whose value is the shown tab's `key`. Each tab is a choice. Each panel is a place named by its tab, so a field inside says where it sits and whether its panel is shown. A routed `Tabs` registers nothing yet: its tabs are links, which come in phase 5.
  - **`SegmentedControl`** and **`RadioGroup`** are `singlePicker` entries. A read-only `RadioGroup` offers no verbs.
  - **`Accordion`** is a `visibilityGroup`, or a `multiplePicker` with `isMultiple`. Its value is the open sections' names, in mount order. Each section is a place named by its header. `Accordion` gains an optional `label`. Given one, the sections sit in a named `role="group"`, and an agent finds the accordion by that name.
  - **`@charcuterie/ui/testing/agent`**, a new entry point, has `expectAgentReadable(bridge, { label, kind, actions })` and `expectAgentNamesUnique(bridge)`. The second checks that every entry's name reaches only that entry, through the bridge's own matching and within the entry's row, and that every choice has a name of its own. It asks the bridge whether two names are the same, and reads every entry and every choice, or fails. It reaches `@charcuterie/logic/agent`, so it is apart from `@charcuterie/ui/testing`, which still reaches nothing.
  - **An ambiguous `query` lists its matches.** When `within` fits more than one entry, the error carries `refs`, the ref of every entry it fits, in mount order, so a caller can read each one by its ref.
  - **`@charcuterie/logic/agent/react`** gains `readAgentName(element)`, which reads a control's name from the DOM with hidden text removed. It returns `{ text, hasHiddenText }`. Call it only from a descriptor callback. Hidden text, including text hidden by `display: none`, `visibility: hidden`, or `content-visibility: hidden`, is checked along the composed tree, through slots, shadow hosts, and iframes. A closed panel keeps its names: `hidden` or `display: none` on an element the control renders under hides the control, not its name. `aria-hidden="true"` closes no panel, so it always hides a source. An `<iframe>`'s own `visibility`, `display`, and `hidden` hide the names inside it, and a control in a removed frame leaves the projection. A computed `visibility` other than `visible` always hides a source, so a custom panel should close with `hidden`, not `visibility: hidden`. A control that does not render, or sits under `data-agent-hidden`, has a hidden name. Inside a read, every source of a name is checked again at the end of the read. The computation ships with the engine, `@charcuterie/logic/agent`, so a page without a bridge does not pay for it.
  - **A value that spells hidden text is withheld.** When a value, or a choice's value, holds text a name left out as hidden, the output withholds the value and says `isValueWithheld`, and the choice keeps its public label. An entry's withheld value is left out, as before. A choice's withheld value reads `"[redacted]"` (`REDACTED`), so `AgentOutputChoice.value` stays a required `string`, as in 2.14.0.
  - **Marks follow the composed tree.** A `data-agent-hidden` or `data-agent-secret` on a wrapper around a slot covers what the slot renders, and an element no slot renders is hidden. **`AgentRegion`** takes `getShadowRoots`, for a component with a closed shadow root. Each read calls it once, and every mark and name in the read uses its roots. It must return the current roots, and throw when it cannot tell: a throw withholds the region.
  - A new **`useAgentEntryNode`** registers as `useAgentEntry` does and returns the entry's node. `useAgentEntry` still returns `void`. A new **`AgentOwnedPlaceScope`** takes the node as `owner`, with `getLabel` for a place named from the DOM. `AgentPlaceScope` and `AgentPlaceScopeProps` are unchanged: `label` is still a required `string`.
  - **Ownership carries through a composite.** Inside an `AgentCompositeScope`, `useAgentEntryNode` returns the composite's node, so a part's places belong to the composite's entry, and a read-denied or hidden composite withholds them. A composite nested in another still adds no entry, but its places sit under its own anchor too, so an inner anchor that is hidden or secret covers them, and an inner composite with no anchor withholds them. `AgentOwnedPlaceScope` with `owner={null}` inside a provider is hidden, failing closed.
  - **The engine keeps an owned place under its owner's privacy.** An owner that is hidden, read-denied, or unreadable takes everything under its places with it. An owner whose value no output shows withholds its places' names, and no entry under them says whether its place is shown. This covers an owner that is secret, whose value is a hidden choice, or whose value could not be read. The places above such an owner stay in the path, and under the default policy a withheld place's label is never read.
  - **`AccordionSection`**, on the `./src/*` subpath, takes one optional prop for the bridge, `agent`. Left out, the section renders as it did in 4.31.1.
  - **A new `isPlacePartlyWithheld` flag.** Places below an owner whose value no output shows are left out, and `place` keeps the ones above. `isPlaceWithheld` keeps its 2.14.0 meaning: `place` is left out. It is also set when every place in the path sits below such an owner, since then no `place` is left. The two flags are never set together, and `isPlaceWithheld` never appears beside `place`.

  Render `AgentRegistryProvider` from the first render: adding or removing it above a `Tabs` or `Accordion` that is already mounted remounts its panels' or sections' content.

  Outside a provider, none of this runs. Measured on the agent benchmark's settings screen, which uses `Tabs` and `Accordion`, the seam adds 1,724 bytes gzip to an app that never opts in.

## 2.14.0

### Minor Changes

- be821aa: Adds `@charcuterie/logic/agent`, the read half of the agent bridge's engine. `createAgentRegistry` holds what a page offers an agent, and `createAgentBridge` reads it through `snapshot` and `query`. Neither can change a page.

  - Every output goes through one projection. An entry in a `data-agent-hidden` region, or one that `canRead` refuses, never appears, not even in a diagnostic. A filled secret's value reads `"[redacted]"`, a secret's error and description text never leave the page, and a value that is a hidden choice is withheld. `canRead` decides from the page's own names, and the engine never rewrites its own strings. A `read` must return its kind's wire shape, and a place path or an ambiguity message that joins safe names into a secret is withheld (`isPlaceWithheld: true`).
  - A field is secret when it is marked `data-agent-secret`, when it is a password field, or when any `autocomplete` token is a password, a one-time code, or a `cc-` value.
  - `query` matches only what `snapshot` would show, and no diagnostic quotes the agent's own text. A name that holds a secret or hidden text is withheld (`isNameWithheld: true`), a secret's error is read through `getHasError`, and a callback that throws never puts its message in an output (`hasReadFailure: true`).
  - The entry reaches no package, and no other entry imports it, so today's bundles are unchanged.

  No component registers yet. The React seam and the components' registrations arrive in a later release.

- 4f5658d: Adds `@charcuterie/logic/agent/react`, the agent bridge's React seam. `AgentRegistryProvider` is the opt-in: below it, `useAgentEntry` registers what a component offers an agent, and `AgentPlaceScope`, `AgentRowScope`, `AgentCompositeScope`, and `AgentRegion` give each entry its place, its row, its one identity, and its marks. `getIsAgentChange()` lets an app's `onChange` tell an agent's change from a person's.

  - Outside the provider, every piece is a no-op, and a server render registers nothing.
  - The seam reaches `react` alone, and not the engine: an app can render the provider from the first paint and load `@charcuterie/logic/agent` only when an agent connects.
  - The React kind hooks (`useVisibility`, `useVisibilityGroup`, `useSinglePicker`, `useMultiplePicker`, `useRovingFocus`, and `useStatus`) also return their core's `getState`, which reads a command's result before React re-renders. The Preact hooks are unchanged.
  - The registry gains `createNode` and `registerRegion`, so a child can name its parent before the parent registers.

  No `@charcuterie/ui` component registers yet.

## 2.13.0

### Minor Changes

- 93f636d: Ship version-matched Markdown docs for the React and Preact hooks, with an index for the core and optional entry points.

## 2.12.0

### Minor Changes

- f77293a: Add an optional compact sparkline presentation to the portable SVG chart renderer. It retains missing-data gaps, isolated observations, negative values, and accessible labels while removing axes and dense point markers from small previews.

## 2.11.0

### Minor Changes

- 365b99d: Add `CommandPalette`, the launcher: a search field over a grouped list in a `Modal`. It lists the caller's `suggestions` before anything is typed, filters `items` by word prefix (initials and camel-case steps count; case and accents fold), routes a prefix command such as `au lego` to one of the caller's `prefixes`, and ends with the caller's `getFallbackItem` row. Arrow keys, Home, End, Enter, Ctrl or Meta Enter (a link row in a new tab), and Escape; focus stays in the field with `aria-activedescendant`. `useCommandPalette()` holds the open state and registers the global keys; `useCommandPaletteHotkeys()` is the keys alone (`Ctrl K`, `Ctrl Space`, `/`, and type-to-open). `@charcuterie/logic` gains the pure matcher: `matchWordPrefixes`, `rankWordPrefixMatches`, `parsePrefixCommand`, `toQueryWords`, and `WORD_PREFIX_TIERS`.

## 2.10.0

### Minor Changes

- 751e20c: Add horizontal nested comparisons with separate lanes for equal values and reusable table column visibility and ordering controls.

## 2.9.0

### Minor Changes

- 5f0be1c: Use pinned TanStack Charts for interactive React charts, with shared day tooltips,
  keyboard and touch navigation, transitions, reduced-motion support, grouped and
  signed stacked bars. Add native Preact and standalone SVG subpaths. Preserve the
  portable renderer as an explicit fallback without adding runtime imports to core.

## 2.8.0

### Minor Changes

- 2f5dfae: Add framework-independent wizard stage descriptors and accessible navigation to completed Stepper stages.

## 2.7.0

### Minor Changes

- 965f512: Separate optional-content visibility from focus priority in measured layouts.

## 2.6.1

### Patch Changes

- 2b366a1: Preserve configured chart series colors while rejecting external references and unsafe SVG attributes.

## 2.6.0

### Minor Changes

- 3174d58: Add accessible bar and line charts with a shared framework-free SVG renderer, missing-data gaps, negative values, and an optional values table.

## 2.5.0

### Minor Changes

- 395e35e: Choose measured layouts by section priority, contained media area, and required content fit.

## 2.4.0

### Minor Changes

- 99058d6: Add `useLongPress`, and give `Menu` an **anchor mode**, so a press-and-hold opens a context menu at the finger. The hook returns the handlers a pressable element spreads, fires once per press with the point in viewport coordinates, and cancels on a 10px drift so a scroll that starts on a card is a scroll. It arms for **touch and pen only** by default: a mouse already has a context menu, and the browser's own carries "Open link in new tab" and "Copy link address", which an app cannot reproduce. Two details in it are not obvious and both are measured in chromium — the native `contextmenu` is a **second trigger** rather than only something to suppress, because Chrome on Android recognises its own long press at about the same 500ms and fires `pointercancel` at the sequence, which would clear the timer a beat before it ran; and the click that ends a fired press is swallowed in the **capture** phase, because the handler that must not run is usually on a child, such as the anchor that fills a card. `Menu` takes `anchorRef` in place of `trigger`, and the two are mutually exclusive in the type. The anchor may be a real element or a **virtual** one — an object that knows only its own rectangle — so `flip` and `shift` work exactly as they do against a button and a press near the bottom of the window still gets a menu that fits. **`label` becomes required in anchor mode**, because with no trigger there is no `aria-labelledby` and the panel has no other name. The CSS half stays with the consumer: `-webkit-touch-callout: none` on the pressed element, or iOS draws its link preview over the menu.

  `useAnchoredOverlay` re-reads `anchorRef` when the panel becomes visible, in a **layout** effect. Its comment already claimed the first half and the dependency array did not list `isVisible`, so the reference was read once on mount — invisible for a `Combobox`, whose input is mounted long before its panel opens, and fatal for a context menu, which aims its anchor milliseconds before showing. floating-ui with no reference positions at the viewport's top-left corner, which reads as a CSS bug rather than as a missing anchor.

## 2.3.0

### Minor Changes

- f945328: `useFlipList` can key off an attribute the markup already carries

  New `keyAttribute` option, defaulting to `data-flip-key` as before. Point it at an
  existing attribute when the list is already keyed — queuepilot's poster tiles have
  carried `data-key` since before this hook existed, and duplicating that value into a
  second attribute would be two places for one fact to drift.

  Set `itemSelector` to match when you change it: the default selector looks for
  `data-flip-key` and would find nothing.

## 2.2.0

### Minor Changes

- 966d328: `useFlipList` — a re-ordered list animates from where it was, instead of cutting

  FLIP for a list React itself renders: measure each keyed child before the commit,
  measure again after, and play the difference back as a transform that decays to
  nothing. The element never travels — it is already where it belongs.

  Two apps had grown this shape independently (queuepilot's poster grid, Docket's phase
  list), which is the threshold for it moving here.

  ```tsx
  const listRef = useFlipList({ signature: ids.join(",") })

  <ul ref={listRef}>
    {ids.map((id) => <li data-flip-key={id} key={id}>…</li>)}
  </ul>
  ```

  Duration and easing are read from `--duration-normal` and `--easing-standard` rather
  than hard-coded, so a re-order moves at the same speed as every transition around it.
  That also means `prefers-reduced-motion` needs no separate test in the hook: the tokens
  collapse every duration to `0ms` inside that media query, and a zero returns early.

  `isAnimating: false` suppresses the motion for a paint that is not a re-order — opening
  a different list entirely, or the first paint of one.

## 2.1.0

### Minor Changes

- 79f0124: `applySelectionClick` — shift-click range selection, as a pure reducer over a selection
  the caller holds. Gmail's rules: a plain pick anchors and remembers whether it ticked or
  un-ticked, a shift pick repeats that verdict across the whole span as drawn, and the
  anchor then walks to the item just picked. No anchor, or an anchor that has left the list,
  degrades to a plain toggle.

  Rendered order is an argument rather than something the reducer derives, because a list is
  filtered, grouped and re-sorted without remounting — which is also why this is not a
  command on `createMultiplePicker`, whose order is mount order.

  `@charcuterie/logic/browser` gains `clearTextSelection`, which drops the native text
  selection a shift-click drags along behind it.

## 2.0.0

### Major Changes

- 3ac1684: **Breaking:** the OpenAPI seam moves out of `./query` and onto its own
  `./openapi` subpath.

  `createApiClient`, `createApiHooks`, and the `ApiClient` / `ApiClientOptions` /
  `ApiHooks` / `ApiMiddleware` / `FetchResponse` types are no longer exported from
  `@charcuterie/logic/query`. Import them from `@charcuterie/logic/openapi`:

  ```diff
  -import {
  -  createApiClient,
  -  createApiHooks,
  -  QueryProvider,
  -} from "@charcuterie/logic/query"
  +import { QueryProvider } from "@charcuterie/logic/query"
  +import {
  +  createApiClient,
  +  createApiHooks,
  +} from "@charcuterie/logic/openapi"
  ```

  `createQueryClient`, `DEFAULT_QUERY_OPTIONS` and `QueryProvider` stay on
  `./query`, unchanged.

  Why: `./query`'s barrel re-exported the OpenAPI primitives, whose types
  reference `openapi-fetch` and `openapi-react-query`. TypeScript resolves the
  whole barrel to typecheck any import from it, so an app with no OpenAPI document
  had to install both libraries to typecheck a bare `QueryProvider` — which made
  those "optional" peers effectively mandatory. Now `./query` opts into
  `@tanstack/react-query` alone and `./openapi` adds the other two. See
  [the decision](../docs/decisions/2026-08-13-the-openapi-seam-is-its-own-subpath-not-part-of-query.md).

## 1.5.0

### Minor Changes

- e248b99: Add `QueryBuilder` (`@charcuterie/ui`) and `createTree` (`@charcuterie/logic`): a generic, arbitrarily-nestable group editor with an opaque leaf value **and** an opaque group combinator. `createTree` is a headless normalized-tree state core (add/remove/move/patch, stable ids, `serialize`) with React and Preact bindings; `QueryBuilder` renders nestable combinator groups with a `renderLeaf` render-prop. Built to be shared by Mail Sifter's nested mail rules (AND/OR) and mux-magic's job DSL (any/all/none).

## 1.4.0

### Minor Changes

- d32f5d3: Add `@charcuterie/logic/query` — the fleet's request/response data layer, so
  data-fetching is edited in one place like tokens and state already are.

  - `createQueryClient(config?)` — the one blessed `QueryClient` constructor. It
    keeps react-query's own defaults (**retries stay on** — a shared data layer
    should recover from a transient blip) and deep-merges any override, so a
    polling app opts out with `{ defaultOptions: { queries: { retry: false } } }`.
  - `QueryProvider` — `QueryClientProvider` pre-wired to that client.
  - `createApiClient` / `createApiHooks` — the `openapi-fetch` and
    `openapi-react-query` primitives re-exported at full type fidelity, so a
    `paths` type generated from the backend's OpenAPI spec makes every call
    path/params/body type-safe.

  `@tanstack/react-query`, `openapi-fetch`, and `openapi-react-query` are optional
  peer dependencies — a consumer that doesn't import `./query` pulls none of them.
  This is the request/response counterpart to the future RxJS-based
  `@charcuterie/streams` (push-only); the two are deliberately separate packages.

## 1.3.0

### Minor Changes

- 94f97dd: **`Toolbar`, and the `useMediaQuery` it is built beside** — the fleet's
  toolbar-with-overflow, unified.

  `@charcuterie/ui` gains `Toolbar`: real APG toolbar semantics (one tab stop, arrow-key
  roving focus through `RovingFocus`), priority-ordered actions, and progressive overflow
  that is **measured** rather than breakpointed. Exactly one instance of every control is
  mounted at any width — it moves between the bar and the overflow rather than being
  rendered twice and hidden by a media query. The overflow trigger exists only when
  something actually overflowed.

  The overflow's role is a **type, not a flag**: `overflow="menu"` narrows `items` to
  actions and opens a real `role="menu"`; `overflow="panel"` accepts `control` items too and
  opens a `Popover` (`role="dialog"`, `aria-haspopup="dialog"`), because `role="menu"`
  permits only the `menuitem` family and a toggle inside one is invalid ARIA.

  `@charcuterie/logic` gains `useMediaQuery` (React and Preact) over a new
  `createMediaQuery` core and an injected `MediaQueryMatcher` seam, with
  `matchMediaMatcher(query)` in `@charcuterie/logic/browser`. Read-only by design: the
  environment owns the value.

  Also: `expectAgentDrivable` can now see a roving `role="toolbar"`. `toolbar` had been in
  its composite-role set since M4 and was unreachable, because a toolbar's members are
  ordinary buttons rather than a `menuitem`-style role — so a correct roving toolbar was
  rejected outright with "has a negative tabindex". floating-ui's `aria-hidden` focus guards
  are excluded from the tab-stop count for the same assertion.

## 1.2.0

### Minor Changes

- 5a4433d: Share the slot/clone `ref` + `on*` merge primitives. `mergeRefs`, `chainHandlers`,
  `isMergeableRef`, `isEventHandlerName` and the `MergeableRef` type move into
  `@charcuterie/logic/react` (`mergeRefsAndHandlers.ts`) and become public exports of
  `@charcuterie/logic`; `@charcuterie/ui`'s `slotWiring.ts` imports them instead of
  carrying a byte-identical copy, keeping only its own `mergeSlotWiring`. No behaviour
  change — the React implementation (with its React 19 callback-ref cleanup) is the one
  kept. The Preact mirror is intentionally _not_ shared: its `mergeRefs` is genuinely
  different (Preact has no ref-cleanup return), so this is a react↔ui dedup only.

## 1.1.0

### Minor Changes

- cab09e5: Add the three-mode (light / dark / system) colour-scheme switcher.

  - `@charcuterie/logic`: `createColorScheme` core + `useColorScheme` hook with an
    injectable resolver (`{ get, subscribe }`) and injectable persistence; a new
    `@charcuterie/logic/browser` subpath ships the `matchMedia` / `localStorage` /
    `data-scheme` defaults so non-browser consumers (Electron `nativeTheme`,
    React-Native `Appearance`) never import the DOM.
  - `@charcuterie/ui`: `ColorSchemeToggle` (Layer 2, presentational, controlled) and
    `ColorSchemeSwitcher` (Layer 3, connected — the only layer that touches the browser).
  - `@charcuterie/tokens`: `buildFirstPaintScript(variant, { storageKey })` — the inline
    `<head>` script that sets `data-scheme` before first paint from the persisted/OS choice
    and branches the fallback hex on the resolved scheme, sharing a storage key
    (`DEFAULT_COLOR_SCHEME_STORAGE_KEY`) with the runtime hook.

## 1.0.1

### Patch Changes

- 8f78d5b: A slot's `ref` composes with the one already there, instead of replacing it.

  `Menu` and `Tooltip` could not share a trigger. Both clone onto it and both hand it a
  floating-ui `refs.setReference` — an anchor, not an attribute — and every merge in the
  library was last-write-wins, so the inner clone's ref replaced the outer one's. The menu was
  left with no reference element and floating-ui parked its panel at `left: 0; top: 0`, in the
  corner of the viewport. Nothing threw, the ARIA was intact and axe was clean; it read as a
  CSS bug.

  A `ref` is a subscription and an `on*` is a listener, and neither survives being replaced. So
  both are merged now, at both levels where a slot writes them:

  - **`useClonedChild`** merges with the element **you** wrote, so
    `<Menu trigger={<Button ref={buttonRef} onClick={toggle} />} />` keeps your ref _and_ your
    handler — previously it silently discarded both. React and Preact bindings alike.
  - **`mergeSlotProps`** merges the `ref` and chains the handlers between two nested slots,
    alongside the five attributes it already settled.

  Values are unaffected: a slot is still the later writer and still wins, which is what makes
  `Field`'s `id` work.

## 1.0.0

### Major Changes

- a01d7a6: 1.0.0 — the API has survived contact with the fleet

  All five packages go to `1.0.0` together, as their own changeset rather than folded into a
  consumer's, so the release that stabilises the API is legible on its own in the changelog.
  [Decision](../docs/decisions/2026-07-31-one-point-oh-cuts-at-the-end-of-m6.md).

  **Nothing in this bump changes an API.** It is a promise about the ones already here: from
  now on `^1.0.0` takes every minor, and a breaking change goes to `2.0.0`, where an install
  stops and someone reads this file.

  That is not ceremony. Pre-1.0, **the minor is the breaking channel** — `^0.1.0` means
  `>=0.1.0 <0.2.0` — and it had already bitten on this very library. `tokens@0.2.0` replaced
  five of the six ePaper Spectra 6 values and its own changeset said _"breaking for anyone
  reading these literals"_, yet every consumer pinned `^0.1.0`. So the corrected palette, the
  entire point of M5b's finding, reached **none** of them, and did so **silently**: the range
  resolves happily to the old version instead of failing.

  The cut waited for the consumers rather than for a date. `@charcuterie/ui` reached exactly
  one app when M6 opened; it is now imported by **five** — mux-magic (28 files), rip-deck
  (11), gallery-downloader (19), image-viewer (14) and plex-channels (10) — and the three
  modernizations M6 had to do before any of that could happen (image-viewer off `.jsx` +
  Emotion; plex-channels and gallery-downloader onto React + Tailwind from no build system at
  all) are what it cost. castkit consumes `tokens` and `logic` only, which is M5b's finding
  standing rather than a gap: the component layer does not reach a Preact consumer. `lounge-tv`
  is deliberately not among them either — Kevin's call was to leave it alone
  (_"he's doing his own thing. I can have him use Charcuterie once we get this settled"_),
  which is why the last-consumer condition resolves here rather than at a fourth migration.

  Waiting was the point, and M6 kept proving it. M5b's _"the component layer does not reach a
  Preact consumer"_ is exactly the kind of finding that must not arrive **after** a stability
  promise — and M6f found two more of them, in `Field`/`Tooltip` nesting and in `LogViewer`
  inside a collapsed `Accordion`, both invisible to this repo's own suite and both surfaced by
  an app actually using the thing. Those are fixed in this release. A 1.0.0 cut a milestone
  earlier would have shipped both.

  Also folded in, rather than shipped as an intermediate `tokens@0.3.0` no consumer could
  have installed: the first-paint (`var()` fallback) snippet and the widened 19-colour ePaper
  flat-fill palette. Both are `minor` on a `0.x` line, which is to say both were unreachable
  behind every consumer's caret — publishing them as `0.3.0` on the way past would have been
  a release with no possible audience.

## 0.1.0

### Minor Changes

- Initial public release of the Charcuterie fleet library: the design tokens, the five state kinds (Visibility, VisibilityGroup, SinglePicker, MultiplePicker, RovingFocus, Status), the component set, and the shared ESLint + Biome configs.
