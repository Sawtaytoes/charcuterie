---
"@charcuterie/logic": major
"@charcuterie/ui": major
---

The agent bridge reads `Picker` and `CatalogPicker` (phase 5c). Nothing acts yet.

**Breaking changes**, for an app upgrading from `@charcuterie/logic` 2.17 and
`@charcuterie/ui` 4.33. Most make the agent bridge hide more text, to keep private text out
of what an agent reads. `@charcuterie/ui` takes the naming changes through
`@charcuterie/logic`.

- **Text alone in a `content-visibility: auto` region is hidden, onscreen too.** In 2.17,
  `<div role="button" style="content-visibility:auto">Alpha</div>` is named `Alpha`; now
  its name is `""`, with `hasHiddenText: true`. The bridge asks an element with a box in
  the region whether the browser draws it, and text alone has none. To migrate, **put the
  label inside an element, for example
  `<li style="content-visibility:auto"><span>Label</span></li>`.**
- **A label in a skipped `content-visibility: auto` region disappears, wrapped or not.**
  While the browser skips a region offscreen, every name read from the DOM in it is `""`
  until the browser draws the region again. A control whose label was there, wrapped or
  not, gives `hasHiddenText: true`; an empty `<button>` there gives `hasHiddenText: false`.
  A wrapping `<label>`, and a `<label for>` inside the region, give `""` too. To migrate,
  name the control with a `<label for>` outside the region, which the browser draws, or
  pass an explicit descriptor label. A `<label for>` names
  only a labelable HTML element, such as an `input`, a `button`, a `select`, or a
  `textarea`; a custom control, such as a `<div role="button">`, needs an explicit
  descriptor label.
- **Under a closed panel, some labels are hidden that 2.17 kept.** A panel closed with
  `hidden`, `display: none`, or `content-visibility: hidden` still hides the control, not
  its name. But nothing in it is laid out, so the bridge decides from the DOM, and hides
  what it cannot be sure the browser would draw: SVG content, such as an SVG `<text>`
  label, and an SVG control's own `aria-label`; and text in a custom element, such as
  `<x-label>`, or in an element with a child named for a slot, which may render in no
  slot. To migrate, use an HTML control, such as a `<button>` with an `aria-label`, or an
  HTML label.
- **Below a closed `<details>` summary, labels disappear.** In a closed `<details>`, only
  the `<summary>` is drawn, so every name read from the DOM below it is `""`, an HTML
  `<button>`'s own `aria-label` and a wrapping `<label>` included. To migrate, name the
  control with a `<label for>` the browser draws, in the `<summary>` or outside the
  `<details>`, or pass an explicit descriptor label. An `aria-labelledby` that points at a
  `<span>` in the summary still gives `""`. A `<label for>` names
  only a labelable HTML element, such as an `input`, a `button`, a `select`, or a
  `textarea`; a custom control, such as a `<div role="button">`, needs an explicit
  descriptor label.
- **A `<slot>`'s own `aria-label` and `title` no longer name anything.** An
  `aria-labelledby` that points at `<slot aria-label="Slot label">Draft</slot>` now reads
  `Draft`, the text the slot renders, as Chromium does. A slot that is itself the named
  element, such as `<slot role="button" title="Title-only slot"></slot>`, or a slot a
  descriptor's `getElement` returns, read `Title-only slot` from its `title` in 2.17 and
  reads `""` now. A `title`-only slot reached through `aria-labelledby`, or nested in a
  button, gave `""` in 2.17 too. To migrate, point `aria-labelledby` at a rendered HTML
  label that belongs to the control: a visible `<span>` beside a button, outside it, gives
  the button an empty name, and the same `<span>` inside the button names it.
- **In a DOM with no layout engine, such as jsdom, names read from the DOM are empty.**
  The bridge cannot tell what is drawn there, so every name it reads from the DOM is `""`,
  in a closed panel or an open one. `hasHiddenText` is `true` wherever the element has
  text; an element with no text, such as an empty `<button>`, gives `false`. An explicit
  descriptor label, such as `label: "Alpha"`, is still published. To migrate, test agent
  names in a real browser, as with Vitest's browser mode.
- **`useNativeAgentControl` has an optional fifth parameter, `hasParts?: boolean`.** A call
  with four arguments behaves as before. Two TypeScript patterns break. Spreading
  `Parameters<typeof useNativeAgentControl>` into a four-argument adapter fails with
  TS2554. Assigning the hook to a callback type fails with TS2322 unless every type the
  callback's fifth parameter accepts fits `boolean | undefined`: a fifth parameter typed
  `string`, or `string | boolean | undefined`, fails, and one typed `boolean` or
  `undefined` compiles. To migrate, forward the fifth
  argument, or type the adapter with five parameters, the fifth a `boolean`.
- **A `Field` with a `description` or an `error` gives a custom child a callback ref.**
  Inside an `AgentRegistryProvider`, around a child that is not a native control, such as
  a `Picker` or your own component, the child gets a ref callback in place of the object
  ref its caller gave it, so the child's entry can read the field's description and error.
  The callback passes the element on to the caller's ref. To migrate, the custom child must accept callback refs, for example through
  `forwardRef`, or by passing the `ref` it receives on to its element, never reading
  `.current` from it.
- **A `CatalogPicker` on its own: its "Clear search" entry follows the picker's trigger.**
  While the panel searches, the button is a `button` entry, as in 4.33. Its portaled panel
  is not under the trigger in the DOM, so 4.33 ignored a plain mark around the trigger.
  What is new:
  - Under a plain `data-agent-secret` around the trigger, the entry carries `isSecret`.
  - Under a plain `data-agent-secret` around the trigger, or a secret `AgentRegion` around
    the picker, the "Clear search" entry's place is now withheld. With no named place
    around the picker, the entry carries `isPlaceWithheld: true` in
    `query({ within: "Clear search" })`, and under an agent place that is closed and has no
    name, a snapshot shows it too, even where the label is unique. Inside a named place,
    the entry keeps `place` and carries `isPlacePartlyWithheld: true` instead.
  - Under a plain `data-agent-hidden` around the trigger, or when a `canRead` policy
    denies the picker, the entry is left out.
- **"Clear search" can blank another control's name under a plain hidden mark.** While a
  picker is hidden, its "Clear search" label joins the hidden phrases. A visible control
  whose name contains those words, such as "Clear search" or "Clear search filters", is
  then named `""`. 4.33 did this too when the panel was hidden, or when an
  `<AgentRegion isHidden>` wrapped the whole picker. What is new: a plain
  `data-agent-hidden` around the trigger does it too. To migrate, give that other control a
  distinct `aria-label`.
- **A composite that holds a private picker is now secret.** A picker's marks now reach
  the composite it is part of, as every part's do, so a picker under `data-agent-secret`
  makes the composite secret, whatever its kind. For example, a `link` composite that holds
  `<div data-agent-secret><Picker value="amber" … /></div>` and then
  `<TextLink href="#details">` published `value: "#details"` in 4.33; it now publishes
  `value: "[redacted]"` and `isSecret: true`. The same is true of a composite with no kind
  of its own, and of a composite nested in another. A `button` composite, which has no
  value, gains `isSecret: true`. This is intended:
  a part's private mark keeps its text out of the composite. To migrate, keep a picker
  whose value is not private outside the secret mark, or outside the composite.

- `@charcuterie/ui`: under an `AgentRegistryProvider`, each picker is one `singlePicker`
  entry, owned by its caller, with component `Picker` or `CatalogPicker`. It is anchored on
  the trigger and named by its `label` prop. The trigger's own name, `"<label>: <chosen>"`,
  says the chosen value, so it never names the entry. The value is the caller's `value` prop,
  or `null` when no member matches it. While the panel is open, each member it renders is a
  choice, in the order it renders them, named by its own element: an option's name in `Picker`, and a row's label,
  description, and group in `CatalogPicker`. While the panel is closed, or when it does not
  render the chosen member, the chosen choice is named by the text the trigger shows, read as
  a choice, never as a name. A chosen member whose text is all hidden is a hidden choice, and
  the value is withheld. The portaled panel anchors its own part: under `data-agent-hidden` it
  gives no choices, and its secret mark is ignored; under `data-agent-secret` alone it makes
  the whole entry secret. Inside a `Field`, the entry has the field's description and error.
  While `CatalogPicker`'s panel searches, its "Clear search" button registers as a `button`
  entry, as in 4.33.0, filed under the picker's entry and under the marks on the picker's
  trigger (see **Breaking changes**); inside a composite, it is one more of the
  composite's parts, as in 4.33.0. Under a secret `AgentRegion`, the entry carries
  `isSecret`, as in 4.33.0, and now `isPlaceWithheld`, or `isPlacePartlyWithheld` inside
  a named place, too (see **Breaking changes**).
  Under an agent place that closes while the panel stays open, it carries
  `isShown: false`, as in 4.33.0. Inside an `AgentCompositeScope`, a picker gives its value, choices, label,
  and other fields only where they reach a `singlePicker` entry: when its composite, and
  every composite that one is nested in, has its own kind `singlePicker`. Any other
  composite, such as a `button`, `link`, or `text` one, takes only its marks: a hidden or
  unreadable trigger drops it, and a private trigger or open panel makes the composite
  private. A `canRead` policy is asked about the entry the bridge publishes, and inside a
  composite that is the composite, not the picker: a policy that denies
  `component === "Picker"` does not reach a picker inside one. To deny it there, match the
  composite's `component` or `label`. Outside a provider, a picker calls one seam hook and builds nothing; its
  trigger keeps the ref it had before, and a standalone `Listbox` does exactly what it did.
  `CatalogPickerOption` takes an optional `ref`. Internal to the pickers, and not public API:
  `Button.tsx`'s `renderButtonElement`, the same `<button>` with no hook; `Listbox.tsx`'s
  `PickerListbox`; `CatalogPickerPanel`'s `agentLink` and `agentOwner`; and
  `ListboxOptionProps`' `checkRef`, which holds an option's check mark. The package's `exports` refuses
  `./src/pickerAgent.ts`, the pickers' internal link. A `Picker` option whose label is
  truly empty, such as `""`, whitespace, an empty fragment, or an `aria-hidden` icon alone,
  is a choice named with no text, as Chromium names it, open or closed, and its value is
  read. A chosen option whose label has text that is all hidden, such as
  `<span hidden>Alpha</span>`, sets `isValueWithheld: true` and leaves out the value. The selected option's check mark is left out of its name, as Chromium leaves it
  out.
- `@charcuterie/ui`, a fix for people: inside `Picker`, the list shows the accepted value.
  The selected option, and the option the list opens on, come from the picker's `value`
  prop. So when a parent ignores a choice, the reopened list no longer shows that choice as
  selected. A `value` that matches no option selects none, and the list opens on its first
  option, as before. A standalone `Listbox` keeps its behavior.
- `@charcuterie/logic/agent/react`: new `useBuiltAgentEntryInComposite(build)` and
  `useBuiltAgentEntryNodeInComposite(build)` are `useBuiltAgentEntry` and
  `useBuiltAgentEntryNode` whose builder is given the `AgentCompositeScope` the entry is
  part of, or `null`, so a part can choose what it gives. `useBuiltAgentEntry` and
  `useBuiltAgentEntryNode` still call their builder with no argument. New type
  `AgentComposite`: `getKind()` reads the composite's own `kind`, once a read pass, or
  `undefined`, and `outer` is the composite it is nested in, or `null`. New type
  `AgentEntryBuilder`. A composite's own `kind` is read once in each read, however many
  parts ask for it.
- `@charcuterie/logic/agent/react`: new `readAgentMark(element, selectors)` says whether an
  element renders under a selector in the composed tree, as the engine's own mark checks read.
  It is for a composite whose part sits outside its anchor, such as a portaled panel. Call it
  only from a descriptor callback. Until a bridge exists it returns `true`.
  `readAgentName(element)` keeps its 2.17 signature. New
  `readAgentNameExcluding(element, excluding)` is `readAgentName` with `excluding`, an
  element strictly inside `element`, in the composed tree, that the name never reads, nor anything under it, by any
  route: `element`'s content, including through a slot forwarded into another slot, an
  `aria-labelledby` target, or a `<label>`. None of its text is
  shown, counts as hidden, withholds a value that spells it, or is checked again at the end
  of the read. A target or label in it is dropped, and when every `aria-labelledby` target is
  dropped, the name comes from the next source. Any other `excluding`, such as `element`
  itself or an element outside it, excludes nothing. It is for a component's own decoration,
  such as a selected option's `aria-hidden` check mark. Every name read now knows each shadow
  root above the element, closed ones included, so a slot's `aria-hidden`,
  `data-agent-hidden`, or `data-agent-secret` hides what it forwards into the element, and a
  slot's display sets words apart, as Chromium's name does; a slot's own `aria-label` or
  `title` never stands for what it renders, by any route. The end of a read checks that each
  element it named still sits in the same shadow roots, so an element moved into another
  closed root during the read is read again. A region's `getShadowRoots` is still called
  once in each read, before any other callback. A read cannot see a closed root that one of
  its own callbacks attaches; callbacks must not attach shadow roots. Only an HTML `<slot>`
  forwards. A
  source is shown only when the browser laid it out, as layout says: an element must pass
  `checkVisibility`, with offscreen `content-visibility: auto` content skipped; under SVG,
  and where `checkVisibility` is missing, it needs a client rect, of any size. A `<title>`, a `<desc>`, and a
  `display: contents` element are judged by the element they render under, and text by its
  parent and its own client rect. So an SVG `defs`, an undrawn `<switch>` branch, a closed
  `<details>` but its summary, and light-DOM text no slot renders give nothing, their own
  `aria-label` included, while a drawn `<use>` keeps its own. A `<title>` gives its own
  text, and nothing an element in it holds. A `<desc>` gives text only when a name points
  at it. Under a closed panel the control shares (`hidden`, `display: none`, or
  `content-visibility: hidden`), nothing is laid out, so only there the DOM decides, failing
  closed: anything under SVG, anything in a closed `<details>` but its summary, an element no
  slot renders, and text a custom element, or an element with a child named for a slot,
  may render in no slot are hidden (see **Breaking changes**). In a DOM with no layout
  engine, every name read from the DOM is empty (see **Breaking changes**). A `content-visibility: auto` region that skips its content, offscreen,
  hides every source in it, as Chromium's accessibility tree does; one that lays out its
  content, onscreen or near it, shows it, as long as an element with a box that it renders
  can say so, through `checkVisibility`, as Chromium lays it out now. Text in a region that
  renders no such element, bare or in `display: contents` elements, is hidden, even where
  Chromium shows it. **In a `content-visibility: auto` region, put the label inside an
  element, for example `<li style="content-visibility:auto"><span>Label</span></li>`. A
  region that holds only text has no element the bridge can ask, so its text is hidden.**
  A frame in a region that skips it hides every name read from the DOM in the frame;
  explicit descriptor labels and values are still published. Chromium can keep a stale name
  from the frame's last layout there; the engine hides the name on purpose. The content walk keeps its own stack,
  so a page thousands of levels deep no longer exhausts the call stack; a branch more than
  4,096 levels deep gives no text, and the name counts as hidden, though visible text beside
  that branch can still name the control. New type `AgentControlParts`, and new
  `readAgentControlParts(element)` gives the description and error a `Field` tracks for an
  element, for a component that registers its own entry for it; call it from the entry's
  `getElement`; it throws outside an agent read. `useNativeAgentControl` takes a new
  optional fifth argument, `hasParts`. Around a child it does not register, such as a
  `Picker`, it returns the caller's `ref`, as in 2.17; only with `hasParts`, inside a
  provider, it returns a ref callback that holds the child's element, so the description
  and error tracked from it are the child's. `Field` passes `hasParts` when it has a
  description or an error. It holds only a DOM element: a custom child's imperative handle, of any
  shape, reaches the caller's ref unchanged, with its cleanup.
