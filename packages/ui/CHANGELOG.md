# @charcuterie/ui

## 5.7.1

### Patch Changes

- 836accf: `MarkdownEditorCodeMirror` lets the browser check spelling. CodeMirror turns spellcheck off by default, so misspelled words were never underlined.

## 5.7.0

### Minor Changes

- a09a99a: Add `DisplayMap`, which draws a computer's monitors where they stand and names each one by its place, such as "Left" or "Bottom right". It is a radio group with `onChoose`, and a list without it. `nameDisplayPositions` in `@charcuterie/logic/core` gives a menu or a server the same names.

### Patch Changes

- Updated dependencies [a09a99a]
  - @charcuterie/logic@3.2.0

## 5.6.2

### Patch Changes

- 24d9e0c: `Combobox` in attached-input mode (`inputRef`) moves its highlight back to the top match when the query changes. It kept the row the arrow keys had reached, so typing more and pressing Enter could pick a different option than the best match.

## 5.6.1

### Patch Changes

- f48afc1: `ReorderList` with `layout="grid"` now switches to single-column vertical drop geometry and a horizontal indicator when a responsive grid wraps down to one column on a narrow screen, so dragging straight up from a right-edge grip lands before the card above it. `useBoardDrag` also ignores non-primary pointer buttons so right-click and middle-click gestures no longer start a drag.

## 5.6.0

### Minor Changes

- ff3bda5: `FileDropZone`'s `onDropFiles` is optional. A zone that takes only dragged links can pass `onDropText` alone; files dropped or picked there are ignored, and the input is still cleared.

### Patch Changes

- ff3bda5: `Combobox` logs a `console.warn` when `isMultiple` and `inputRef` are passed together. Attached-input mode is single-select only, so that combination toggled several values without showing any chips. Behavior is otherwise unchanged.

## 5.5.0

### Minor Changes

- bbff6a2: Add `ColorPalette`, an always-visible interactive color swatch grid with roving keyboard focus, optional custom color popover, custom swatch history, and companion actions slot.

## 5.4.0

### Minor Changes

- 7c920a8: `ReorderList` takes `layout="grid"` for cards in a wrapping CSS grid. A drag then drops in reading order — the row by the pointer's height, then before or after a card by its horizontal middle, right-to-left read from the container's `direction` — and the indicator is an upright bar in the gap beside the slot, as tall as the row. `list` stays the default, so existing lists are unchanged.

  A press that starts on a button, link, field or other control inside the element carrying `gripProps` no longer starts a drag, so a host can spread `gripProps` on a whole card on a fine pointer and keep the card's own controls working. `Board`, whose handle is itself a button, drags as before.

## 5.3.0

### Minor Changes

- 0cfa1d0: `BadgeButton` registers a `button` entry with the agent bridge, as `Button` does. Under an
  `AgentRegistryProvider`, an agent reads it by its text and can press it. Outside a provider,
  nothing changes.
- 0cfa1d0: Each of `Nav`'s destinations registers a `link` entry with the agent bridge, `NavLink`, named by
  its label, whose value is its `href`. `Nav` mounts a destination once, in the bar or in the
  folded panel, so it is one entry in every layout. Outside a provider, nothing changes.

## 5.2.0

### Minor Changes

- c6fd0e7: The agent bridge reads the rows of `DataTable`, `GroupedList`, `Board`, and `ReorderList`
  (phase 5d). Nothing acts yet.

  - `@charcuterie/ui`: inside an `AgentRegistryProvider`, each of these four lists makes
    every row an `AgentRowScope`. Every control in a row then carries `row`, the row's name,
    so an agent can tell ten "Remove" buttons apart. The row's key is the item's key, so a
    row whose key changes is a new row, and its controls get new refs.
    - `GroupedList` and `ReorderList` name a row by its item's `label`. `Board` names a card
      by its `title`.
    - `DataTable` takes a new optional `getRowLabel` prop. Without it, the table uses
      `selection.getRowLabel`. A table with neither gives each row a key and no name.
      Inside a provider, the table calls `getRowLabel` while it renders, so one that throws
      breaks the table, as a `renderCell` that throws does.
    - Outside a provider, none of the four renders a row scope, and `DataTable` never calls
      `getRowLabel`. Each list reads one more React context.
    - A row's name is author text, like a `label` prop: every control in the row repeats it
      to the agent. Return text the row already shows, never a secret or text you hide from
      agents. Two rows with the same name are ambiguous.
    - Each list checks its rows' names, as a place's label is checked. A name that spells
      private text a control's name left out in the same read is left out of `row`, and the
      row's entries say `isRowWithheld: true`. The check does not search the rest of the
      page, so a row name must still never be private text. A row checkbox named by its
      own visible label keeps that name, as before.
  - `@charcuterie/logic`: `AgentRowScope` and `AgentRowDescriptor` take a new optional
    `isLabelChecked`. With it, a row name that spells private text a control's name left
    out in the same read is withheld as a place's label is, and the snapshot entry gets a
    new optional `isRowWithheld: true`. `canRead` still sees the page's own name. A row
    without the flag reads as in 3.0.0; the next major checks every row.
  - `@charcuterie/logic`: `AgentRowScope` now brings its work through the provider, as
    `AgentOwnedPlaceScope` does. Outside a provider, it reads one context and renders its
    children. Inside one, it registers the row as before. A page with no provider therefore
    loads none of the row's registration code. `useAgentRegistry` moved to a module of its
    own, so a component can ask whether a provider is there without loading the provider.
    Its type and `AgentRowScope`'s return type are unchanged. As with
    `AgentOwnedPlaceScope`, adding or removing a provider above a mounted `AgentRowScope`
    now remounts its children. The four lists wrap each row in one inside a provider, so
    adding or removing a provider above a mounted list remounts every row, with its focus
    and cell state. Render the provider from the first render.

### Patch Changes

- Updated dependencies [c6fd0e7]
  - @charcuterie/logic@3.1.0

## 5.1.0

### Minor Changes

- 25db8ed: Export `toDisclosureMotionClass(isExiting)`, beside `toFadeMotionClass` and `toOverlayMotionClass`. It names the classes that open and shut a disclosure's height, `charcuterie-disclosure-enter` and `charcuterie-disclosure-exit`, so an app's own expanding panel no longer writes those strings itself. `Accordion` uses it. Pair it with `usePresence`, and take the enter class off when the open is over, because both classes clip the panel's overflow while they are on: on `animationend`, and at once when the panel's computed `animation-name` does not name `charcuterie-disclosure-in` (under reduced motion no `animationend` comes).

  `Accordion`: a section that opens under reduced motion (on every open, not only the first), or whose open reduced motion cancels part-way, now drops its open class at once. Before, the class came off only on `animationend`, so it stayed on: the open section kept `overflow: clip`, which clipped its content (a focus ring at the edge, for example), and turning reduced motion off later replayed the open.

- 0f1ca01: `useValueChangeMotion` and `useListMotion` settle motion that did not run. Before, each took its class off only on `animationend`. Under reduced motion the class has no animation, so that event never came and the class stayed on; turning reduced motion off later then played a pop or an entrance for a change made long before. The same happened when reduced motion was turned on part-way through, because the browser cancels the animation instead of ending it, and when the element (or a list item's parent) was hidden with `display: none`, because then it runs no animation, and it played the stale pop or entrance when it was shown again.

  Now each hook reads the element's computed style as the class goes on and removes the class before paint when no animation runs. It also removes the class when the browser cancels the animation, including a cancel before the first frame, for which Chromium sends no `animationcancel` event. A `0ms` run, on ePaper or in suites that freeze motion, is now settled at once as well; it already ended on its own. In a DOM with no CSS engine (jsdom, happy-dom), the pop and enter classes now come off in the same commit that adds them, so an app test there that looked for the class must look for the change some other way.

  - **`useValueChangeMotion` now returns a `ref`.** Spread the props onto the element that shows the value, as before, and the ref comes with them. If the element has its own `ref`, merge the two with `mergeRefs` from `@charcuterie/logic`. Three cases change for TypeScript or behavior:
    - `<div ref={own} {...motion} />` is now a type error (TS2783, "'ref' is specified more than once"). Merge the refs instead.
    - In `<div {...motion} ref={own} />`, the later `ref` replaces the hook's, and the hook settles a pop only on `animationend`, as before.
    - A hand-built `ValueChangeMotionProps` object, such as a test stub, now needs a `ref`.
  - **`useListMotion`** needs no change at a call site: `motionProps` already carries its ref.

  An app that worked around this (by checking the computed `animationName` itself, or by sending the hook a synthetic `animationend`) can drop the workaround after it upgrades.

## 5.0.2

### Patch Changes

- 9a20b0e: `Board` and `ReorderList`: a drag now measures the rows again when they change under it.
  Before, the drop slots were measured once, when the drag started.

  - A `ReorderList` row that is removed during a drag is no longer counted as a drop slot
    while it leaves, and the slots move with the rows below it when they slide up into its
    gap. Before, the drop could land one row away from the pointer.
  - When a row above the dragged row is removed, the drop now moves the dragged row. Before,
    it moved the row that took the dragged row's old index.
  - When the dragged row itself is removed, its drag ends and the drop moves nothing.
  - A line that wraps, or a card that is added, during a drag also updates the slots.

- 0de9f87: `Combobox` with `isMultiple` now sets `aria-multiselectable="true"` on its
  `role="listbox"` element, so a screen reader knows that more than one option can
  be selected. A single-select `Combobox` leaves the attribute off.

## 5.0.1

### Patch Changes

- 95125c1: `GroupedList`: a selectable row sinks when it is pressed while it is still entering, and
  eases into its press while it slides. The press moved off the row's `<li>`, which
  `useListMotion` animates, onto a new surface `div` inside it. That `div` now holds the row's
  layout, padding, muted background, and highlight ring, and the `<li>` holds only the motion
  and the divider. The resting and pressed rows look the same as before, except that the
  divider no longer shrinks with a pressed row.
- 5ac021f: Stacked modals keep focus where the user is as one covers or uncovers another.

  - Closing a modal that sits on top of another now leaves focus on the button that opened it. Before, the modal under it ran its initial focus again on the next frame and moved focus to its own first button, which in a `Dialog` is Close.
  - Opening a modal over another no longer moves focus out to the page for a moment. Before, the covered modal returned focus to its own opener behind both modals, and that could start focus-driven UI such as a tooltip.
  - When the button that opened the top modal is gone or cannot take focus, for example a confirm that deleted its row, focus goes into the modal that is left on top: to the most recent button the user used there, or else its first focusable element. That modal is found from the stack when the top one closes, so it is right for modals opened together and for a stack whose middle modal closed first. Before, focus could go out to the page behind the stack.
  - A modal that closes from a timer or a finished request, rather than from a key or a click, now returns focus as one closed by a key does. A modal now joins and leaves the overlay stack in a layout effect, so the modal under it is no longer `inert` when focus arrives.
  - If focus returned into the uncovered modal does not arrive, the modal takes it itself: first the control the user last used in it, then its `initialFocus`, then floating-ui's own tab order, SVG elements such as a link in a chart included. It does this when focus is lost, is on page content behind the modal, or is on the modal's own container. Focus the user moved to a toast, or to a popover inside the modal, stays where it is. When the last modals close together and none is left, focus that did not arrive goes back to the page: to the element that opened them, or, if that can no longer take focus, to the element the user focused before it. The same check runs when the app stops rendering an open modal, so modals removed from the page together while open also send focus back to the page. A modal the app stops rendering after it has closed leaves focus where the user moved it. When the app replaces open modals with a new one in the same update, or closes one modal and opens another, focus goes straight into the new modal, not to the page behind it first. A return to the page now waits until React has finished the update, so it can see a modal that opened in it. A modal kept open but hidden, under `display: none` or `visibility: hidden`, does not stop that return. Modals open together without an `OverlayStackProvider` return focus as before: closing one sends focus back to its opener in another that is still open. Without an `OverlayStackProvider`, a modal opened from a toast's button returns focus to that button, as before. On a stack, it returns focus into the modal left open, because the toast leaves on its own timer and would take focus with it. Focus on an SVG element, such as a link in a chart, counts as focus the user can use and is left alone, and a modal opened from an SVG link returns focus to it. `@charcuterie/ui` now lists `tabbable` as a dependency. It was already installed, because `@floating-ui/react` depends on it.
  - A modal rendered inside another modal's content keeps focus while the modal around it closes. Before, the closing outer modal counted the inner one as closing too, and focus went out to the page.

## 5.0.0

### Major Changes

- 9918cb9: The agent bridge reads `Picker` and `CatalogPicker` (phase 5c). Nothing acts yet.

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

### Patch Changes

- Updated dependencies [9918cb9]
  - @charcuterie/logic@3.0.0

## 4.33.0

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

### Patch Changes

- Updated dependencies [4459d83]
  - @charcuterie/logic@2.17.0

## 4.32.1

### Patch Changes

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

- Updated dependencies [6048d8b]
  - @charcuterie/logic@2.16.0

## 4.32.0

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

### Patch Changes

- Updated dependencies [00cf383]
  - @charcuterie/logic@2.15.0

## 4.31.1

### Patch Changes

- Updated dependencies [be821aa]
- Updated dependencies [4f5658d]
  - @charcuterie/logic@2.14.0

## 4.31.0

### Minor Changes

- 93f636d: Ship an offline component and hook reference, an app setup guide, and the Charcuterie agent skill inside the package.

### Patch Changes

- cb93a02: Bound the VirtualizedGrid Storybook examples in scroll regions so the 2,000-item examples show windowed rows without expanding the canvas.
- Updated dependencies [93f636d]
- Updated dependencies [93f636d]
  - @charcuterie/logic@2.13.0
  - @charcuterie/tokens@1.11.0

## 4.30.0

### Minor Changes

- 7874931: `CatalogPicker`: a row and the trigger now say their group in their accessible names. The group badge is decorative, so two groups' rows with the same label, such as two accounts that both star "Opus" in Favorites, used to read identically, and so did the trigger.

  - A row is named `"<label>"`, then `" <description>"`, then `", <group label>"` when it has a group whose label is not blank: `"Opus, Team Two"`.
  - The trigger is named `"<label>: <chosen label>, <group label>"` when the chosen item has a group whose label is not blank: `"Agent: Opus, Team Two"`. The dialog it opens is named by the trigger, so it changes too.
  - An item with `groupId: null`, a missing group, or a group whose label is blank is named as before.

  **This changes accessible names that consumers' tests may query.** A test that finds the trigger, the dialog, or an option by its exact old name must add the group when the item's group has a label that is not blank; every other name is unchanged. A regular expression anchored at the start, such as `/^Agent: /`, still matches. The visible text is unchanged.

## 4.29.0

### Minor Changes

- b1cdf81: Add `CatalogPicker`, a picker for one value out of a large catalog that falls into groups,
  such as AI models by provider and account. A trigger shows the chosen item's mark and label.
  The panel has a vertical rail (Favorites, then one tab per group) beside a search field over
  the list; typing searches every group at once, under group headings. Exports
  `CatalogPicker`, `CatalogPickerProps`, `CatalogPickerGroup`, and `CatalogPickerItem`.

## 4.28.4

### Patch Changes

- Updated dependencies [465a6e3]
  - @charcuterie/tokens@1.10.3

## 4.28.3

### Patch Changes

- 25b8ad7: `Avatar` and `PortraitTiles` now notice a photo that failed before a server render hydrated, and show the initials instead of a broken-image glyph. React does not repeat an image's `error` event when it hydrates, so `onError` alone missed it. `PortraitTiles` also tries a new `imageSrc` after an earlier one failed, in any app; before, a tile whose photo failed showed the initials for the rest of its life. `Avatar` already did this, so a client-rendered `Avatar` behaves as before.

## 4.28.2

### Patch Changes

- 638c4a6: A cancelled board or reorder drag no longer eats the next click on the page. The one-time click blocker is installed only after a finished drag, swallows only a click on the handle or an ancestor of it, and disarms on the next press, key, or after a short timer. A board that unmounts during a drag now removes its pointer listeners, so a later `pointerup` commits nothing, and a second press that replaces a drag no longer drops its card on the first drag's target.

## 4.28.1

### Patch Changes

- 6c4b79c: A modal (`Modal`, `Dialog`, `Lightbox`, `CommandPalette`) that another overlay covered now returns focus to the button that opened it when it closes. Since 4.28.0 a closing panel stays in the page for its exit motion, and the focus manager, re-enabled when the covering overlay closed, sent focus to a button inside the leaving panel, which is inert, so focus landed nowhere. Each panel now remembers what had focus when it opened and returns focus there when it closes. If that element has gone, as a menu item or a replaced modal's button does, focus goes to the most recently focused element that can still take it. A modal that opened while nothing had focus leaves focus where it was.

## 4.28.0

### Minor Changes

- 51d0100: Overlays now open and close with motion. `Modal`, `Dialog`, `Lightbox`, and `CommandPalette` panels scale and fade in, and the shared scrim fades. `Popover`, `Menu`, `Listbox`, `Picker`, `Combobox`, and `DatePicker` panels grow out of their trigger. `Tooltip` fades. Each one stays in the page until its exit animation ends. While it leaves, it is `inert`, `aria-hidden`, and click-through, and it has already returned focus. An `Accordion` section animates its height open and shut, a `ReorderList` row slides to its new place when it is moved by a button, a key, or a drop, and a `GroupedList` row enters, leaves, and slides as its group changes. A `GroupedList` group that an action creates enters with its first row, a group that an action empties leaves with its last row, and the groups below a group that gains or loses a row slide to their new places. A leaving `ReorderList` row keeps its position, and `renderItem` gets a new `isExiting` argument; a leaving row reports `isFirst` and `isLast` as `true`, so move buttons that are disabled at the ends are disabled on it.

  Durations and easing are the `--duration-*` and `--easing-*` tokens. Under `prefers-reduced-motion`, and in suites that freeze motion, the exit has no length, so the element is removed in the same commit as before. A DOM with no CSS engine (jsdom, happy-dom) behaves the same way.

  **Check browser tests that do not freeze motion.** In a real browser with motion on (vitest browser mode, or Playwright end-to-end tests that freeze motion only for screenshots), a closed overlay, a collapsed section, or a removed list item now stays in the page for its exit, about 90 to 140 ms. Role queries already skip it, because it is `aria-hidden`. A synchronous text query, or a count of a CSS locator, made right after a close can still find it: wait for it to go (`waitFor`, or Playwright's auto-waiting `expect(...).toBeHidden()`), or freeze motion in that suite with `FREEZE_MOTION_CSS` from `@charcuterie/storybook-config/testing`.

  New exports, so an app's own content moves the same way when an action changes it:

  - `useListMotion({ items, getKey })`: an added item enters, a removed item stays (`inert` and `aria-hidden`) where it was last shown until its exit ends, and the items around them slide to their new places. Items on the first render do not animate. `layoutKey` slides the items when something other than their order moves them, and `onExitEnd` tells a parent that a leaving item is about to close its gap, so the parent can slide what that moves.
  - `useValueChangeMotion(value)`: props (`className` and `onAnimationEnd`) that pop an element each time the value it shows changes, but not when data first arrives. The class comes off when the pop ends.
  - `usePresence`, `toOverlayMotionClass`, and `toFadeMotionClass`, for a single element that appears and disappears.
  - `useLastPresentValue(value)`: holds the last non-empty value, so a dialog built from a selection keeps its content while it fades out.

  **`GroupedList` items take `highlightKey`.** To pulse a highlighted row again, change its `highlightKey`, not its `key`. Rows now enter and leave by key, so a changed `key` makes the old row fade out while a copy fades in. If you build keys like `` `${id}-${sequence}` `` to restart the pulse, pass `key: id` and `highlightKey: sequence` instead.

  `Modal` and `Dialog` take `hasMotion` (default `true`). Only a caller that animates the panel itself sets it to `false`; `TableViewport` does, for its own expansion animation.

### Patch Changes

- 3f302bc: A list item that moves while it is still entering now slides to its new place instead of jumping. The enter animation (`charcuterie-item-enter`) fades and grows the item a little instead of raising it, so it no longer animates `translate`, which the slide writes inline and a running animation would override.

## 4.27.3

### Patch Changes

- Updated dependencies [f77293a]
  - @charcuterie/logic@2.12.0

## 4.27.2

### Patch Changes

- ba282db: Let full-width segmented options wrap according to their label's minimum content width, keeping rich labels inside their buttons in narrow containers. Direct fragment children use the control size's shared gap token; wrapped labels retain their own internal spacing.

## 4.27.1

### Patch Changes

- 303c562: Center segmented option content with flex alignment so inline icon/text labels and mixed font sizes do not sit above the center of their hit targets.

## 4.27.0

### Minor Changes

- a1dc650: Add `ColorPicker`: a searchable list of the app's named color presets, each a `Swatch` and its name, with an optional "Custom color…" row that opens the browser's color wheel and a hex field. An app rule, `getColorError`, can refuse a custom color with its own message. `parseHexColor` is exported for apps that store the same `#RRGGBB` form.

## 4.26.2

### Patch Changes

- 66d902f: Preserve table expansion and dismissal timing when production CSS serializes duration tokens in seconds instead of milliseconds.

## 4.26.1

### Patch Changes

- c8a39ae: Animate comparison tables when expanding and closing. Keep the dialog, focus trap and table mounted until the exit completes, reverse smoothly when dismissed during entry, and skip motion for reduced-motion and zero-duration profiles.

## 4.26.0

### Minor Changes

- 365b99d: Add `CommandPalette`, the launcher: a search field over a grouped list in a `Modal`. It lists the caller's `suggestions` before anything is typed, filters `items` by word prefix (initials and camel-case steps count; case and accents fold), routes a prefix command such as `au lego` to one of the caller's `prefixes`, and ends with the caller's `getFallbackItem` row. Arrow keys, Home, End, Enter, Ctrl or Meta Enter (a link row in a new tab), and Escape; focus stays in the field with `aria-activedescendant`. `useCommandPalette()` holds the open state and registers the global keys; `useCommandPaletteHotkeys()` is the keys alone (`Ctrl K`, `Ctrl Space`, `/`, and type-to-open). `@charcuterie/logic` gains the pure matcher: `matchWordPrefixes`, `rankWordPrefixMatches`, `parsePrefixCommand`, `toQueryWords`, and `WORD_PREFIX_TIERS`.

### Patch Changes

- Updated dependencies [365b99d]
  - @charcuterie/logic@2.11.0

## 4.25.0

### Minor Changes

- 7eb661c: `GroupedList` rows gain per-item states. `onSelect` (named by `selectLabel`, default `label`) makes the whole row one native button with hover, press and inset focus-visible states, drawn under the row's text so `actions` stay separate targets above it. `aside` places a non-interactive figure beside the text in a wide list and under it in a narrow one. `isMuted` recedes a switched-off row with a sunken surface and a quieter label, without dropping below AA. `isHighlighted` rings the row in `highlightIntent` (default `accent`) and pulses twice; change the row's `key` to pulse it again. The pulse is a new `charcuterie-highlight` animation in `@charcuterie/ui/styles.css`, off under reduced motion.

## 4.24.0

### Minor Changes

- cd55b64: `GroupedList` takes `isHeadingSticky`: each group heading stays at the top of the nearest scrolling ancestor while its rows scroll under it. The stuck heading's background comes from `--charcuterie-grouped-list-heading-surface` (default `--color-surface-base`) and its distance from the top edge from `--charcuterie-grouped-list-heading-offset` (default `0px`), so a host on a raised pane or under a sticky `Header` can match it. Both property names are exported.

## 4.23.0

### Minor Changes

- 70af83d: Add `GroupedList`: an always-open list whose rows sit under group headings. Each row takes a `label`, an optional muted `description`, `badges`, richer `content`, and trailing `actions`. The heading names its list (no landmark per group), an empty group is skipped, `emptyState` draws when every group is empty, long text clips with a tooltip while clipped (`isTextTruncated={false}` wraps instead), and the actions wrap under the text in a narrow list.

## 4.22.1

### Patch Changes

- 0b64fb8: `Picker`: a trigger stretched wider than its content — inside a `Field`, or under `w-full` — now reads like a select. The value sits at the inline start, the chevron at the inline end, and a value too long for the trigger truncates with an ellipsis instead of overflowing. A trigger at its content width renders exactly as before.

## 4.22.0

### Minor Changes

- b540c11: Add an explicit fill layout to AdaptiveGrid and VirtualizedGrid for media galleries and printer fleets that need to spend available container width. Preserve the default height-first layout and the single-column reading measure.

## 4.21.0

### Minor Changes

- 751e20c: Add horizontal nested comparisons with separate lanes for equal values and reusable table column visibility and ordering controls.
- 67a1026: Lightbox can open an ordered image gallery at a selected thumbnail, with Previous/Next controls, arrow-key navigation, and an announced image position.

### Patch Changes

- Updated dependencies [751e20c]
  - @charcuterie/logic@2.10.0

## 4.20.1

### Patch Changes

- 00fd151: Keep portalled HTML formatting dialogs from submitting an enclosing record form. Applying or rejecting a link, image or text colour edits the draft; saving the record remains an explicit action.

## 4.20.0

### Minor Changes

- 7290b37: Add opt-in HtmlView and HtmlEditor for retained HTML notes, with shared document sanitization, rich authoring, accessible formatting controls and exact preservation of untouched source.

## 4.19.0

### Minor Changes

- 3870074: Allow dense DataTable comparisons to reflow at wider container breakpoints and offer an explicit stacked list layout without dropping columns or sorting.

  Add MetricCard for a prominent formatted measure with an optional categorical icon and accent edge, shared Card actions and responsive supporting content.

## 4.18.3

### Patch Changes

- dae3021: Show complete column labels in stacked table rows by giving labels more room and wrapping long names instead of truncating them.

## 4.18.2

### Patch Changes

- bc971d7: Dismiss the top anchored picker, menu, or popover before its enclosing modal.
  Escape and outside presses keep the dialog and its unsaved draft open until the
  anchored child closes. Selecting an option still leaves the dialog open.

## 4.18.1

### Patch Changes

- 4398530: Keep current tabs visible when a routed or panel tab bar overflows. Reveal within
  the bar after route, content, font, or size changes without moving keyboard focus
  or scrolling the surrounding page. Preserve manual-mode focus priority and RTL.

## 4.18.0

### Minor Changes

- 6fe75ac: Add TableViewport for readable comparison columns and full-window expansion, with page-height inline tables and fixed headers in the expanded view.

## 4.17.0

### Minor Changes

- 5f0be1c: Use pinned TanStack Charts for interactive React charts, with shared day tooltips,
  keyboard and touch navigation, transitions, reduced-motion support, grouped and
  signed stacked bars. Add native Preact and standalone SVG subpaths. Preserve the
  portable renderer as an explicit fallback without adding runtime imports to core.

### Patch Changes

- Updated dependencies [5f0be1c]
  - @charcuterie/logic@2.9.0

## 4.16.0

### Minor Changes

- 2f5dfae: Add framework-independent wizard stage descriptors and accessible navigation to completed Stepper stages.

### Patch Changes

- Updated dependencies [2f5dfae]
  - @charcuterie/logic@2.8.0

## 4.15.2

### Patch Changes

- Updated dependencies [965f512]
  - @charcuterie/logic@2.7.0

## 4.15.1

### Patch Changes

- Updated dependencies [2b366a1]
  - @charcuterie/logic@2.6.1

## 4.15.0

### Minor Changes

- 3174d58: Add accessible bar and line charts with a shared framework-free SVG renderer, missing-data gaps, negative values, and an optional values table.

### Patch Changes

- Updated dependencies [3174d58]
  - @charcuterie/logic@2.6.0

## 4.14.0

### Minor Changes

- f2692ac: Add ScheduleBoard with aligned time bands, an hour axis with overlap packing, and a measured day-card fallback. Add WeekdayIndicator for compact Monday-first recurrence patterns with an accessible text description.

## 4.13.1

### Patch Changes

- Updated dependencies [395e35e]
  - @charcuterie/logic@2.5.0

## 4.13.0

### Minor Changes

- 07e3bcf: Add compact horizontal media tiles, uncropped image fitting, wrapping titles, and a details slot. Show an honest fallback when no image is supplied and preserve router navigation for linked tiles.

## 4.12.1

### Patch Changes

- 2a6587c: Center incomplete final rows in bounded PortraitTiles while preserving the full row tile width and responsive wrapping.

## 4.12.0

### Minor Changes

- 01f2e51: Add ValuePairs for consistent label-over-value summaries, and an opt-in bounded row layout for PortraitTiles. Portrait tiles also provide pressed feedback and respect reduced motion.

## 4.11.1

### Patch Changes

- dd22d13: `LaneTimeline` hyphenates a wrapped title. A column just past the wrap threshold is narrower than one long word, so it broke mid-word; with `hyphens: auto` a browser with a dictionary breaks it at a syllable, and the `overflow-wrap: anywhere` fallback stays for one without.

## 4.11.0

### Minor Changes

- 28ddb90: `LaneTimeline` wraps a bar's title onto up to three lines once a day column is at least `wrapColumnSize` wide (default 6em of the timeline's own type), and clips to one line with an ellipsis below that. The title is `text-sm` in every shape, and every bar in a packed row is the height of the tallest. A week across a desktop page printed `Regional Rob…` at 7em a column.

## 4.10.2

### Patch Changes

- 8fa538b: `ProgressBar` renders its overlay grid wrapper only when `overlay` is set. From 4.9.0 the wrapper was always present, so the `role="progressbar"` track was no longer a direct child of the root, and an app that sized the track against its parent (`block-size: 100%`) lost its fill.

## 4.10.1

### Patch Changes

- Updated dependencies [e5af779]
  - @charcuterie/tokens@1.10.2

## 4.10.0

### Minor Changes

- 4acb488: Add ActionMenu, the overflow control: a ghost neutral `IconButton` that opens a `Menu` at `bottom-end`, with its own open state. Props are `items`, `label` (the trigger's accessible name, which also names the menu), an optional `size`, and an optional `icon`. The default icon is three dots drawn in CSS, not a glyph or an SVG.
- bb4f12f: Add Breadcrumbs: a named `<nav>` around an `<ol>` for the path back up a hierarchy. A rung with an `href` is a routed `TextLink`, a rung with only `onSelect` is a button painted as the same link (for trails over state with no URL), and a last rung with neither is the current page with `aria-current="page"`. A trail of links only has no current rung, for a trail above a heading that already names the page. The trail wraps and never truncates, and the default separator is a CSS chevron, not a glyph.

## 4.9.1

### Patch Changes

- 782a774: The markdown live preview restyles when the background parse catches up. Its inline decorations rebuilt only on edits, selection, viewport, focus and option changes, so a document whose parse finished after mount showed its last lines raw — a fenced block and a link as plain text — until the reader clicked. The table pass already compared the syntax tree; the inline pass now does too.

## 4.9.0

### Minor Changes

- 2bc99ab: Add ProgressCard for progress-first dashboards: a large value over a filled band, responsive metric blocks, optional media and actions, and whole-card issue intent. ProgressBar accepts an overlay without placing interactive or textual content inside its ARIA widget. Apps supply their own activity, formatted values, and diagnosis.

## 4.8.0

### Minor Changes

- 99058d6: Add `useLongPress`, and give `Menu` an **anchor mode**, so a press-and-hold opens a context menu at the finger. The hook returns the handlers a pressable element spreads, fires once per press with the point in viewport coordinates, and cancels on a 10px drift so a scroll that starts on a card is a scroll. It arms for **touch and pen only** by default: a mouse already has a context menu, and the browser's own carries "Open link in new tab" and "Copy link address", which an app cannot reproduce. Two details in it are not obvious and both are measured in chromium — the native `contextmenu` is a **second trigger** rather than only something to suppress, because Chrome on Android recognises its own long press at about the same 500ms and fires `pointercancel` at the sequence, which would clear the timer a beat before it ran; and the click that ends a fired press is swallowed in the **capture** phase, because the handler that must not run is usually on a child, such as the anchor that fills a card. `Menu` takes `anchorRef` in place of `trigger`, and the two are mutually exclusive in the type. The anchor may be a real element or a **virtual** one — an object that knows only its own rectangle — so `flip` and `shift` work exactly as they do against a button and a press near the bottom of the window still gets a menu that fits. **`label` becomes required in anchor mode**, because with no trigger there is no `aria-labelledby` and the panel has no other name. The CSS half stays with the consumer: `-webkit-touch-callout: none` on the pressed element, or iOS draws its link preview over the menu.

  `useAnchoredOverlay` re-reads `anchorRef` when the panel becomes visible, in a **layout** effect. Its comment already claimed the first half and the dependency array did not list `isVisible`, so the reference was read once on mount — invisible for a `Combobox`, whose input is mounted long before its panel opens, and fatal for a context menu, which aims its anchor milliseconds before showing. floating-ui with no reference positions at the viewport's top-left corner, which reads as a CSS bug rather than as a missing anchor.

### Patch Changes

- Updated dependencies [99058d6]
  - @charcuterie/logic@2.4.0

## 4.7.1

### Patch Changes

- 7f7b8c6: Rename the example consumer projects used in doc comments, specimen labels and test
  fixtures to neutral names. No runtime change: the exports, the token values and the
  component APIs are identical.
- Updated dependencies [7f7b8c6]
  - @charcuterie/tokens@1.10.1

## 4.7.0

### Minor Changes

- c288d1e: Add `LaneTimeline`: one horizontal lane per group across a date axis, with anything lasting more than a day drawn as a **bar**. Two consumers wanted the same shape — a household calendar and a task tracker's phases — and a month grid can give neither of them it: a grid breaks a multi-day thing into four cells, and every cell is the same size no matter what is in it, so a grid cannot show that one lane is carrying most of the week. A lane can, because overlapping items pack into stacked rows and a busy lane is literally taller. **`end` is inclusive** — `2026-04-06` to `2026-04-12` is seven columns, not eight — and that is stated on the prop, on the type, in the geometry module and on the docs page, because an off-by-one on a date range is invisible in both directions. The Narrow View **abandons** the axis rather than panning or squeezing it: each lane becomes one column of text with every span written out in words, and nothing scrolls sideways at any width. The fold is a **measurement of the component's own box**, not a breakpoint or a container query, because the question is how wide one _day_ is — thirty columns in 900px is a readable month and three hundred and sixty five columns in the same 900px is a smear, and no query can see the second number. A zero-width item (`end` before `start`) is drawn on its start day rather than dropped, and an item clipped by either range edge keeps its own dates in its accessible name.

## 4.6.0

### Minor Changes

- 47121f2: The toast is the top of the layer scale, and stacked modals cascade.

  `layer.toast` and `layer.tooltip` swap: the toast is `600` and the
  tooltip is `500`. A toast is the only surface here that can carry an
  action with a deadline on it — an Undo — and covering one loses work.
  A tooltip is transient decoration on a control the pointer is already
  resting on, and its own requirement was only ever "above a modal".

  `ToastRegion` stops painting at a hand-picked `z-50`, which was below
  every overlay in the scale: an Undo raised from inside a `Modal` was
  drawn behind the modal and could not be pressed at all. It reads
  `--layer-toast` plus the open-modal depth instead.

  `OverlayPanel` cascades. Each open panel paints at
  `calc(var(--layer-modal) + <its index in the stack>)` rather than all
  of them sharing one layer, so which of two open modals is on top is
  the stack's answer instead of a side effect of portal append order.
  `useOverlayStack()` gains `orderedIds` for it.

  A press on a toast is no longer an outside press, so pressing Undo
  over a modal runs the action instead of dismissing the modal.

  A tall stack of toasts scrolls instead of climbing off the top of the
  page: the list is capped at `min(60dvh, 32rem)`, pinned to its bottom
  edge with an auto margin, and taken to the newest toast on arrival.

  ⚠️ An app that read `layer.toast` or `layer.tooltip` as a number, or
  that ordered its own surfaces between the two, has to look again.

### Patch Changes

- fa4171e: Re-measure the toolbar once the webfont has loaded. Every width `useToolbarOverflow` reads is a text width, so the first measurement is only as correct as the face that was loaded when the layout effect ran. On a cold cache that is the fallback face, and the bar never revisits the answer: swapping a font changes no box the `ResizeObserver` watches and triggers no render, so neither of the other two measuring points fires. If the two faces disagree across a collapse boundary, `chooseVisibleCount` keeps or drops one action it should not have and the bar stays that way. `document.fonts.ready` is now a third measuring point, which costs one microtask on a warm load because the promise is already resolved and `setVisibleCount` bails on an unchanged answer. No story in the library crosses such a boundary today — this closes a latent gap rather than fixing an observed regression.
- Updated dependencies [47121f2]
  - @charcuterie/tokens@1.10.0

## 4.5.1

### Patch Changes

- e9253a0: `Card`: a caller's own `aria-labelledby` survives when there is no `heading`.

  `aria-labelledby` is written **after** the caller's props are spread, and it was written as
  `heading ? headingId : undefined`. On a card with no `heading` that `undefined` did not mean
  "leave the call site's pointer alone" — it overwrote it, React dropped the attribute, and the
  card's accessible name fell back to its **whole subtree**. Nothing reported it: valid markup,
  satisfied types, and axe is content with a name made of everything.

  Two `role="button"` tiles in mail-sifter were hit. `RecentTile` passes
  `aria-labelledby="recent-tile-heading"` and announced as "Recent Mail 6 40 arrived in the
  last 24 hours, 34 done" instead of "Recent Mail"; `QueueTileCard` passes a generated heading
  id and lost its name the same way. Both draw their own title row — a name beside a count, one
  line `heading` cannot express — so neither can move to `heading` to get the name back.

  The caller's value is now the **fallback**. `heading` still wins where it is given, because
  that is the text the reader can see and the component renders it.

  `aria-label` is unchanged and needs no equivalent: `Card` never writes one, so the spread
  already carried the caller's through. A test now asserts that, so a later change that starts
  writing `aria-label` here cannot take the caller's with it the way this one took
  `aria-labelledby`.

  **Why `patch` and not `minor`**: no prop, no type and no default changed — `aria-labelledby`
  has always been part of `ComponentPropsWithRef<"section">`. A card that passed one and got
  `undefined` back was getting the documented behaviour of neither ARIA nor this component. The
  one visible difference is that such a card is now a named `region`, so `getAllByRole("region")`
  in a consumer's test counts one more where a call site does this.

## 4.5.0

### Minor Changes

- c689ba5: `CATEGORICAL_SEQUENCE` now starts on Teal and Purple, and keeps Red away from both greens.

  The order becomes `6, 9, 2, 5, 8, 1, 7, 4, 10, 3` — Teal, Purple, Orange, Green, Indigo, Red,
  Blue, Lime, Pink, Amber.

  The previous order was chosen on one measure: keep neighbouring hues far apart. Rotating a
  cycle does not change any gap in it, so that measure was indifferent to where the walk began,
  and it began at index 1. That made Red and Lime the first two entries — and because almost
  every tile set has two tiles, almost every set drew red beside green, which is also the pair
  both common forms of colour blindness confuse.

  Two properties are now pinned by tests: the walk starts on Teal and Purple, and Red never
  neighbours Lime or Green at any position, the wrap included. The minimum gap between
  neighbours is unchanged at 105 degrees.

  `ActionTiles` and `PortraitTiles` sets that take automatic hues are repainted. A tile that
  names its own `categorical` keeps it, `accent="none"` is unaffected, and nothing stored or
  derived by `getCategoricalIndex` changes — the hue-ordered ring did not move.

### Patch Changes

- Updated dependencies [c689ba5]
  - @charcuterie/tokens@1.9.0

## 4.4.0

### Minor Changes

- 091da0c: `formatTimecode` accepts `millisecondDigits: "auto"`, and `TimecodeInput` uses it.

  The grammar has always read a fraction as optional, but the printer did not write one that
  way: typing `1:01:00` and tabbing away rewrote the field to `01:01:00.000`. You write 3, not
  3.000. `"auto"` prints the fraction only when the value is not a whole number of seconds, and
  prints all three digits when it does.

  The **default is still `3`**. Changing it would have altered the output of every direct
  caller of a published export, none of which this change can see. `TimecodeInput` opts in
  instead — for the text it writes back on commit and for its own echo, so the two agree on the
  page. The overflow refusal keeps `millisecondDigits: 0`, which is what a "type 02:30 to carry
  it" message wants.

  `minor` rather than `patch`: `FormatTimecodeOptions.millisecondDigits` widens from `number` to
  `"auto" | number`, which is new API surface on an exported type.

### Patch Changes

- 091da0c: `TimecodeInput`: the echo leaves with the focus, and the Narrow View stacks the two fields.

  The restatement under the field was derived from `activeEndpoint`, which seeds to `"start"`
  and never clears — so an untouched control printed its start mark under it forever, as a
  loose unlabelled timecode with nothing saying what it was. It is now a reading of the
  **focused** field. Both refusals still persist: the zero-length complaint is written at the
  commit, which _is_ the blur, and an unparsed text keeps `aria-invalid` on the control, so
  the sentence that says why has to stay with it.

  Below `--cq-sm` a section stops being `[start] to [end]` in a row. The fields stack under a
  "Start" caption and an "End" caption, because two `hh:mm:ss.mmm` fields and the word between
  them fill a 390px modal edge to edge. It is a **container** query — the box that ran out of
  room is this field's, and the same modal on a 2560px monitor is a Wide View to every media
  query. The captions are `aria-hidden`, exactly as `to` always was, so the accessible name of
  each control is identical in both layouts.

  **Why `patch` and not `minor`**: no prop, no type and no default changed, and a caller wider
  than `--cq-sm` renders exactly what it rendered before. Both halves are the component doing
  what its own documentation already claimed. The one thing to know is that `TimecodeInput`
  now declares `@container`, so it carries `contain: inline-size` and takes its width from its
  parent rather than from its content — the same trade `Card`, `Alert` and `DataTable` make.
  Give it a definite inline size.

## 4.3.0

### Minor Changes

- 0057edc: A tile set walks the palette so its neighbours contrast.

  `CATEGORICAL_SEQUENCE` is new in `@charcuterie/tokens`: the same ten
  indexes, in the order to walk them when a set colours itself by
  position. `ActionTiles` and `PortraitTiles` use it instead of
  `CATEGORICAL_INDEXES`.

  The ring is hue-ordered so a swatch picker reads as a spectrum, and
  that is what made walking it in order the worst possible assignment
  for a set — ring neighbours are 34-41 degrees apart, the tightest
  pair the palette has, so every two-tile set in the fleet got red and
  orange. The sequence visits the same ten and holds every neighbour,
  including the wrap, at 105 degrees or more.

  **Tiles that name their own `categorical` are unaffected**, and so is
  `getCategoricalIndex` — it hashes, so it already scatters, and
  composing a permutation onto it would move every derived colour in
  the fleet for nothing. The ring itself does not move, which is what
  keeps a stored index meaning what it meant: Docket and mail-sifter
  both persist the owner's picked 1-10 in SQLite.

  An app that took the automatic hues sees its tiles change colour.
  Nothing needs changing to adopt it.

### Patch Changes

- Updated dependencies [0057edc]
  - @charcuterie/tokens@1.8.0

## 4.2.1

### Patch Changes

- c446ec6: `Main` is the containing block for its own content, so a page stops drawing a second
  scrollbar.

  `<main>` is the page's only vertical scrollport, but it was `position: static` — so an
  absolutely positioned descendant resolved against `Shell`, which sits outside the
  scrollport. `<main>`'s `overflow-y` had no authority over it, and its static position deep
  down a long document landed as scrollable overflow on `documentElement`. The page grew to
  reach it and the reader got a **second scrollbar** beside `<main>`'s own.

  The box does not have to be exotic, which is why this went unnoticed. Tailwind's `sr-only`
  is `position: absolute`, so one visually hidden `(opens in a new tab)` span in a document
  footer is enough. Measured on Folio at 1440x900: `<main>` 835px tall,
  `document.documentElement.scrollHeight` 2085 — the span's offset, exactly.

  `Main` now sets `position: relative`, and `overflow-x: hidden` with it. The `relative` moves
  every absolutely positioned descendant's containing block from `Shell` to `<main>`, which
  also moves what clips them sideways — `Shell`'s `overflow-x: clip` no longer reaches them, so
  a drawer parked at `translateX(110%)` inside `Main` would otherwise draw a horizontal
  scrollbar on the scrollport. `hidden` rather than `clip` because `<main>` already scrolls on
  the other axis, where the browser computes `clip` to `hidden` anyway.

  An app's own parked chrome still belongs in `Shell`, beside `Main` rather than in it. Nothing
  in an app changes.

## 4.2.0

### Minor Changes

- 44ad8fa: Add `UnstyledLink`, a router-aware link that preserves an app-owned visual treatment, and recommend it from the raw-anchor lint rule when neither painted link component fits.

## 4.1.0

### Minor Changes

- fa4bfd8: `ActionTiles` is coloured, its icon sits beside the name, and `PortraitTiles` is new.

  **`ActionTiles` colours itself by default.** A tile wears a bar down its leading edge —
  `Card`'s own accent-edge pseudo-element, so a tile and a card on one page draw the same
  bar and it follows the corner instead of running past it. The icon takes the same hue and
  the box hovers in it. Hues come from the ten-wide `categorical` palette, walked in order by
  position, so a set of five needs no colour props at all.

  - `categorical` on an item pins its hue; the rest go on walking from their own positions.
  - `accent="none"` is the previous neutral paint, kept as an opt-out.

  **The icon moved beside the name.** `icon` and `label` are now one head row with `hint`
  under both, which is how mux-magic, Gallery Downloader and points-market had all drawn this
  card by hand.

  **`PortraitTiles`** is a set of people — a round picture, a name and one big number, each
  subject in its own hue. It reflows from a row to a column on a container query over the
  **set**, so a picker in a narrow sidebar stays a list of rows however wide the window is,
  and every length is a token, so `data-density="kiosk"` grows it. A picture that 404s falls
  back to the initials rather than leaving a torn hole where a face was.

  A portrait's colour has two arms, and they are mutually exclusive in the type. `categorical`
  is a hue from the palette — the default, re-themed and contrast-audited. `color` is any CSS
  colour, from data, for a colour the library does not own: points-market's children are
  coloured to match the NFC cards they tap, so the picker and the card have to agree and ten
  palette hues cannot promise that. The fill is the colour exactly; the initials flip to black
  or white to suit it; the number is mixed toward the scheme's own text colour so a pale colour
  stays readable on a pale surface.

  **`@charcuterie/tokens` gains `getReadableTextColour(background)`** — black or white on a
  given fill, WCAG. Unlike everything else in `contrast.ts` it never throws, because it runs
  inside a render on a colour out of a database. It measures hex and falls back to white on
  anything else.

  **`TILE_PADDING_CLASS.lg` grows** from `px-4 py-3.5` to `px-6 py-5`. `lg` is the
  landing-page tile and was carrying a control's padding under a card's name.
  `RadioGroup itemShape="tile"` grows with it — the box is shared on purpose.

  Also exported: `CATEGORICAL_HOVER_BORDER_CLASS` and `CATEGORICAL_RING_CLASS`.

### Patch Changes

- Updated dependencies [fa4bfd8]
  - @charcuterie/tokens@1.7.0

## 4.0.0

### Major Changes

- 87233ae: Scroll memory is automatic, and a filter no longer throws the reader to the top.

  Two changes, both in the same week-old feature.

  **`Main`'s `scrollKey` prop is removed.** The history entry now arrives on a context, and
  `ReactRouterAdapter` — new, in the `@charcuterie/ui/react-router` subpath — puts it at the
  app root beside the link seam:

  ```tsx
  import { ReactRouterAdapter } from "@charcuterie/ui/react-router";

  <BrowserRouter>
    <ReactRouterAdapter>
      <App />
    </ReactRouterAdapter>
  </BrowserRouter>;
  ```

  A prop is the wrong shape for this, and one release was enough to prove it: the library
  shipped the memory, one app wired the prop, and the other three carried on losing the
  reader's place with the fix sitting right there in the dependency they already had. A seam
  an app has to know about is a seam most apps will not have. One component at the root also
  means a seam added later reaches every app that already renders it, on its next release.

  An app on another router renders `ScrollMemoryProvider` itself, with any value that
  identifies the history **entry** rather than the URL. No provider, no memory — which is
  what an app with no router should get.

  **An entry now remembers its path, and a new entry on the same path leaves the scrollport
  alone.** This is a defect the first release shipped, and it was worse than the bug it
  fixed. A filter chip, an expanded group and a selected tab each write a search param;
  `setSearchParams` **navigates**, so each one mints a history entry the memory has never
  seen. Read as "unseen ⇒ start at the top", pressing a filter threw the reader to the top of
  the list they were reading. Measured live on Docket: scrolled to 1200, pressed a group
  toggle, landed at 0. So there are three answers rather than two:

  | The entry               | What happens                                                                                                                                                |
  | ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
  | One we have seen        | Its remembered offset. Back and Forward land where you left them.                                                                                           |
  | New, **same** path      | Nothing. The scrollport stays exactly where the reader put it — which is what the page did before any of this existed, so it cannot itself be a regression. |
  | New, **different** path | The top, which is what a browser does for a new document.                                                                                                   |

  An entry is also **seeded on arrival** rather than on its first `scroll` event. A reader who
  opens a group and then follows a link never scrolls in between, so the entry they came from
  was one the memory had never seen, and Back sent them to the top of a list they were
  half-way down.

  One leak fixed on the way: the effect's cleanup now disconnects the `ResizeObserver`
  unconditionally. It ran through `stopRestoring`, which early-returns once a restore has
  landed — so a completed restore left an observer and four listeners on an element the next
  entry was about to use.

## 3.34.0

### Minor Changes

- c59830f: Add `TimecodeInput`, a typed `hh:mm:ss.mmm` media position field with an `isRange` mode for
  a section of a file, plus the exported `parseTimecodeInput`, `formatTimecode` and
  `clampTimecode`.
- 6710e17: `RangeSlider` — a two-thumb range control. A span picked out along a bar, with an
  independently focusable handle at each end: two `role="slider"` thumbs inside a
  `role="group"` that carries the label, each with its own value, its own name
  (`${label} start` / `${label} end`) and the full arrow / Page / Home / End keyboard path.

  It comes from QueuePilot's "play only this section of a video": a user drags two handles
  over a film's runtime, and has to see the section they typed into a `TimecodeInput` beside
  it. So the shape is a media timeline — `valueFormat` renders `hh:mm:ss` into
  `aria-valuetext` and the shown span, and `ticks` draws a film's chapter offsets as marks.
  The component never learns what a timecode or a chapter is.

  **A component rather than a `Slider isRange` mode.** `Combobox`'s `isMultiple` and
  `DatePicker`'s `isRange` are modes because the widget's role does not change and the shared
  part is everything; both halves of that test are false here. `Slider` puts `role="slider"`,
  the tab stop and the pointer target on the **track**, and two values cannot live on one
  accessible object — so the role moves to the thumbs and one tab stop becomes two.

  **The thumbs clamp; they do not swap.** A thumb pushed past its partner stops on it and the
  range collapses to zero width, keeping its identity; each thumb reports the other as its own
  `aria-valuemin` / `aria-valuemax`. A press on the bar moves the nearer thumb, and when the
  two sit on one value the side of the press decides — which is what opens a collapsed range
  again.

  `onChange` per movement and `onChangeEnd` once, `value` seeds rather than controls, and the
  drag paints locally — all as `Slider` settled them.

  `Slider` is unchanged in behaviour: the bar it paints now lives in `sliderStyles.ts`, which
  both components read, and the arithmetic in `sliderValue.ts` is called rather than copied.
  `SliderSize` is re-exported from the same place it always was.

### Patch Changes

- 2ed14f2: Add an equal-width mode for segmented controls and use it for narrow Board lane selectors.

## 3.33.0

### Minor Changes

- 4bfdecb: `VirtualizedGrid` mounts nothing until its container has a box, so a grid inside a `hidden` tab panel no longer scrolls the page when it is revealed.

  `display: none` gives an element no boxes, so a grid inside one measured a 0px container (one column) and 0px-tall rows and stored both as facts. Revealing the panel corrected every one of them at once, and `@tanstack/react-virtual` is entitled to read a correction as a resize and compensate the scroll position for it — which moved Docket's Triage page by up to 1,190px and took the tab bar off the top of the screen.

  `useAdaptiveColumns` now returns `isLaidOut`, which is what the grid gates on. A zero inline size is the absence of a measurement, not a measurement of zero.

## 3.32.0

### Minor Changes

- fc9a66d: `ActionTiles` — a set of actions drawn as tiles. A bordered card carrying a name and a line
  of help, in a grid that gains columns with its container. A tile presses (`onChoose`) or
  navigates (`href`, routed through the `RouterLinkProvider` seam); nothing stays selected,
  because nothing was chosen.

  This is `RadioGroup itemShape="tile"` with the radio taken away, and it is the case the
  2026-08-25 choice-tile record named under _"What this deliberately does not cover"_ — a link
  is not a radio, and giving one `aria-checked` would be worse than the paint it replaced.

  The box now lives in `tileStyles.ts` and both components read it, so the two tile shapes
  cannot drift; the test compares **computed** styles rather than class names, the same
  discipline `ButtonLink` applies to `Button`.

  Reach for it instead of a `Button` with `height: auto`. A `Button` is sized by
  `h-(--control-height-md)` and carries no block padding at all, so overriding the height
  leaves a two-line card with `padding: 0` down the block axis — title flush against the top
  border, description flush against the bottom one — and nothing reports it.

  `RadioGroup` is unchanged: same values, same classes, same behaviour.

## 3.31.0

### Minor Changes

- 37eac4c: `Tabs` takes routed items. A tab with an `href` renders as a real `<a href>` through the
  `RouterLinkProvider` seam, so a section that has an address survives reload, Back and
  "open in a new tab". Pass `activeHref` to select this mode; `Nav`'s `resolveActiveKey`
  decides which tab is current.

  The routed bar is a named `<nav>` of links with `aria-current="page"`, not a `tablist` —
  `role="tab"` on an anchor overrides the link role. Both modes share one paint definition,
  so a routed tab and a panel tab are drawn identically.

  Existing `Tabs` call sites are unchanged.

## 3.30.0

### Minor Changes

- 3d082b0: Add `Main`'s `scrollKey`, so Back returns a list to where it was scrolled.

  `Shell` makes `<main>` the page's only vertical scrollport, and a browser restores the
  **document** scroller — never an arbitrary element, and never at all across a same-document
  `pushState` navigation. Pass react-router's `useLocation().key` and the offset comes back.
  The restore waits through a `ResizeObserver` for content that arrives after the navigation,
  and gives up the moment the reader scrolls.

## 3.29.1

### Patch Changes

- 762d3dc: Remove the small `SearchInput` variant so clear buttons stay at least medium-sized.

## 3.29.0

### Minor Changes

- d4f465b: Add `SearchInput`, with an app-owned clear icon inside a labelled `IconButton`.

## 3.28.2

### Patch Changes

- 8e6a596: Make `VirtualizedGrid` follow the nearest vertical scroll region, including `Main` inside an
  app `Shell`, instead of always observing the browser window.

## 3.28.1

### Patch Changes

- 689fd66: Keep the app frame visible while `Main` scrolls long page content.

## 3.28.0

### Minor Changes

- 105797f: Add the compact dot-and-line Stepper appearance, and let a horizontal Stepper stay inside a card when its short labels do not need the responsive vertical layout.

## 3.27.1

### Patch Changes

- 9de00a7: Board card titles now wrap to two lines at every lane width. Wide cards no longer replace the second line with a one-line ellipsis.

## 3.27.0

### Minor Changes

- a97c2ef: Add a horizontal row layout for Board project pools.
- e580a6e: Both markdown editors offer an **Image** toolbar action when `onUploadImage` is wired

  `MarkdownEditor` and `MarkdownEditorCodeMirror` already took an image by paste and by drop.
  Both are mouse-and-keyboard gestures, so on a tablet there was no way in at all — and the
  workaround every consumer reached for, a `FileDropZone` under the box, appends to the **end**
  of the document, because pressing anything outside the editor moves focus out of it. An
  image in prose belongs at the point it is explained.

  The action opens the platform file picker, which on a phone is where the camera is offered,
  and inserts at the caret: the `<textarea>` keeps its `selectionStart` while blurred, and
  CodeMirror keeps its selection. It takes several files at once, like a drop already did, and
  runs the same placeholder-then-replace path — a markdown `![Uploading …](#uploading-1)`
  holding the spot, so a failed upload leaves a document the user can read and fix.

  `icons.image` joins `MarkdownEditorIcons`. No icon ships, like every other action here: with
  none, it is the word **Image**.

  Nothing here is breaking. Omit `onUploadImage` — as `NoUpload` and `Default` do — and the
  action is not rendered at all, because a button that opens a picker with nowhere to send the
  file is worse than no button.

  It is the **fourth** action, before the lists, and that position is deliberate. `Toolbar`
  overflows from the end, so the order in that list is the priority order. Placed last, beside
  Link where it reads most naturally, Image was already hidden behind "More actions" at 900px —
  which does not fix "adding an image is buried" so much as move it. Fourth is visible wherever
  four actions fit, and reads as a group: emphasis, structure, insert.

  Measured, so the limit is stated rather than implied: at **900px** the bar shows eight
  actions and Image is on it; at **460px** it shows three, and Image collapses into "More
  actions" like everything after Heading. A narrow editor still wants a `FileDropZone` beside
  it — appending to the end of the document is the right trade when the alternative is a
  control nobody can reach.

  Existing toolbars gain one item in the middle of the row rather than at the end. Nothing
  moves for a consumer that does not pass `onUploadImage`.

## 3.26.0

### Minor Changes

- 71ec7a0: Allow Board cards to append consumer actions to their existing menu.

## 3.25.0

### Minor Changes

- 5c044d2: Detect replaced static-SPA deployments with no-cache build markers and an SSE reconnect signal. `useDeploymentUpdate` exposes a safe user-controlled reload action.

## 3.24.0

### Minor Changes

- f1d3384: `Board`'s move handle now wears the gesture that can actually succeed.

  `moveIcon` applies **while the lanes are side by side**. Once the board collapses to one
  lane and a segmented control there is nothing on screen to drop onto, so the handle says
  **Move** again — the word that reads as a button, opening the same menu of the other lanes.
  An app that passes no `moveIcon` is unchanged.

  Both affordances are in the DOM and CSS picks between them, so there is no `ResizeObserver`
  and the first paint is right. Both are `aria-hidden` and the handle's whole accessible name
  is a `VisuallyHidden` sentence beside them, so the name is identical at every width and one
  `getByRole` query drives both layouts.

  The board's own container is now **named `board`**, which is what lets a card query past the
  lane it sits in. Naming it changes nothing else: a named container still answers the
  unnamed `cq-lg:` queries the lanes and the segmented control already use.

  See
  [the decision](https://github.com/Sawtaytoes/charcuterie/blob/master/docs/decisions/2026-08-27-the-move-handle-wears-the-gesture-that-can-succeed.md).

- bc4555f: `Nav` — one navigation component, and `NavBar` is deprecated

  `Nav` takes the app's destinations and the current address, and draws them in one of five
  layouts: `bar` (a header row), `rail`, `railIcons` (collapsed to glyphs), `bottom` (a
  Narrow-View strip) and `menu` (a panel behind a control the app supplies). `useNavLayout`
  owns the rail's width rule — `rail` at `64rem`, `railIcons` at `48rem`, `menu` below — plus
  the manual override and where the override is remembered.

  **`NavBar` is `@deprecated` and is removed in the next major.** It is now a thin adapter over
  `Nav` and keeps every behaviour it shipped with, under the same prop names: the measured
  whole-row fold, `menuAlign`, `menuIcon`, `menuLabel`, `menuPlacement` and `size`. The
  migration is one line, because `bar` is `Nav`'s default layout:

  ```tsx
  -(<NavBar currentHref={pathname} items={DESTINATIONS} label="Main" />) +
  <Nav activeHref={pathname} items={DESTINATIONS} label="Main" />;
  ```

  `currentHref` becomes `activeHref`. Nothing else changes.

  **One behaviour does change, and it is a fix.** `NavBar` asked its current-path question once
  per item, so a bar holding both `/settings` and `/settings/labels` marked **both** of them
  `aria-current="page"` while the reader was on the deeper one — against its own decision
  record, which says a nav with two current items has stopped saying anything. There was no
  test for the case. `resolveActiveKey` now takes the deepest match, by path rather than by
  array position, so the order a product lists its destinations in never decides which one
  lights up. An app relying on the parent also lighting up was relying on a defect.

  `bar` keeps `NavBar`'s measured fold rather than a breakpoint: it reads the width its links
  actually have, so a longer label, a tenth destination, a `data-density="kiosk"` or a reader
  at 175% zoom each move the fold on their own. It folds **whole**, because a nav's order is
  the shape of the product and half of it behind a button is a rule no reader can learn.

  Every item is a real `<a href>` through the injected `RouterLinkProvider`, in the bar and in
  the panel — never a `<button onClick={navigate}>`, which is identical in a screenshot and
  loses middle-click, ctrl-click, "open in a new tab", the status bar and "copy link address".
  An `isExternal` item is a plain anchor with `target="_blank"` and `rel="noopener noreferrer"`,
  and is never current.

  `icon` is optional on `NavItem` and **required** on `NavRailItem`: a `bar` never takes the
  label away, but `railIcons` does, so an item with no glyph is a blank square that still
  navigates. `items` is deliberately not discriminated on `layout` — the main call site passes
  `layout={navLayout.layout}` from `useNavLayout`, which is a variable and not a literal.

  `layout="menu"` and the folded `bar`'s panel are both a `Popover` rather than a `Menu`,
  because a `Menu`'s items are `onSelect` callbacks on `<button>`s. That is right for undo,
  redo and a scheme cycle, and wrong for a destination.

## 3.23.0

### Minor Changes

- 08165e8: `ReorderList` — a list put in a different order, written once instead of four times

  A vertical list whose rows move by two buttons or by dragging a handle.

  The shape existed four times before this component did. Docket wrote it twice — a subtask
  checklist on HTML5 `draggable`, and a phase queue with the buttons and no drag at all — and
  `Board` wrote it once, properly, on Pointer Events. Four implementations of one behaviour is
  the case the fleet's build-it-here rule exists for, and the HTML5 one is not merely a
  duplicate: `draggable="true"` **does not fire on touch at all**, so that checklist cannot be
  reordered on the tablet its owner reads it on.

  So this does not fork the geometry. It **calls** `useBoardDrag` with a single registered
  lane and the item selector pointed at its own rows, the way `VirtualizedGrid` calls
  `useAdaptiveColumns`. The snapshot, the movement threshold, the pointer capture and
  `toSettledIndex` exist once in this package, and a fix to any of them reaches the board and
  the list together.

  `useBoardDrag` gains one optional `itemSelector`, defaulting to the board's own
  `[data-board-card]`, so `Board` behaves exactly as it did.

  The two move buttons are the PRIMARY path and the drag is the enhancement, per WCAG 2.5.7
  and per the board's own decision — `renderItem` receives `moveBy`, `isFirst` and `isLast`
  before it receives `gripProps`, and a host that draws no handle at all is supported. A
  one-row list gets an empty `gripProps`, so no host can leave a dead handle on it by
  forgetting to check, which is the part every hand-rolled copy did forget.

  `elementRef` merges a host's own ref with the one the drag measures rows off, because a
  consumer animating the same element must not have to fight the component for it.

  It renders no row, no handle, no buttons and no glyph. That is what lets one component serve
  a checklist, a queue and a card list whose CSS grids have nothing in common.

  Every commit writes the destination **position** into a named `role="status"` region —
  "Moved Sand the cut edge to position 2 of 5" — because "moved" leaves a screen-reader user
  unable to tell the top of a list from the bottom of thirty.

  No new dependency. The board priced four drag-and-drop libraries at 7–32 KB gzipped and took
  none of them; this adds nothing to that arithmetic.

## 3.22.0

### Minor Changes

- 3342cbc: `DropRail` — every move destination at once, brought to the pointer

  `Board` moves a card with a `Menu` on the card, and at three or four lanes that is the
  right control. It stops being the right control at the size the fleet's real lists reach:
  Docket's Backlog draws 34 project groups down one page, of which about four fit on a
  display. Dragging from the first to the thirty-fourth means holding a pointer down while
  the page scrolls, and a menu of 34 items is a scrolling list inside a popup — the same
  problem in a smaller box.

  `DropRail` pins every destination to the top for the length of a move, so nothing is off
  screen and every target is the same short distance away. It is a `listbox` that three
  things drive — pointer, tap, and the arrow keys — all committing through one `onPick`. It
  reads `event.buttons` to tell a drag from a tap, so a host says only whether a move is in
  flight.

  It takes **no drag-and-drop dependency**, holding the line the
  [board's decision](../docs/decisions/2026-08-19-the-board-owns-the-move-and-takes-no-drag-and-drop-dependency.md)
  drew: a chip is a box under the pointer, so `elementFromPoint` answers the only geometric
  question a rail has. No snapshot, no collision strategy, no sortable transform.

  `Board` is unchanged — its `Menu` remains correct for a board.

- 4b93f40: Add `NavBar` — the app's destinations across the top of a header, folding into one menu
  button when the row stops fitting.

  It folds **whole**: every destination is in the bar, or every destination is in the menu.
  `Toolbar` collapses progressively because its items are ranked; a nav's order is the shape
  of the product, so half of it behind a button is a rule no reader can learn.

  Every row stays a real `<a href>`, in the bar and in the menu. A `ToolbarAction` is
  `{ label, onSelect }` and a collapsed one becomes a `MenuItem` of the same shape, so a nav
  folded into a `Toolbar` would be a row of `<button>`s below a certain width — no new tab,
  no status bar, nothing to copy, and identical in a screenshot.

  The fold is measured rather than breakpointed: it reuses `Toolbar`'s `useToolbarOverflow`,
  so there is no `collapseAt` and no media query, and a longer label or a reader at 175% zoom
  moves the fold on its own. `menuAlign="end"` puts the folded trigger beside the header's own actions instead of
  hugging the wordmark; it reaches only the folded row, so the links' own position stays out
  of the API. `getIsCurrentHref` is exported alongside it — a parent path is
  current for its children, `/` is exact, and the query string is not part of the answer.

## 3.21.0

### Minor Changes

- f55433d: `BoardItem` takes an `accentEdge`, so a board card can carry an identity colour that follows its corner.

  `accentIntent` draws a `w-1` pill inside the card — a straight rectangle beside a rounded box, and an intent is a claim about a state (`danger` says what happens if you press the thing). A project, a repo or a source is an identity instead, and it wants the corner.

  `accentEdge` is `Card`'s own treatment on the card's own box: the same pseudo-element, taking `border-radius: inherit`. It is correct in both shapes a board card has without being told which one it is in — a straight stripe down a row below `cq-lg`, and a wrapped bar once the row becomes a card.

  The two arms are mutually exclusive by type. Both paint a leading bar in the same place, and a card wearing two of them is a card whose leading edge means two things. Either arm pairs with `accentLabel`, which is the only channel a screen reader has.

## 3.20.0

### Minor Changes

- 9f7313e: `BoardItem.titleContent` — a board card's title can be a `ReactNode`

  `title` stays a required plain string and stays the name every control on the card is
  announced by; `titleContent` is what gets drawn, inside the card's own clamping box, so a
  rich title still truncates the way every other card does.

  It exists so a board card's title can be a `MarkdownLine`. `titleContent` is typed as a
  union against `href` and `onSelect` rather than as a third loose optional, because the two
  halves genuinely cannot coexist: `href` wraps the title in a `TextLink` and `onSelect` wraps
  it in a `<button>`, so a `titleContent` carrying its own anchor would be an anchor inside an
  anchor (silently un-nested by the parser, dropping the rest of the card's link) or an anchor
  inside a button (invalid, and unreachable by keyboard). Both look completely correct on
  screen. A caller that needs a rich title takes the navigation with it.

  Nothing here is breaking. A `BoardItem` with no `titleContent` renders exactly the markup it
  did before.

- 9f7313e: `MarkdownLine` gains `isInsideLink` — draw the marks, emit no anchor

  The third and last answer to _who owns the link here_: `href` says this component does,
  neither says the markdown links do, and `isInsideLink` says nobody.

  It exists because a whole-card link is a real and common shape — Docket's triage cards wrap
  the title _and_ the body, so middle-click opens the proposal — and inside one, an anchor of
  any kind is an anchor inside an anchor. The trap has teeth even where no author ever typed a
  link: a **bare URL autolinks**, so a captured note whose title ends in `https://…` would nest
  one without anybody writing `[]()`.

  A markdown link's text still renders with its marks. It simply does not navigate on its own,
  and it is not painted as a link either — a word painted as a link that cannot be followed is
  worse than plain text.

- 9f7313e: `MarkdownLine` — one line of markdown, drawn with its inline marks and nothing else

  For the strings that are a **name** rather than a document: a card title, a lane heading, a
  table cell, a breadcrumb. Bold, italic, code, strikethrough and links render; a `#`, a `- `,
  a `>` and a table pipe are literal characters, and a newline collapses to a space. Docket's
  task titles are the first consumer — a grid of names set in one flat weight is a wall, and
  the parts that tell two cards apart are exactly the parts markdown would have marked.

  `toInlineMarkdownRuns` and `toPlainMarkdownText` ship beside it. The second is what every
  `aria-label`, `title` attribute and `document.title` naming one of these lines should call:
  it is the same parse the component renders from, so it cannot drift the way a second
  "strip the markdown" regex does.

  `href` is the load-bearing prop. A card title is usually a link to the card and may also
  _contain_ one — and an anchor inside an anchor is invalid HTML, so the browser closes the
  outer one and the text after the inner link silently stops opening the card. Given `href`,
  the component emits **siblings**: plain runs anchored to `href`, markdown links anchored to
  their own destination, routed through `RouterLinkProvider` when the destination is the
  router's and opened in a new tab when it is not.

  It is a second markdown parser in this package, which is worth being nervous about — two
  parsers are two answers to "what does this markdown mean". `MarkdownView` was not reusable
  here: a CodeMirror state, a syntax tree and a decoration set per card is an absurd price for
  forty characters, and the whole CodeMirror stack is an optional peer the main entry may not
  reach. Three things keep the two honest instead: this one is inline-only, so there is no
  block level to disagree about; the flanking rules are CommonMark's rather than a convenient
  approximation, which is what keeps `ingest_the_files.sh` a file name; and both surfaces call
  the **same** URL guard.

  `safeUrls.ts` therefore moved up out of `markdownEditorCodeMirror/` into the shared source
  root. Two surfaces taking a URL out of a document and putting it in an `href` is one
  allowlist, not two. It is still exported from
  `@charcuterie/ui/markdown-editor-codemirror`, unchanged.

  **One rename, and it has no consumers.** `MarkdownLine` was already the name of a _type_ —
  `MarkdownEditor`'s painted-layer view of one line of a document — and a barrel cannot export
  one name as both a type and a value. That type is now `MarkdownEditorLine`, and
  `MarkdownLineKind` is `MarkdownEditorLineKind`. Both were checked across every repo in the
  fleet before the rename: nothing outside this package has ever imported either, which is why
  this is a minor rather than a major.

## 3.19.2

### Patch Changes

- 59de539: `Combobox`: a windowed list reopens where the new element is, not where the old one was.

  Scroll a virtualized list, close it, open it again, and the panel came back with a blank
  band down the top and the rows from the _previous_ scroll position stranded below it.

  `Combobox` stays mounted while the list element is created and destroyed on every open, so
  one `useVirtualizer` instance outlives many scroll elements. Its offset does not come back
  with them: the fresh element is at 0 while the instance still believes it is 500px down, so
  it renders the window for a position nothing is at.

  Nothing corrects that on its own, and the reason is worth knowing before writing another
  virtualized panel. `observeOffset` attaches a `scroll` listener and **never reads the
  element it just attached to** — the offset only ever updates from an event. A replaced
  element sitting at 0 raises no event, so the stale belief survives. `scrollToOffset(0)`
  does not help either: it asks for a position the element already holds, which also raises
  no event.

  So the panel dispatches a `scroll` on the list when it attaches, which is the one input the
  virtualizer acts on. It is keyed on the element arriving rather than on `isVisible`, because
  floating-ui's `FloatingPortal` renders nothing until its portal node exists — an effect
  keyed on the open flag runs a render too early, while the ref is still null.

  Introduced by the `itemSize` change (#176), not by the open-seed work: the version before it
  recovered, and so did the one after the seed landed.

## 3.19.1

### Patch Changes

- 2c9b307: `MarkdownEditorCodeMirror`: a visible caret, and the whole frame takes a click

  Two ways the live-preview editor did not behave like the `<textarea>` it replaced, both
  reported from Docket's comment box in dark mode.

  **The caret was black.** CodeMirror sets `caret-color` per light/dark class, and those
  classes track whether a _CodeMirror theme_ declared `dark: true` — not what scheme the
  page is painted in. Charcuterie has one theme for both schemes because every colour in it
  is a token, so the editor is always `cm-light` and the caret was always `black`: invisible
  on `surface-base`. It is now `var(--color-content-primary)`, the same token as the text,
  so it follows the scheme by construction.

  **The bottom of the box focused nothing.** `.cm-content` is the `contenteditable`, and the
  frame's `min-height` never reached it: a two-line document inside an 8rem frame left most
  of the box as the host `<div>`. The height is now handed down the stack — the editor
  stretches in a flex column, the scroller stretches inside it, and the content stretches
  inside that — so every pixel of the frame is the text field. A document taller than the
  frame still grows it rather than scrolling inside it.

## 3.19.0

### Minor Changes

- 3ff353f: `Menu`, `Listbox` and `Combobox` take an `itemSize`, and a panel row is sized by the same
  tokens as a `Button`.

  Panel rows were a hardcoded `px-2 py-1.5 text-sm` — a size no control in the library
  shares — so an option was always visibly the smaller thing beside the control that opened
  it. They now read one shared map over `--control-height-*`, `--control-padding-inline-*`
  and `--control-gap-*`, through an `itemSize` prop taking the same `sm` / `md` / `lg` a
  `Button` takes. It is a `min-h-` rather than an `h-`, so a rich option with a second line
  or a trailing `Badge` still grows past the floor.

  **Two visual defaults change.** `Menu` defaults to `lg` (2.75rem, 44px at `comfortable`
  density) — a menu item is a pointer target before it is a list row. `Listbox` and
  `Combobox` default to `md` (2.25rem), the height their trigger already takes. Pass
  `itemSize="sm"` for the previous rows.

  A `Combobox`'s `itemSize` drives its **search field as well as** its options: two sizes
  inside one panel was the defect. The row's hand-picked `px-3` is retired for the list's own
  `p-1`, so the caret and the option labels cannot drift apart again.

  A window shorter than 40rem steps every panel row down one size, and one shorter than 30rem
  takes it to `sm`. `Menu`'s panel is now also clamped to the space the viewport left it and
  scrolls inside that — it had no clamp at all before, which was survivable at a 32px row and
  is not at 44px.

  A `Menu`'s panel is also clamped to the viewport's **width**. A portalled panel is
  `position: fixed`, so its shrink-to-fit width stopped at the window rather than at the
  space `shift` left it — a long label produced a panel exactly as wide as a 390px viewport
  at `left: 8`, with 8px of itself off the right edge. Pre-existing and size-independent, but
  a `lg` row's larger type is what makes a real label reach it.

  `MenuAction`'s hover tint moves to `intent-neutral-surface-hover` and loses its base
  `bg-transparent`, the correction already applied to `ListboxOption` and `ComboboxOption`.

## 3.18.0

### Minor Changes

- a2746d0: `MarkdownView` takes `resolveUrl` — re-point a link before it becomes an `href`.

  A **relative** path in a fetched or imported document has no meaning to the browser: it
  resolves against the page the reader is on, which is the consuming app, and lands on
  nothing.

  ```md
  The rule is in [`2026-08-03-listbox-and-combobox`](../../charcuterie/docs/decisions/….md)
  ```

  Only the app knows what that path means. `resolveUrl` is how it says so:

  ```tsx
  <MarkdownView
    label="Instructions"
    resolveUrl={(url) => toAppUrl(url)} // or undefined to leave it alone
    value={task.description}
  />
  ```

  Three properties worth stating, because each one is a decision rather than an oversight:

  - **The scheme guard runs first.** A URL that `safeUrls.ts` refused is not a link by the
    time this would be called, so `javascript:` never reaches the consumer and cannot be
    resurrected by one. What comes _back_ is the app's own string and is used as given.
  - **Links only.** An image's `src` is not offered. An app that maps a document path to a
    page URL would turn a working image into a broken one, and the `src` is the one URL
    here that has to stay fetchable.
  - **Read through a ref.** A resolver written inline in a render is a new function every
    time; rebuilding the view on it would throw away the reader's scroll position.

  Under it, `livePreviewOptions` carries the same `resolveUrl`, applied where a link's URL
  is pushed into a range — so the anchor's `href`, the editor's click target and a link
  inside a table cell all get one answer without any of them knowing it exists.

### Patch Changes

- Updated dependencies [f945328]
  - @charcuterie/logic@2.3.0

## 3.17.1

### Patch Changes

- be69d9c: `Combobox`: the open seed runs on **every** open, not only the first.

  Reported against Docket, on the patch that was meant to have fixed this: _"if I close the
  combobox and open it again, it's back to the top again, not the selected item."_

  The seed hung its scroll off `activeIndex` changing. That works once. Reopen the same
  picker without choosing anything and `activeIndex` still holds the index the _last_ open
  seeded, so setting it again is a no-op — React re-renders nothing, and the effect that
  would have scrolled never runs. First open correct, every reopen at the top of the list.

  The outstanding scroll is now a piece of **state, replaced with a fresh object on every
  open**, so it cannot collapse into a no-op and the scroll no longer depends on the
  highlight having moved. It also stops the two scrolls fighting: the seed's centred scroll
  is the only one allowed to run until it lands, where before an arrow move's
  `block: "nearest"` could settle the list somewhere the seed then had to undo.

  One behaviour change worth naming: the seed now always yields a frame before it scrolls.
  Two separate things are missing on the opening commit and each drops the scroll silently
  — the panel has no height cap yet, so the list stands at full height with nothing to
  move, and the virtualizer measures its scroll element in an effect of its own, so
  `scrollToIndex` has nothing to measure against. One frame settles both, and the wait
  after that is still bounded.

  Two tests, and only one of them fails on the previous release: reopening a plain DOM list
  (the reported bug) and reopening a windowed one (which already worked, and now guards the
  restructure).

## 3.17.0

### Minor Changes

- 6b0a1c4: `MarkdownEditorIcons` takes an `overflow` glyph, and both markdown editors pass it to the
  toolbar's overflow trigger.

  The bar already took nine icons and defaulted to nine word buttons, because the library
  ships none. What it had no prop for was the tenth control — the bar's **own** "More
  actions" trigger — so an app that passed the nine got nine glyphs and then two words at the
  end of the row, at exactly the width where the row is tight enough to have collapsed.

  `overflow` is in the same bag rather than a separate `overflowIcon` prop so that the icon
  set is one object an app defines once and spreads into both editors.

## 3.16.0

### Minor Changes

- 13431cd: `RadioGroup` draws choice tiles: `itemShape="tile"`, plus `hint` and `icon` on an item

  A bordered card carrying a name, a line of help and a selected surface, laid out in a grid
  that gains columns with its **container**. The control does not change — same `radiogroup`
  of `radio`s, same roving tab stop, same selection-follows-focus, same `isReadOnly` — so it
  is a prop and not a third component. `minTileInlineSize` (CSS px, default 200) is the grid's
  floor.

  Four apps in the fleet had each hand-painted this shape, ten instances between them, and not
  one carried `aria-checked`: every one was a bare `<button>` or `<a>` whose selection was
  visible only as colour. Eight of the ten put a second line under the name, which is also why
  none of them reached for `RadioGroup` — a plain-text `label` could not express it. `hint`
  renders on a row as readily as on a tile.

  Nothing here is breaking. `itemShape` defaults to `row`, and an item with no `hint` and no
  `icon` renders exactly the markup it did before.

### Patch Changes

- f3ef10c: `Combobox`: the open seed's scroll now waits for a panel it can actually scroll.

  Completes the previous patch, which highlighted the chosen option correctly and still
  left it off screen in a real app — a fix that was half-landed, and worth naming as such.

  `useAnchoredOverlay` caps the panel's height by writing `style.maxHeight` straight onto
  the floating element inside floating-ui's `size` middleware. That is deliberate and
  documented: a `setState` in `apply` would be a render loop, and keeping the value out of
  the `floatingStyles` React manages is what stops a keystroke wiping it. The cost lands on
  anything that wants to scroll the panel on open. The write arrives a frame after the
  seed, announces itself with no re-render, and until it does the list stands at its **full
  content height with nothing to scroll** — so the centring is dropped without a trace.

  The seed now holds until the list is genuinely scrollable, retrying for a few frames and
  then giving up, so a list that really does fit its panel cannot spin.

  The gap was in the tests as much as the code: the story asserted the _highlight_ and set
  a static `max-h-48`, which made the list scrollable on first layout and removed the very
  condition the bug needs. It is 62 options under floating-ui's own cap now — the shape an
  app picker actually has — and there is a test that asserts the chosen row's rectangle
  lies inside the list's, which is the thing a user can see.

## 3.15.0

### Minor Changes

- 38e1884: `Stepper` carries each step's key into the DOM as `data-flip-key`

  React's `key` is invisible to the DOM, so a caller who re-orders `steps` had no way to
  say which `<li>` is which. `useFlipList` matches items on exactly this attribute, so
  without it a re-ordered stepper fell back to pairing items by position, measured a delta
  of zero for every one, and animated nothing.

  Emitted always rather than behind a prop — a data attribute on a list item costs nothing
  when nobody reads it, and making it opt-in would mean every consumer rediscovering why
  their re-order does not animate.

## 3.14.4

### Patch Changes

- 2ba445c: `Combobox` opens on the chosen option, not the top of the list.

  `Listbox` has always followed the APG rule — _"a reopened one resumes on the current
  value rather than the top"_, in its own words. `Combobox` seeded its highlight at index
  0 instead, so a picker with a value set opened on the head of its list with the chosen
  row scrolled out of sight. Two costs, and the report named both: correcting a misclick
  meant scrolling the list again to find the value you had just set, and a panel that
  shows no trace of your choice reads as though nothing were chosen at all.

  Opening now lands on the chosen row, **centred** rather than merely in view — `nearest`
  would park it against the panel's bottom edge with nothing after it, so the neighbours
  the list was reopened to reach would still be off screen.

  Three things deliberately did **not** change:

  - **Typing still reseeds to the top match.** A live query owns the highlight; the seed
    only runs while the query is empty.
  - **A chosen value that has not loaded yet keeps waiting.** A picker that fetches its
    options when it opens holds at the top and seeds when the rows arrive.
  - **Attached-input mode is unaffected** — the consumer owns the value there, so there
    is nothing to seed.

  Also fixed, and found by the a11y gate while proving the above: in a **windowed** list
  `aria-activedescendant` could name a row outside the rendered window — an idref a
  screen reader cannot resolve, and an `aria-valid-attr-value` failure. The virtualizer
  moves its window a tick after the scroll offset changes, so the reference now waits one
  frame for its row instead of dangling. The highlight and every commit still run off the
  resolved index, so only the announcement waits, never the behaviour.

## 3.14.3

### Patch Changes

- Updated dependencies [966d328]
  - @charcuterie/logic@2.2.0

## 3.14.2

### Patch Changes

- c2c01d1: Live preview: prose leading, and a code span that does not shout.

  Two numbers, both wrong for a document of wrapped paragraphs:

  - **`line-height` was CodeMirror's base `1.4`.** That is right for the thing the base
    theme was written for — a file of short lines you scan down — and too tight for prose
    read across a full measure. It is `1.6` now, on `.cm-content`, which is the same
    number Docket's own body copy has used since it shipped.
  - **A code span was drawn at the same `font-size` as the prose around it.** A monospace
    face at an equal `px` size reads _larger_: fixed advance width, taller x-height. In an
    agent-written description, where a third of the nouns are file names in backticks,
    that turns the document into a wall of emphasis nobody asked for. `0.9em` now, so a
    code span inside a heading stays proportional to the heading.

  Both apply to `MarkdownView` and to `MarkdownEditorCodeMirror` — one theme, one
  document, and the read and write views of the same text must not reflow differently.

  Reported against the consuming app: _"the text is still unreadable"_, on a task whose
  instructions had been rendering at 17px Outfit with 1.4 leading and full-size
  `Victor Mono` code spans throughout.

## 3.14.1

### Patch Changes

- 0f26546: Fix the crash that dropped a **whole markdown document** to raw source when any link's
  text carried inline markup — `` [`file.md`](path) ``, `[**bold**](path)`,
  `[*thin*](path)`, `[~~struck~~](path)` and every combination of them.

  The range walk read a link's closing `]` as the node immediately after the opening `[`.
  That node is the closing bracket only while the link text is plain prose, because plain
  prose gets no node of its own. Any inline construct becomes that node instead, so the
  link text measured `[` to the construct's own start — a **zero-length** range.
  CodeMirror refuses an empty mark decoration (`Mark decorations may not be empty`), and
  its answer to a view plugin that throws is to destroy it. Destroying it takes every
  decoration in the file, so one link in one bullet stopped the entire document rendering:
  headings, tables, task boxes and all.

  Link text that began with plain prose failed more quietly and just as wrongly.
  `[a *b*](path)` marked `a ` as the link, then concealed `*b*](path)` — because the
  concealment run starts where that bracket is thought to be.

  The closing bracket is now found as the first `LinkMark` **child** after the opener,
  which is correct for every nesting CommonMark allows, including a nested image
  (`[![alt](a.png)](url)`) whose own brackets belong to the image rather than the link.
  The link-text mark is skipped only for `[](url)`, which genuinely has no text.

  The same mistake made an image's `alt` come out empty whenever the alt text held inline
  markup, without ever throwing, because an image's replace range covers its whole
  construct and is never empty. `` ![`code` shot](a.png) `` now reports `code shot` — the
  plain-text rendering CommonMark specifies — instead of `""`.

  **Live preview also fails soft now.** A malformed range is skipped rather than pushed,
  and a throw while building decorations costs the current frame instead of the plugin. A
  destroyed plugin never comes back for the life of the editor, so the surface stayed
  broken until it was remounted; an empty frame repaints on the next update. One bad
  construct degrades itself, never the page.

  Supersedes #158, which found the same root cause independently. Its explicit
  closing-bracket check and its `MarkdownView` documentation section are carried over here.
  It asserted an image's `alt` keeps its markup characters (`"**a** screenshot"`); this
  renders it as plain text instead, because `alt` is read aloud and a screen reader
  pronounces the asterisks.

## 3.14.0

### Minor Changes

- 8bc6efb: Add `MarkdownView` — rendered markdown with no toolbar in the DOM — and stop both markdown
  surfaces from turning a `javascript:` URL into a working link.

  ```tsx
  import { MarkdownView } from "@charcuterie/ui/markdown-editor-codemirror";

  <MarkdownView label="README.md at 9f3c1ab" value={markdown} />;
  ```

  `isReadOnly` on either editor means _an editor you cannot type in_: the nine formatting
  buttons stay in the DOM, in the accessibility tree, drawn disabled above a document nobody
  is editing. That is right for a locked form field and wrong for reading a file, and the
  consuming app's workaround was a CSS rule keyed on `role="toolbar"`. `MarkdownView` has no
  code path that can render one — `queryAllByRole("toolbar")` and `queryAllByRole("button")`
  both come back empty, and so does `"menu"`, which is what the toolbar collapses into at
  narrow widths and what `display: none` left behind.

  It lives in the **same subpath** as `MarkdownEditorCodeMirror` and shares
  `livePreviewRanges.ts` and the theme with it, so the two render one document identically
  because they are the same code rather than two implementations that agree today.

  What differs from the editor, and each difference follows from there being no caret:

  - **`value`, controlled.** Fetch a file at a different commit hash, pass the new string.
    No `key`, no remount — the editors need one only to protect an undo history a view does
    not have.
  - **`role="article"`, not `role="textbox"`.** A screen reader entering a textbox switches
    to forms mode and reads the contents as one flat string. Headings carry `role="heading"`
    and an `aria-level` so the H key steps between sections.
  - **Links are real `<a href>`** — in the tab order, activated by Enter, `rel="noopener
noreferrer"`. An anchor inside a `contenteditable` competes with the caret for its line,
    which is why the editor paints a span instead. The document itself is not a tab stop.
  - **Task checkboxes are inert unless you pass `onToggleTask`**, which hands back the whole
    next markdown document exactly like the editors' `onChange`. Same shape as
    `onUploadImage`: omit the handler and the capability is not offered. A wide table's
    scroll box gains `tabindex="0"`, which the editor got free from being editable.

  **A security fix, and it lands on both editors as well as the view.** A URL taken from the
  document was used as a URL with no check, so `[click](javascript:…)` concealed its markup,
  painted as a link, and ran in the page's origin on click; `![](…)` wrote an `src` verbatim.
  Every URL now crosses an allowlist that normalises the way a browser does — links take
  `http`, `https`, `mailto` and `tel`, images take `http`, `https` and `data:image/*`. A
  rejected link is left as source rather than repainted as a word that silently refuses to
  work. Remote images gain `referrerpolicy="no-referrer"`. Raw HTML in the source needed no
  fix and got none: there is no `innerHTML` in this subpath, so a `<script>` was already
  drawn as characters.

  `livePreview()` now takes an options object (`hasDocumentSemantics`,
  `isTaskListInteractive`), and `livePreviewOptions`, `toSafeLinkUrl` and `toSafeImageUrl`
  are exported. `livePreview()` with no arguments behaves exactly as before.

## 3.13.0

### Minor Changes

- eb01ac3: Add `Avatar`, and let a `BoardLane` heading be a link.

  `Avatar` is a person as a coloured chip — a glyph or an initial on the categorical scale,
  with the name in `aria-label` and `title` and never printed as visible text. Unassigned
  renders `null` rather than a grey placeholder. The colour comes from `getCategoricalIndex`
  when no `categorical` is passed, so the same person is the same colour on every machine
  and every reload; pass `categoricalKey` with the user's id so a rename does not repaint
  them. `imageUrl` falls back to the initials when it is absent or fails to load. The circle
  is 1.9 x its own type size, so it moves with the density axis instead of clipping at one
  end of it.

  `BoardLane.href` makes a column title navigate. It is a link **inside** the heading, so
  the heading keeps its level, its id and its role as the lane group's name. `label` stays a
  `string` and every existing consumer is unaffected — a lane with no `href` renders exactly
  what it rendered before. A consumer that was putting a link in `BoardLane.actions` as a
  stopgap can take it out.

## 3.12.0

### Minor Changes

- 4bf405a: `CopyButton` — a button that puts a string on the clipboard and says so.

  Four repos spell this by hand and no two agree on the failure: mux-magic's YAML dialog flips
  its own label on a `setTimeout` and still says `Copied!` when nothing was copied, spoolbuddy
  carries a 15-line `copyToClipboard` inline, bambuddy copies a download link from two menus,
  and mail-sifter's verification-code banner marks the mail done on the press.

  The confirmation is the button rather than a toast, the labels are words (`Copy` → `Copied`
  → `Copy failed`) because this library ships no icons and a colour is not a message, the
  outcome is also written into a `role="status"` region, and `onCopy(isCopied, value)` tells
  the caller what actually happened. `copyText` is exported and injectable: it tries
  `navigator.clipboard`, falls back to `execCommand` for an insecure context, and never
  throws.

## 3.11.0

### Minor Changes

- 3d31590: `Card` takes an `accentEdge` — a coloured bar down the leading edge that follows the card's
  own corners.

  Three apps had grown this shape independently and all three drew it as a straight border
  beside a rounded box, so the bar ran past the curve and stopped square while the card was
  round. A border is painted on the border box; it cannot follow a corner. The treatment here
  is a pseudo-element that takes `border-radius: inherit`, so it reads the radius off whatever
  card it is on.

  ```tsx
  <Card accentEdge={{ categorical: 3 }}>…</Card>   // a colour a user picked
  <Card accentEdge={{ color: hue }}>…</Card>       // one the app computed
  ```

  Two arms because the fleet has two answers: Docket picks from the ten-wide contrast-audited
  categorical family, while Folio and mail-sifter hash a name into a hue so a repo added
  tomorrow already has a colour and nobody maintains a palette — 360 answers, not ten.

## 3.10.0

### Minor Changes

- 0aa9fbd: **`BadgeButton` — a `Badge` you can press, so a pill-shaped control stops being a hand-rolled `<button className="badge …">`.**

  QueuePilot has six of them: per-entry setting tags, an Edit chip, two start-point chips, a group chip and a pool's Exclude chip. Each opens an editor or changes a value, so each has to be pressable — and `Badge` is a `<span>` with no way to become one, which left the app painting its own pill in unlayered CSS and the migration to Charcuterie stuck at six controls.

  A **sibling component**, exactly as `ButtonLink` is to `Button`, rather than an `asChild` prop or a `Badge` that turns into a `<button>` when it is handed an `onClick`. This library has no polymorphism pattern and has not needed one; and an element type that changes as a side effect of a handler fails silently — forget the handler and the control ships as a `<span>`, out of the tab order and invisible to `getByRole("button")`, with no error anywhere. `onClick` is required here instead, so a pill nobody can press is a `Badge` by construction.

  The paint is shared, not copied: `Badge` and `BadgeButton` both build their pill through the new `useBadgeShape`, and `BadgeButton.test.tsx` compares the two elements' **computed** styles in the browser. What the element adds is what the platform hangs off it — focus, the tab order, Enter and Space, native `:disabled`, form participation, and a role a screen reader announces as pressable.

  Two defaults: `type="button"`, because these chips sit inside forms and the platform's `submit` would make a start-point chip save the dialog; and `ghost` stays excluded, inherited from `Badge`, because a pill that paints nothing until hovered has no pill left.

## 3.9.0

### Minor Changes

- ed6c687: **`Slider` — a single-value range control, so the fleet stops choosing between a native `<input type="range">` and a hand-rolled one.**

  `ProgressBar` looks like the answer and is not: it is output, it takes no input, and `role="progressbar"` says so. A range input's thumb and track are UA pseudo-elements that the two engines disagree about, and Windows paints its own — the same reason `Select` is deprecated. This is `role="slider"` on a focusable `div`, the APG's own pattern, with every pixel ours.

  The role, the tab stop and the pointer target are all the **track**, not the thumb: on the thumb the widget is a 16px box, so a press on the bar does nothing and a Playwright bounding box is the handle.

  `onChange` fires per movement and `onChangeEnd` once on release, because the expensive consumer of a slider is rarely the paint — a seek scrubber calling the network from `onChange` sends one request per pointer sample and lands on the right offset last. During a drag the component paints from its own value, or a controlled slider committing only on `onChangeEnd` would pin the thumb under the finger at the old position.

  Keyboard: arrows by `step`, Page keys by `largeStep` (a tenth of the range by default), Home and End. `valueFormat` writes `aria-valuetext`, so a scrubber announces `21:14` rather than `1274`. `isReadOnly` is focusable and full contrast, distinct from `isDisabled`. The arithmetic is a tested pure module: steps anchor on `min` rather than zero, a snap never escapes the range, and `fromFraction` takes `isRtl` because `getBoundingClientRect()` is physical.

## 3.8.1

### Patch Changes

- Updated dependencies [79f0124]
  - @charcuterie/logic@2.1.0

## 3.8.0

### Minor Changes

- ad0a560: `VirtualizedGrid`: `AdaptiveGrid`'s layout with only the visible rows mounted

  **Minor.** A new component and one new exported constant. Nothing existing changes
  behaviour — `AdaptiveGrid` is untouched and still renders everything it is handed, which
  remains the right default.

  The prompting measurement, taken on QueuePilot's live Pending page at 1920x1080: 2,162
  items, 19,933 DOM nodes, 2,162 `<img>`, 4,371 `<button>`, 7.8 s to settle, ~43 fps while
  scrolling on a machine with no GPU to lose. Nothing about the page was wrong except how
  much of it existed at once.

  - **Columns are `useAdaptiveColumns`, not a second heuristic.** The identical
    height-first rule, with the identical two-box structure protecting it — an uncapped
    outer box is measured, an inner box carries the content cap. A windowed list and a flow
    list lay the same content out the same way; windowing is the whole of the difference.
  - **The window is padding, not absolute positioning.** There are no row elements. One
    real CSS grid holds the visible items as ordinary `<li>` children, and the thousands of
    rows above and below are `padding-block-start` and `padding-block-end`. The obvious
    build — a positioned wrapper per row — makes the `<ul>`'s children positioning devices
    rather than cards, so the structure a screen reader walks becomes a fiction maintained
    by ARIA roles. This way the grid keeps doing its own job: tracks on the inline axis,
    rows sized to their tallest item.
  - **Rows are measured without existing.** A CSS grid stretches every cell to its row's
    height, so measuring the leading cell measures the row. That is what lets tile heights
    vary — a two-line title, a wrapped pair of buttons, a badge only some items carry.
    `itemBlockSize` is an estimate that gets corrected rather than a commitment.
  - **`data-index` names the row and goes on every cell in it.** Putting it only on the
    measured cell is the tidier version that warns on every resize: the virtualizer keeps a
    `ResizeObserver` on whatever it measured and re-reads the attribute when that node
    changes size, so a cell that stops being the leading one is still observed with nothing
    left to resolve.
  - **`useWindowVirtualizer`, so the page scrolls.** The header leaves, the scrollbar is
    the browser's, `Ctrl+End` works. A component with its own `overflow: auto` well would
    trap the wheel and strand the page header above it. The cost is `scrollMargin`, measured
    in a layout effect on every commit — a filter row that grows a line moves the grid down
    the page and no prop of this component would report it.
  - **The true length reaches assistive technology.** `aria-setsize` on every cell carries
    the full count and `aria-posinset` its real position, so a reader announces "3 of 2,162"
    rather than "3 of 40".
  - **`DEFAULT_GRID_GAP_PX`** is exported from `@charcuterie/ui`, so a consumer measuring
    its own `itemBlockSize` off a running page can account for the row gap rather than
    rediscovering the number.

  Two costs have no fix at this layer and belong to the caller: the browser's `Ctrl+F` only
  searches what is mounted, and so does "select all". A page that needs either owes its
  users a search field of its own. `@tanstack/react-virtual` was already a dependency —
  `Combobox` has windowed its option list since it shipped — so this adds no new one.

## 3.7.0

### Minor Changes

- 883fb95: `Field`, `FieldGroup` and `Checkbox`: props instead of a `className`

  **Minor, not patch and not major.** Three additive props with no behaviour change for an
  existing call site — the widened types describe where the runtime already sent things — so
  nothing here is a fix, and nothing here is breaking. `yarn typecheck` passes across the
  workspace with the old call sites untouched.

  - **`FieldProps` and `FieldGroupProps` spread their rest props.** They were closed types, so
    the only prop that reached an element was `className` — the escape hatch the "configured
    by props, not a borrowed class" rule exists to close. `Field` clones its child, so its
    props are that **control's**: `name`, `placeholder`, `autoFocus`, `aria-*` and `ref`, next
    to the `id` that has landed there since the component shipped. `className` stays on the
    wrapping `<div>` and is the only exception. `FieldGroup` wraps, so its props are the
    **`<fieldset>`'s**: `id`, `hidden`, `ref`, and the element's own `disabled`, `form` and
    `name`.
  - **`FieldGroup` merges a caller's `aria-describedby`** with its description and error rather
    than replacing it, through `mergeSlotProps` — received first.
  - **`Checkbox` takes a `description`**, with `Field`'s semantics and `Field`'s typography.
    It renders outside the `<label>`, so the hint is announced with the control rather than
    swallowed into its accessible name. `className` moves to the new wrapping `<div>`, which is
    still the outermost element the component renders.
  - `mergeSlotProps` is generic in its received props, so a wrapping component keeps its own
    prop type on the way out.

## 3.6.0

### Minor Changes

- 734de2b: **`Stepper`** — an ordered sequence of steps, with what belongs to each one under it.

  Docket asked for it: its phases (_"these 3 cards have to be done in order"_) were a
  hand-rolled numbered rail with the connector drawn in a `::before`, plus a `ProgressBar`
  per phase for the count. Neither says which things go together, which is the whole
  question a sequence view exists to answer — so a step takes `content`.

  Four statuses, and `blocked` is deliberately not a worse `upcoming`: upcoming means its
  turn has not come, blocked means its turn HAS come and something is in the way. One is a
  thing to wait for and the other is a thing to go and fix.

  Status never reaches the screen as colour alone — a `VisuallyHidden` word beside the
  label, a filled marker behind finished work and an outlined one ahead of it. The marker is
  the ordinal and never a tick, because a `✓` the font lacks paints as an empty box in the
  one position where an empty box reads as an error.

  `orientation="horizontal"` is a request rather than a promise: it collapses to the vertical
  column below `cq-md`.

## 3.5.0

### Minor Changes

- 902741e: `MarkdownEditorCodeMirror` renders GFM tables.

  The live-preview surface drew every construct but one: a table stayed raw pipes. It is now a
  real `<table>` — column alignment from the delimiter row, and `**bold**`, `` `code` ``,
  links and images rendering inside the cells the same way they render in a paragraph.

  The caret is the way back into the markdown, as it is for a link or an image. Click a cell
  and the table stands down with the caret in that cell; Down from the line above enters at
  the top row, Up from below at the bottom. Raw mode is unchanged.

  Also: an escape (`\|`, `\*`) now conceals its backslash like any other marker, which is what
  made escaped pipes readable in a cell.

  Additive and behind the same optional subpath — no new dependency, and nothing changes for
  `MarkdownEditor` or for consumers that never import
  `@charcuterie/ui/markdown-editor-codemirror`.

## 3.4.1

### Patch Changes

- 2c9483d: Story titles now place each component in a grouped sidebar — `Components/Actions`,
  `Controls`, `Overlays`, `Layout`, `Data`, `Feedback`, with `VisuallyHidden` moving to
  `Utilities` beside `Scrollbar`. Three roots used to hold exactly one entry each while
  `Components` held forty-eight in one alphabetical column.

  `Select` moves back out of the `Deprecated/` root it briefly occupied and sits in
  `Components/Controls` with a `deprecated` badge, two rows from the `Picker` it should be
  converted to. Its `@deprecated` JSDoc is unchanged — the badge is a second signal, not a
  replacement.

  No component's rendering changes. Story **ids** do change with their titles, so a bookmarked
  `?path=/docs/components-<name>--docs` needs updating.

## 3.4.0

### Minor Changes

- 0f27eaf: `@charcuterie/ui/markdown-editor-codemirror` — Obsidian-style live preview, opt-in.

  `MarkdownEditorCodeMirror` conceals `**`, `#` and `[](…)` once the caret leaves them, scales
  headings for real, renders images in place, turns `- [ ]` into a clickable checkbox, and makes
  bare URLs links. A `Markdown source` switch turns all of it off and shows the markup.

  **The stored value is still markdown, byte for byte.** There is no document model and no
  serialiser — live preview is decorations _over_ the text, so concealing `**` hides two
  characters that are still in the document and still in `onChange`. That is the whole reason
  this is CodeMirror and not TipTap or Lexical, which invert the relationship and make markdown
  a lossy export.

  **Nothing changes for existing consumers.** `MarkdownEditor` — the `<textarea>` with a painted
  layer — is untouched, still adds zero runtime dependencies, and is still the barrel's export
  and the right default. Every `@codemirror/*` and `@lezer/*` package is an **optional peer**
  reachable only from the new subpath, so an app that does not import it resolves, installs and
  bundles none of it. Opting in costs ~176 KB gz; take it when the description field is a
  primary surface, not when it is one field on a form.

  Two improvements land in the shared command layer, so the `<textarea>` editor gets them too:

  - **Bare URLs autolink.** `markdownSpans.ts` emitted a `url` span only from `[text](url)`, so a
    pasted link tokenized as prose and painted as prose. It now paints as a URL — which also
    fixes a bug that predates it, where the stretch between two underscores in a URL rendered as
    emphasis.
  - **Pasting a URL over selected text wraps it** as `[selection](url)`, the way every other
    editor does. Deliberately strict — one absolute `http(s)` URL and nothing else — because
    mangling a literal paste is worse than not linkifying one.

## 3.3.0

### Minor Changes

- 6e5f896: **`Select` is deprecated.** Nothing new gets a native `<select>`; `Picker` is the drop-in
  (same `label` / `options` / `value` / `onChange`), `Listbox` when the trigger is not a
  button, `Combobox` when the list is long enough to want typing.

  The component still ships and still works — every export now carries `@deprecated`, so an
  existing call site keeps compiling while it converts. Removal is queued for the next major.

  The [2026-08-10 demotion](https://github.com/Sawtaytoes/charcuterie/blob/master/docs/decisions/2026-08-10-listbox-and-combobox-are-the-default-and-select-is-demoted.md)
  left four cases where native was still the right call — the mobile wheel picker, autofill,
  `:invalid`, and a form that posts with no JS. **The exception is closed**: none of them has
  ever applied to an app in this fleet, and an exception is the shape an agent optimises
  toward. A new native `Select` is a new decision record, not a call-site judgement.

  Also in this change: the Storybook entry moved from `Components/Select` to
  `Deprecated/Select`, its docs page leads with a before/after banner, and `Field`'s stories
  and prose demonstrate the slot with a `Picker` rather than a `Select`. `Listbox` has no
  `<optgroup>` equivalent, so a grouped picker is the one shape with no replacement — that is
  a change to `Listbox` if an app needs it.

## 3.2.0

### Minor Changes

- 62c30eb: `Dialog`, `Modal` and `OverlayPanel` take `initialFocus` — the element that gets the caret when the overlay opens.

  Without it the focus manager takes the first tabbable element, which on anything with chrome is the **Close button**: a dialog wrapping a form opens with the caret on "Close" and the first thing typed goes nowhere. A consumer could not fix that from outside, because focusing in its own effect races the manager and loses. Docket's capture dialog is the case that found it.

## 3.1.0

### Minor Changes

- da6879f: `Board` — lanes of cards, sized by their container, moved by keyboard or by pointer

  The library's first component whose own operation is a **write**. Three lanes with honest
  counts, priority bars, metadata chips, a per-card footer for a live run line, real empty
  states, and a `+ n more` overflow that tells the truth about what it is not painting.

  **Everything is a container query; there is no media query in it.** Two facts make window
  width useless here and they compound: a lane in a three-up board is ~500px on a maximised
  1600px window, and a browser at 175% zoom reports ~860 effective CSS pixels for a 1500px
  window. So two nested containers do the work — the board's own box decides whether the lanes
  are three-up or one-at-a-time behind a segmented control, and each **lane's** box decides
  whether a card is two lines, one line, or a card of its own. The `Responsive` story is three
  fixed widths inside one browser window that never moves, which is the only honest way to show
  it.

  **Moving a card takes no drag-and-drop dependency.** Every card carries one handle with two
  drivers: pressing it opens a `Menu` of the other lanes, dragging it moves the card directly,
  and both commit through the same `onMove`. The menu is the primary path rather than an
  accessible alternative — it is the only one that works from the keyboard, the only one a
  screen reader can drive, and the only one available in the Narrow View where the other lanes
  are not on screen to drop onto. The pointer half is Pointer Events (mouse, touch and pen in
  one code path) at **1.4 KB gzipped**, against 7.0 KB for the smallest library candidate and
  31.6 KB for the most popular one — measured, not estimated
  ([decision](https://github.com/Sawtaytoes/charcuterie/blob/master/docs/decisions/2026-08-19-the-board-owns-the-move-and-takes-no-drag-and-drop-dependency.md)).

  Every move is announced in a `role="status"` region naming the destination **and the position
  within it**, and `onMove`'s `toIndex` arrives already corrected for the card's own removal — so
  a consumer's handler is a splice out and a splice in with no arithmetic.

  ```tsx
  <Board
    headingLevel={2}
    label="Today"
    lanes={[
      { items: todo, key: "todo", label: "Todo" },
      { items: doing, key: "doing", label: "In Progress" },
      {
        itemCount: 19,
        items: review.slice(0, 8),
        key: "review",
        label: "Needs Review",
      },
    ]}
    moveIcon={<GripIcon />}
    onMove={applyMove}
  />
  ```

  Deliberately **not** in scope, each with a reason on the docs page: data, sorting and
  filtering (operations on the array you pass in); virtualisation (a lane truncates by
  construction, so there is nothing left to window); and the cross-lane "needs attention" panel,
  which is an `Alert` above the board rather than a fourth lane inside it. The `InBoardScreen`
  story is the copy-wholesale template for that composition.

  Two things worth knowing before you use it. A lane is a `role="group"`, not a landmark — a
  board with four `region`s buries a page's real ones — so query it with
  `getByRole("group", { name: "Todo" })`. And `accentIntent` is typed as `IntentName` on
  purpose: the colour families are `--color-intent-<intent>-<role>` and there is no numeric
  scale, so a Radix-style `danger-9` is a compile error here rather than a bar that renders
  transparent while every "is it rendered" assertion passes.

- 3487599: A numbered, non-semantic colour family: `--color-categorical-1…10-<role>`, and `Badge` takes it

  Every member of `intent` **means** something — `danger` is not a colour, it is a claim
  about what happens if you press the thing — which is exactly right for a status pill and a
  lie when the colour was chosen by a user. Docket's labels and projects are user-coloured, and
  a "Homelab" label is not a `danger`.

  So there is a second family, numbered because there is nothing to name:

  ```tsx
  <Badge categorical={4}>Homelab</Badge>
  ```

  Ten indexes, each with the same seven roles an intent has (`surface`, `surfaceHover`,
  `border`, `content`, `solid`, `solidHover`, `onSolid`), in **all four variants and both
  schemes**, published as Tailwind utilities (`bg-categorical-4-surface`,
  `text-categorical-4-content`, …) exactly as the intents are.

  `intent` and `categorical` are **mutually exclusive in the type**. A badge is one colour,
  and `<Badge intent="danger" categorical={3}>` is a question with no answer rather than a
  precedence rule to remember. Everything else about `Badge` — `appearance`, `size`,
  `overflow`, the clipped-text `title` readout — is unchanged.

  **Gated twice.** Every categorical pair joins `contrastAudit.ts` alongside the intents
  (`content` on `surface` and `onSolid` on `solid` at 4.5:1; `border` at 3:1, and unlike an
  intent border it is **not** exempt, because a categorical pill's colour is the only thing
  identifying it). 63 gated pairs per scheme becomes 113, all passing.

  The second gate is the one a contrast audit structurally cannot be: two indexes can both
  clear 4.5:1 against the same surface and be _the same colour as each other_, with every
  number on the board green. `getCategoricalDistinctnessFailures` measures every pair against
  every other in OKLab. The tightest `solid` pair in the whole fleet is **ΔEok 0.0893**, which
  clears the **0.0835** that Tableau 10 achieves for itself.

  **New in `@charcuterie/tokens`:**

  - `CATEGORICAL_INDEXES`, `CategoricalIndex`, `CategoricalRole`, `CATEGORICAL_HUES` (each
    index has a `label` — a picker showing ten dots owes each of them a name).
  - `buildCategoricalScheme` and `CategoricalTuning`, so a variant states its _character_ and
    never a hex.
  - `getCategoricalDistinctnessFailures`, `CATEGORICAL_PAIRS`,
    `CATEGORICAL_ADJACENT_PAIRS`, `CATEGORICAL_DISTINCTNESS_FLOOR`.
  - `getCategoricalIndex(key)` — a pure, stable string → index hash, so rows that predate the
    feature get colours with no migration and no `Math.random()` handing the same label a
    different colour on every reload. A **fallback**, never an override:

    ```tsx
    <Badge categorical={label.categorical ?? getCategoricalIndex(label.id)}>
      {label.name}
    </Badge>
    ```

  - `toHex`, `toGamut`, `getColourDistance`, `OkLch`, `OkLab` — OKLab/OKLCh, zero-dependency,
    which is what the family is generated in.

  **New in `@charcuterie/ui`:** `CATEGORICAL_APPEARANCE_CLASS`, `CATEGORICAL_HOVER_CLASS`,
  `CATEGORICAL_SOLID_FILL_CLASS`, `CATEGORICAL_CONTENT_CLASS` — the twins of the `INTENT_*`
  maps, every class name written out in full for the reason `intentStyles.ts` gives.

  Additive throughout: no existing token, prop or class changes value. On ePaper all ten
  indexes collapse to black on purpose — four chromatic inks cannot carry ten of anything, and
  round-robin would make index 1 and index 6 identical.

- 28cbd1c: `DataTable` — a table that reflows instead of scrolling, sized by its container

  The fleet's tables are hand-rolled, and the three in `bambuddy`/`spoolbuddy` convey sort
  direction with a bare glyph, put `onClick` on the `<th>`, and have no keyboard path at all.
  `SortableTableHeader` fixed the header cell in 1.0.0; this is the rest of the table.

  ```tsx
  <DataTable
    columns={columns}
    getRowKey={(task) => task.id}
    label="Tasks"
    onSortChange={setSort}
    rows={sortedTasks}
    selection={{ getRowLabel, onSelectionChange, selectedRowKeys }}
    sort={sort}
  />
  ```

  **`SortableTableHeader` is composed, not replaced.** It keeps its export, its API and its
  docs page, and every sortable column renders it — so this release is a minor and there is
  **no migration**. It is also why the component is a real `<table>`: a `<div role="row">`
  grid cannot host a `<th>`.

  **Narrow means reflow.** Below `--cq-md` (32rem) of its own **container** — not the window,
  which is a different number entirely at 175% zoom or inside a board lane — each row becomes
  a labelled block and the header row wraps into a strip of sort controls, so sorting survives
  the layout that has no header row. No horizontal scroll, and no columns dropped.

  **What it does not own:** sorting the data (comparison is per-column — `priority` is not
  alphabetical), the selected set (nothing owns "these five rows"; `selectedRowKeys` is the
  consumer's), column widths (`column.className`, over the browser's own auto layout), and
  virtualisation (measured usable to ~1,000 rows; past that, filter or page). Reasons and
  numbers: `docs/decisions/2026-08-19-the-data-table-composes-sortabletableheader-reflows-and-does-not-virtualise.md`.

  `Checkbox` also paints `:indeterminate` now — the mixed state a select-all box is in when
  some rows are ticked. It painted **nothing** before: the DOM property was set, screen
  readers announced "mixed", and the `appearance-none` box was indistinguishable from empty.

- febbe29: `DatePicker` — a date field you can type into, over a calendar dialog

  The component Docket needs for due dates, scheduled dates and phase ranges, and the fleet's
  first date control of any kind. It composes what already exists — `Field`'s slot contract,
  `Button`/`IconButton`, the `Overlay` anchoring hook, and the panel surface `Popover`,
  `Menu`, `Listbox` and `Combobox` already share.

  **The value is a calendar date, never an instant.** `onChange` reports an ISO
  `YYYY-MM-DD` string — the same format `<input type="date">` uses — and never a `Date`. A
  `Date` is a count of milliseconds, so reading one back always goes through the browser's
  timezone: pick the 19th at 23:30 in Denver and it comes back as the 18th in London. The
  arithmetic underneath uses integer day numbers rather than `Date`, so one month after 31
  January is 28 February and a fortnight across a DST boundary is 14 days rather than
  13.958 — which is exactly the subtraction a staleness threshold is. The suite runs under
  UTC, `America/Denver`, UTC+14 and UTC-11 and asserts nothing moves.

  No date library was added. `Temporal.PlainDate` is this type done properly and is not used
  yet only because the polyfill is ~50 KB gz; the API is ISO strings so that swap will be
  invisible.

  **Typing is the feature, and nothing guesses in silence.** `tomorrow`, `next fri`, `+14d`,
  `in 2 weeks`, `19 aug`, `8/19`, `2026-08-19` and a bare `19` all resolve, in the active
  locale, against an injected `today`. The resolution is echoed in full beneath the field, in
  a live region, **before** anything commits — and an ambiguous prefix is a named failure
  rather than a pick: `ju 19` comes back as _"ju" could be June or July_, not as June. A
  refused value leaves the typed text exactly as it is.

  ```tsx
  <Field label="Due" description="tomorrow, next fri, +14d, 8/19…">
    <DatePicker label="Due" onChange={setDueDate} today={todayIso} value={dueDate} />
  </Field>

  <DatePicker isRange label="Phase" onChange={setPhase} today={todayIso} />
  // → { end: "2026-09-04", start: "2026-08-24" }
  ```

  Range is `isRange`, a **mode** rather than a `DateRangePicker` sibling — the same call
  `Combobox` made about `isMultiple`, and for the same reason: a range picker has no ARIA
  role of its own to be named after.

  Also exported, because a consumer needs the calendar without the field: `parseDateInput`,
  `parseIsoDate`, `toIsoDate`, `formatPlainDate`, `getDaysBetween`, `addDays`, `addMonths`,
  `clampPlainDate`, `getLocalPlainDate`, `getFirstDayOfWeek` and friends. They reach nothing
  but `Intl`.

- 82653d0: `MarkdownEditor` — a live hybrid markdown editor whose stored value is markdown and only markdown

  Docket asked for this one, and its requirement is unusually sharp: the tracker it replaces
  destroyed data by storing HTML in a field it later read back as text. So the constraint is
  not "prefer markdown" — it is that an HTML tag must not be **able** to reach the stored
  string.

  ```tsx
  <Field description="Markdown is what gets stored." label="Description">
    <MarkdownEditor
      defaultValue={task.description}
      onChange={setDescription}
      onUploadImage={async (file) => ({
        alt: file.name,
        url: await uploadToBlobStore(file),
      })}
    />
  </Field>
  ```

  **It adds no dependency.** The surface is a real `<textarea>` with a painted layer behind it
  in the same grid cell; the tokenizer is ~300 lines in this package. Measured, React external,
  `gzip -9`: TipTap 238 KB, CodeMirror 6 206 KB, Lexical 148 KB — against **4.4 KB gz of new
  code and zero new packages**
  ([decision](https://github.com/Sawtaytoes/charcuterie/blob/master/docs/decisions/2026-08-19-the-markdown-editor-is-a-textarea-with-a-painted-layer.md)).

  Four things worth knowing before you use it:

  - **It is uncontrolled** — `defaultValue` in, `onChange` out, the same contract as `Select`.
    A controlled `<textarea>` wipes the browser's undo stack on every programmatic write; every
    edit here goes through `document.execCommand("insertText")` instead, as the smallest range
    replacement. To swap the whole document, remount with a `key`.
  - **Markers are dimmed, not hidden.** "Raw syntax on the cursor's line" is a contrast change,
    because concealing `**` would change the line's width and move the text out from under the
    caret. Every span style is metric-neutral, and a test measures it.
  - **It owns no storage.** `onUploadImage` hands you a `File` and inserts the URL you return
    as `![alt](url)` at the caret, with a markdown placeholder holding the spot meanwhile. Omit
    it and image paste is simply not offered.
  - **`Tab` is never captured** — it moves focus, always. Indent and outdent are `Ctrl+]` and
    `Ctrl+[`; `Ctrl+B`/`I`/`E`/`K` are bold, italic, code and link; `Enter` continues a list and
    clears an empty item.

  The toolbar is this package's `Toolbar`, so it collapses into a menu by measurement rather
  than at a breakpoint. Pass `icons` to make it compact — the package still ships none.

### Patch Changes

- Updated dependencies [3487599]
  - @charcuterie/tokens@1.6.0

## 3.0.0

### Major Changes

- 1dfc215: `Select`'s `className` now sizes the control, and `controlClassName` is the inner escape hatch

  `Select` renders a wrapper around the native `<select>` because the chevron has to live
  somewhere, and the chevron is positioned against that wrapper. `className` went to the
  inner element only, so a caller writing `<Select className="w-44" />` got a 176px
  `<select>` inside a wrapper still at `w-full`, with the chevron pinned to the wrapper's
  right edge — measured **869.6px** from the control it belongs to in mux-magic's DSL rules
  builder, with the control's own text clipping beside it. There was no way to size a
  `Select` at all.

  `className` now lands on the wrapper, matching every other component in this package, so
  `className="w-44"` means "this control is 176px", chevron included. The inner `<select>`
  stays `w-full` inside it, and the default is unchanged: with no `className`, the control
  still fills its parent.

  **Breaking, for callers passing an inner-element class.** Anything about the `<select>`
  itself rather than the outer box — `font-mono` on the option text, a `text-*`, a `bg-*` —
  moves to the new `controlClassName`:

  ```diff
  -<Select className="w-44 font-mono" … />
  +<Select className="w-44" controlClassName="font-mono" … />
  ```

  Widths, margins (`ms-auto`), display and position classes need no change — those were
  always meant for the outer box, and are what this fixes.

## 2.18.0

### Minor Changes

- ba95045: `Checkbox` accepts `value` — the `<input>`'s `value` attribute, i.e. which member of a
  group the box is, as opposed to whether it is ticked.

  A lone boolean does not need it. A group does: a group is read back with one query over
  its container (`[...group.querySelectorAll("input")].filter(i => i.checked).map(i =>
i.value)`), and without a `value` every box answers the UA default `"on"`, so that read
  returns N copies of one meaningless string. That gap is why queuepilot's library and
  ratings pickers were still hand-rolling a raw `<input type="checkbox">` rather than
  adopting this component.

  Passed straight through and otherwise inert — it is not the checked state and does not
  become one. `isChecked` still seeds the box and `onChange` still reports a boolean, so
  nothing about the uncontrolled contract changes.

## 2.17.0

### Minor Changes

- 640b333: `MediaTile` can be a button. `onClick` gets the same hover, focus-visible
  ring and `cursor-pointer` the `href` link already had. Wrapping the tile
  in a bare `<button>` is how a Collection thumbnail ended up with a text
  cursor and no hover at all.

  An empty `title` skips the caption (the parent already printed the name)
  and the control is named from `alt`.

## 2.16.0

### Minor Changes

- 4e958fc: `className` can now override a component's base utilities. It could not before,
  and failed silently when it did not.

  `toClassName` was a filter-and-join with no conflict resolution, so
  `getControlClassName(CONTROL_BASE_CLASS, …, className)` emitted both classes and
  let the generated stylesheet's source order pick a winner. A caller writing
  `<Button className="hidden lg:inline-flex" />` got
  `class="inline-flex … hidden lg:inline-flex"`, where `.hidden` and `.inline-flex`
  sit at equal specificity — so the caller could not win, whatever they wrote. The
  same applied to every base-class category a consumer might reasonably override:
  display, `rounded-md`, `border`, `whitespace-nowrap`, `font-medium`, and the
  `h-`/`px-`/`text-` triplet from `CONTROL_SIZE_CLASS`.

  It failed invisibly. mail-sifter used exactly that class to hide a duplicate
  header button below `lg`; it never hid, and went unnoticed for weeks because the
  header happened to fit anyway — surfacing only when an unrelated type-ramp change
  pushed it 37px wider and scrolled the page sideways. Two other repos hit the same
  shape independently.

  `toClassName` now resolves conflicts with `tailwind-merge` — the third runtime
  dependency this package has taken (MIT, ~7 KB gz, no transitive deps). The
  docblock's standing argument against a dependency was about `clsx`'s object and
  nested-array forms hurting static scanning; that does not transfer, since the
  _input_ shape here is unchanged and every call site stays statically scannable.

  **Nothing this package emits changes.** That was measured, not assumed: the merge
  is a no-op across all 358 class-string literals in `src` and all 288 strings
  `getControlClassName` composes, and both checks are now tests. So this only ever
  acts on a genuine caller conflict.

  `ease-standard` is registered explicitly in the merge config — it is ours, from
  the motion tokens, and would otherwise land in no class group and fail to merge.

  Fixes #81.

### Patch Changes

- 95f973f: `useAnchoredOverlay` now prefers the trigger's own `id` instead of cloning a
  generated one over it.

  It minted an id so the portalled panel could point `aria-labelledby` across at
  the trigger. That is still needed — a bare `role="listbox"` is an ARIA input
  field and must be named — but any id serves, including the caller's, and
  overwriting had a consequence nobody traced: `Field` clones a `controlId` onto
  its child and renders `<label htmlFor={controlId}>`, so for every
  `Picker`/`Listbox`/`Combobox`/`Menu` inside a `Field` the label pointed at an
  element that did not exist.

  It failed silently. A dangling `htmlFor` throws nothing and renders nothing —
  the only way to see it was to look up the id in the DOM and find zero nodes.
  That is the same defect `Field`'s own docstring calls "precisely the defect this
  component was built to make impossible", arriving by a different route.

  Found while migrating points-market onto `Picker`, where it reproduced
  identically before and after the migration — so it is long-standing, not new.
  Two rediscoveries of the overwrite were already in the fleet: queuepilot and
  mux-magic both moved their e2e handles to `data-testid` because `id` "did not
  survive". `data-testid` remains the sturdier handle; `id` is no longer a trap.

  Fixes #99.

## 2.15.1

### Patch Changes

- Updated dependencies [3ac1684]
  - @charcuterie/logic@2.0.0

## 2.15.0

### Minor Changes

- 2ffc7c9: `Picker` — a `Listbox` with its trigger already attached

  The fleet wrote this same wrapper four separate times after `Listbox` became the default
  picker: queuepilot's `SelectListbox`, board-games' `SelectMenu` (on `useState` rather than
  the state layer), mux-magic's `ListboxPicker`, and twice inside this package
  (`QueryBuilderCombinator` and `QueryBuilder`'s own story), each with its own hand-rolled
  chevron.

  ```tsx
  <Picker
    label="Language"
    onChange={setLanguage}
    options={[{ label: "English", value: "eng" }]}
    value={language}
  />
  ```

  `Listbox` is **unchanged** — staying trigger-agnostic is what lets it hang off a tile or a
  table header. `Picker` is the assembled default beside it.

  Two things worth knowing when migrating a hand-rolled version:

  - **The accessible name is `"<label>: <value>"`**, not the bare label. The trigger's visible
    text is the value, and WCAG 2.5.3 wants the visible text inside the accessible name — a
    bare `aria-label={label}` fails it. Query with `getByRole("button", { name: /^Label: / })`.
  - **`id` does not survive.** `useAnchoredOverlay` overwrites the trigger's `id` so the
    portalled listbox can name itself from it; use `data-testid`, which nothing injects.

## 2.14.0

### Minor Changes

- 782845f: `QueryBuilder`'s combinator picker is a `Listbox`, not a native `Select`

  The component shipped with a native `Select` for each group's "Match" control, one day after
  [the 2026-08-10 record](../docs/decisions/2026-08-10-listbox-and-combobox-are-the-default-and-select-is-demoted.md)
  demoted `Select` to a stated-reason exception. `charcuterie/prefer-listbox-over-select` did not
  catch it: the component-choice block is scoped to app packages and exempts `@charcuterie/ui` —
  correct for a primitive, wrong for a composite an app consumes whole.

  **Breaking for tests, not for props.** The control is now a button that opens a listbox, so
  `getByRole("combobox", { name: "Match" })` no longer finds it. Query
  `getByRole("button", { name: /^Match: / })` instead. The name carries the current combinator
  because the trigger's visible text is that value and WCAG 2.5.3 wants the visible text
  contained in the accessible name.

  Adds `labels.match` (default `"Match"`) to rename the caption.

  Adds `renderCombinator`, so an app can own the group's combinator control the way it already
  owns `renderLeaf`. The default single picker stays right for a combinator that is a plain
  enum; it is the wrong shape for one that is a _product_ — mux-magic's is a quantifier
  (ANY/ALL/NO) crossed with a target (nested groups, style rows, script-info blocks), whose
  legal pairs are asymmetric (`notAllScriptInfo` exists, `notAllStyle` does not). Flattened into
  one list that asymmetry is invisible; split into two filtered pickers it cannot be built.

## 2.13.0

### Minor Changes

- e248b99: Add `QueryBuilder` (`@charcuterie/ui`) and `createTree` (`@charcuterie/logic`): a generic, arbitrarily-nestable group editor with an opaque leaf value **and** an opaque group combinator. `createTree` is a headless normalized-tree state core (add/remove/move/patch, stable ids, `serialize`) with React and Preact bindings; `QueryBuilder` renders nestable combinator groups with a `renderLeaf` render-prop. Built to be shared by Mail Sifter's nested mail rules (AND/OR) and mux-magic's job DSL (any/all/none).

### Patch Changes

- Updated dependencies [e248b99]
  - @charcuterie/logic@1.5.0

## 2.12.1

### Patch Changes

- Updated dependencies [d32f5d3]
  - @charcuterie/logic@1.4.0

## 2.12.0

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

### Patch Changes

- Updated dependencies [94f97dd]
  - @charcuterie/logic@1.3.0

## 2.11.0

### Minor Changes

- 5bd3390: Keep a `Combobox` option's layout stable across selection, and cap the popover's width.

  Two `Combobox` fixes:

  - **Selected checkmark no longer shifts the label (#8).** `ComboboxOption` used to
    render the ✓ only when a row was selected, so the label's available width changed the
    instant it became selected — a consumer whose label pins a trailing element (a category
    tag) to the row's right edge saw that element jump left. The ✓ is now always laid out in
    a fixed-width gutter and merely made `invisible` when unselected, so selection is a
    paint-only change. Aria semantics are unchanged: selection is still conveyed by the
    button's `aria-selected`, and the glyph stays `aria-hidden`.

  - **Overlong footers/options no longer stretch the panel (#12).** `useAnchoredOverlay`
    gains a `maxWidthPx` option, symmetric with `maxHeightPx`, wired into its `size`
    middleware (`min(maxWidthPx, availableWidth)`). `Combobox` passes a 384px default cap and
    now lets its footer wrap (`whitespace-normal` / `break-words` / `overflow-wrap`), so a
    full-sentence `footer` — or a very long option label — wraps instead of dragging the
    whole popover absurdly wide. The `min-w-64` floor is unchanged. Other overlay consumers
    (`Popover`, `Menu`, `Listbox`) opt in by passing the new option; their behaviour is
    untouched.

## 2.10.2

### Patch Changes

- 5435f30: Strengthen `content.muted` so the highlighted option row clears AA — and derive the audit's
  role lists from their unions instead of typing them out.

  [#72](https://github.com/Sawtaytoes/charcuterie/pull/72) closed the interactive-state hole
  and recorded one it could not fix from a hover token: `content.muted` on
  `intent.neutral.surfaceHover` — the highlighted row in `Listbox`, `Combobox` and `Menu` —
  failing AA in four of eight variant/scheme combinations.

  Extending the gate structurally rather than adding that one pair found **12 failures, not
  4**. The **selected** row (`intent.accent.surface`) fails too, and `content.muted` on
  **`surface.sunken`** fails at rest in `hairline`/light at **4.34:1** — a plain,
  non-interactive surface that had been failing since M0 and that nobody had seen, because the
  audit's surfaces block hand-listed `["base", "raised", "overlay"]`.

  Across all six intents, both tint states and all eight combinations, **every failing pair is
  `content.muted`**; `content.primary` and `content.secondary` clear everywhere with no
  change. That is a weak foreground — not a wrong background, and not a misclassified label
  (`ListboxOption` and `ComboboxOption` already paint their labels `text-content-primary`). So
  `content.muted` moves in six of eight combinations:

  | Variant / scheme | Before    | After         | Worst pair, before → after |
  | ---------------- | --------- | ------------- | -------------------------- |
  | daylight / light | `#616A7C` | `#565E6D`     | 4.00 → 4.80                |
  | daylight / dark  | `#8B94A5` | `#99A1B0`     | 4.11 → 4.83                |
  | hairline / light | `#686D74` | `#5D6168`     | 4.04 → 4.82                |
  | hairline / dark  | `#838991` | `#8E949B`     | 4.20 → 4.84                |
  | layered / light  | `#676274` | `#605B6C`     | 4.31 → 4.80                |
  | layered / dark   | `#9A95AB` | `#9B96AB`     | 4.76 → 4.81                |
  | legible / both   | —         | **unchanged** | already 4.93 / 5.50        |

  The bar is **4.8:1, and it is derived rather than invented**: `legible` — the variant that
  exists to be legible — already clears 4.8 on every one of these pairs untouched. Nothing
  lands on 4.50, which is where `hairline`'s dark `danger.solid` sits and is exactly how a
  pair silently re-breaks on a later rounding change.

  **No tint moves.** Option rows still highlight with `intent-neutral-surface-hover` exactly
  as settled on 2026-08-05.

  New exports `CONTENT_ROLE_AUDIT`, `SURFACE_ROLE_CARRIES_CONTENT`,
  `INTENT_TINT_CARRIES_PLAIN_CONTENT` and `INTENT_ROLE_IS_TINT_BACKGROUND`, each keyed by its
  whole role union: a new content role, surface role or intent is a typecheck error until
  classified, and a test failure until `auditScheme` measures it. **48 gated pairs per scheme
  becomes 63.**

  `@charcuterie/ui` gains an axe assertion on a _highlighted_ rich option row.
  `Listbox.test.tsx` never mounted `AllVariants` — the only story with `text-content-muted`
  inside a row — so the failing pair had no axe coverage in any state. The new test asserts
  the row is actually filled before trusting axe, and fails with `color-contrast (serious)` in
  real chromium on the old token values.

  **Consumers will see fine print get more legible** wherever `content.muted` is used, in
  `daylight`, `hairline` and `layered`. The primary > secondary > muted ramp still separates in
  every variant and scheme. `legible` and ePaper are untouched. See
  `docs/decisions/2026-08-10-content-muted-is-strengthened-so-the-highlighted-option-row-clears-aa.md`.

- Updated dependencies [5435f30]
  - @charcuterie/tokens@1.5.0

## 2.10.1

### Patch Changes

- Updated dependencies [d99efca]
  - @charcuterie/tokens@1.4.0

## 2.10.0

### Minor Changes

- d9b3e7b: Add the unified app shell — `Shell`, `Header`, `Rail`, `Main` — the fleet's largest
  duplicated surface. Ten of twelve UI repos hand-roll the page chrome, three of them in a
  file named `AppShell.tsx`, and mail-sifter's and points-market's header elements are a
  byte-identical class string arrived at independently.

  `Shell` owns the grid frame, the skip-to-content link (missing from all ten hand-rolled
  shells), and the single `contentWidth` that `Header` and `Main` both read through context —
  points-market ships those two disagreeing, with an 80rem header row above an uncapped
  `<main>`. `contentWidth` takes a `screen.*` step (`"lg"` by default), `"full"`, or a
  `` `${number}rem` `` literal, which is the seam rip-deck's `contentMaxWidthRem(columns)`
  drops into with no import in either direction. `max-w-*` is deliberately not used: Tailwind
  v4 owns `--container-*` at different sizes than our `screen.*`.

  `Header`'s `isSticky` (default `true`) writes `position: sticky` **and**
  `z-index: var(--layer-sticky)` together — mux-magic's `PageHeader` is documented as sticky
  and sets only the z-index, so it scrolls away with no error and no failing gate.

  `Rail` takes `side="start" | "end"`, a `landmark` of `"complementary"` or `"navigation"`,
  and a required `label`. It collapses below `md` into a horizontally-scrolling strip by
  restyling the same element — never by rendering a second copy behind `hidden`/`lg:hidden`,
  which is what mux-magic and mail-sifter do and which puts every control in the DOM twice at
  every viewport.

  `Main` is the `<main>` landmark and the capped content column, with `tabIndex={-1}` so the
  skip link moves focus rather than only the scroll position, and an `@container` on the
  capped column (not on `<main>`, which is wider than its own content) so app grids answer to
  the column rather than the window.

  The shell refuses to scroll sideways, and it takes three mechanisms because there are three
  shapes of the bug: `minmax(0, 1fr)` on the middle grid track, `wrap-anywhere` on the content
  column (**not** `wrap-break-word` — only `anywhere` shrinks the min-content size a flex or
  grid item's automatic minimum resolves against, so `break-word` still lets a long token
  force a column open with no overflowing element box), and `position: relative` +
  `overflow-x: clip` on the frame for a panel parked off-screen by a transform, which a
  transform does not remove from the document's scrollable overflow region.

  Gated at a real 390px viewport: `document.documentElement.scrollWidth <= clientWidth`
  against a story carrying all three shapes at once, each separately asserted to overflow.
  Removing the clip fails it at 742px. `Shell.mdx` ships three copy-wholesale templates.

## 2.9.0

### Minor Changes

- a41e5ae: Rebuild the type ramp around a 17px body, and reclassify three `text-xs` groups as content

  **Visual change in every consumer.** No API changes — no token was renamed, added or
  removed, and no component prop moved — but text gets larger everywhere, so expect to
  re-tune any layout that was measured against the old ramp.

  The ramp is now `15 · 16 · 17 · 19 · 24 · 30px` (`xs`…`2xl`) for every variant, against
  the old default of `12 · 13 · 15 · 17 · 21 · 26px`. `layered` keeps larger display steps
  (`xl` 25px, `2xl` 32px); `daylight` and `legible` drop their `fontSize` overrides, which
  only restated a smaller ramp. Line height moves to `1.28 / 1.55 / 1.7`. Density is a
  multiplier over this, so `compact` and `kiosk` follow automatically.

  `sm` is pinned to exactly `1rem`, because `text-sm` — not `text-md` — is the library's
  de-facto body step: 34 uses in `packages/ui/src` against 11 for `text-md`.

  In `@charcuterie/ui`, three groups move from `text-xs` to `text-sm` because they are
  content rather than fine print: the whole **Tooltip** body, **Field** and **FieldGroup**
  descriptions _and error messages_, and the **SortableTableHeader** label.

  **Control heights are deliberately unchanged.**

  Two things to check when you take this: any layout with a hardcoded height that assumed
  14–15px text, and `AdaptiveGrid` callers — it spends height first, so a taller card means
  _fewer_ columns, and a card measured at 147px on the old ramp is 163px on this one.

  See `docs/decisions/2026-08-10-the-type-ramp-is-built-around-a-17px-body.md`.

### Patch Changes

- Updated dependencies [a41e5ae]
  - @charcuterie/tokens@1.3.0

## 2.8.0

### Minor Changes

- a4c9286: Add `AdaptiveGrid` and `useAdaptiveColumns` — a wrapping grid that spends height before it
  spends width.

  Every wrapping grid in the fleet today is `auto-fill, minmax()`, which takes every column
  the window allows and lands on seven items strung across an ultrawide with nothing below
  the fold. Meanwhile the pages around them are one column at a very large max-width, so a
  1440px monitor renders a 56rem ribbon of content down the middle. This is both halves of
  that, lifted out of rip-deck's `useLayoutColumns` and made generic.

  A column is added only when the items will **not** stack inside the viewport; the
  container's inline size can only ever cap that answer, never produce it. The visible
  consequence is deliberately non-monotonic — 1440x900 takes three columns while a larger
  1920x1080 takes two, because the taller window stacks the same items in fewer stacks. The
  content cap then widens with the count (1 column → 56rem, 2 → 72rem, 3 → 106rem), so a page
  earns its width by having something to fill it with.

  - `chooseColumns` is the rule as a pure fold, checked in Node against the eleven-size spec
    table it was ported with. Every number rip-deck kept module-private is now a parameter:
    the column floor, the item block size, the chrome block size, and the caps.
  - `useAdaptiveColumns` measures its container with a `ResizeObserver` rather than reading
    `window.innerWidth`, so a grid beside a rail is told the truth about the room it has. The
    block size stays a viewport question behind an injectable resolver, because a grid in
    normal flow is exactly as tall as its contents and would always answer "it fits".
  - `contentInlineSize` joins `@charcuterie/tokens` beside `screen` and `containerQuery`, and
    emits `--content-inline-size-*`. How far the eye should track across a line is a
    structural fact about the fleet, not something a visual variant gets to change.
  - The column floor defaults to `containerQuery.sm` instead of rip-deck's hand-measured
    380px. A test asserts the two agree on every row of the spec table, so it is a rename
    rather than a behaviour change.

- 41471aa: `TextLink` and `ButtonLink`, plus a router-agnostic seam.

  Buttons are for on-page actions; links are for navigation. Both new components render a
  real `<a href>` — so middle-click, ctrl-click, "open in new tab", "copy link address" and
  the status bar all work — and they differ in paint, not semantics:

  - **`TextLink`** — navigation that looks like a link. `appearance="inline"` (in prose,
    underlined, inherits the surrounding type) and `appearance="standalone"` (a back-link, a
    nav item).
  - **`ButtonLink`** — navigation that looks like a button. Takes `Button`'s `intent` /
    `appearance` / `size` / `iconStart` / `iconEnd` / `isFullWidth` and paints through the
    same `getControlClassName`, so the two are the same pixels. No `isLoading`: a navigation
    has no pending state the component owns.

  Both take `isExternal` (`target="_blank"`, `rel="noopener noreferrer"`, and a
  visually-hidden "opens in a new tab") and `isDisabled`, which drops `href` and sets
  `aria-disabled` rather than shipping a focusable anchor that silently does nothing.

  **The router is injected, not depended on.** `RouterLinkProvider` takes the app's link
  component once at the root; with nothing injected both components render a plain `<a href>`
  and everything still works. `@charcuterie/ui/react-router` is a new optional subpath export
  shipping `ReactRouterLink`, with `react-router` as an optional peer dependency — so apps
  without a router never pay for it. Setup recipe: **Guides/Routing** in Storybook.

  Also newly exported for apps building their own controls: `getControlClassName`,
  `CONTROL_BASE_CLASS`, `ARIA_DISABLED_CLASS`, `AnchorLink`, `useRouterLink`,
  `getIsRoutedHref`, and the `RouterLinkComponent` / `RouterLinkProps` types.

### Patch Changes

- 22caa75: `LogViewer` opts a following pane out of the browser's scroll anchoring, so the
  bottom stays the bottom across a relayout.

  Chromium picks an anchor node inside a scroll container and moves `scrollTop` to
  hold it still whenever the content is laid out again. For a log pane that is the
  browser undoing the follow. `@charcuterie/tokens` ships Victor Mono with
  `font-display: swap`, so a pane that mounts before the face arrives is laid out
  in the fallback, scrolled to the end, and then laid out a second time in the real
  face — and the anchor drags it back off the end. Measured on the 60-line
  `Interactive` story with the font request held back: `scrollTop` 722 (at the end)
  without anchoring, 721 (a pixel short) with it.

  Whether the font swap beats the mount is a race, so the pane followed correctly on
  some renders and not others. It surfaced as visual-regression flake on exactly one
  story rather than as a bug report, and the existing DOM assertions could not catch
  it — their four pixels of slack are there for fractional device pixel ratios, and
  the drift fits inside them.

  The opt-out applies **only while following**. A user who has scrolled up keeps
  anchoring, which is what stops `maxLines` dropping lines off the top from shoving
  the line they are reading up the pane.

- Updated dependencies [a4c9286]
  - @charcuterie/tokens@1.2.0

## 2.7.0

### Minor Changes

- 465037e: Add `.charcuterie-scrollbar` to `@charcuterie/ui/styles.css` — a token-tinted
  scrollbar any scrolling element opts into. The designed look is the
  `::-webkit-scrollbar` path (12px bar, rounded thumb, track-coloured inset, no
  step buttons) on Chromium, Edge, and Safari. Firefox gets the closest
  `scrollbar-width: thin` / `scrollbar-color` match, scoped behind a
  `-moz-appearance` `@supports` probe so Chromium 121+ does not prefer the thin
  OS chrome over the designed bar.

  Both paths read the same three roles — `border-strong` (thumb), `surface-sunken`
  (track), `content-muted` (thumb hover) — so the bar flips with `[data-scheme]` on the
  same repaint as the rest of the page, with nothing in React observing it. This is the
  fleet's `scrollbar-thin-token` (gallery-downloader) and global `::-webkit-scrollbar`
  block (image-viewer) promoted to one owned copy; `Utilities/Scrollbar` in Storybook
  demonstrates it on the vertical, horizontal, and both-axes cases.

## 2.6.0

### Minor Changes

- 1efe6f3: Polish the boolean-input family (`Checkbox`, `RadioGroup`, `Switch`) and add read-only.

  - **`isReadOnly`** on all three — shows the value at full contrast but refuses to change
    it (`aria-readonly`, toggle blocked on pointer and keyboard; a read-only `RadioGroup`
    severs selection-follows-focus so focus can still travel to read). It wears the
    **neutral** intent instead of the accent, so it reads as an informational value rather
    than an actionable control — distinct from both enabled (accent) and disabled.
  - **Disabled is visible again.** The token scale has no step between `border-default`
    and `border-strong`, so a muted outline was either invisible or looked enabled;
    disabled now dims the whole control with `opacity-60`, keeping full shape and colour.
  - **Unified border weight.** The `Checkbox` box, `RadioGroup` ring, and `Switch` track
    all carry a 2px edge, and the radio ring is now the same diameter as the switch knob,
    so the three read as one set.

- 012a1ed: Menu: `items` accepts non-item entries. It is now a union — a `MenuItem` (a bare
  `{ key, label, onSelect }` still type-checks), a `MenuSeparator` (`{ type:
"separator" }` → `role="separator"`), or a `MenuGroup` (`{ type: "group", label,
items }` → `role="group"` named by its label). Plus a new `emptyState?: ReactNode`
  prop, rendered as a disabled `menuitem` when there is nothing to show (a `role="menu"`
  must own a `menuitem`, so the note is one — `aria-disabled`, out of the roving group).
  Backward compatible: existing `MenuItem[]` arrays need no change. The keyboard model
  is unchanged — separators and group headings register nothing, so the arrow keys skip
  them the same way a disabled item is skipped.

## 2.5.0

### Minor Changes

- 6fbb12e: Add the boolean-input family — `Checkbox`, `RadioGroup`, and `Switch` — the primitives
  mux-magic's `BooleanField` hand-rolled in `bg-slate-700 border-slate-500 accent-blue-500`
  because the library had no boolean control to reach for. All three are tokenised
  (`bg-surface-sunken`, `bg-intent-accent-solid`, `text-intent-accent-on-solid`), so one
  control reads correctly in every scheme and variant with no per-app override, and each
  ships stories, an `.mdx` docs page, and a driven-state test suite.

  - `Checkbox` — a native `<input type="checkbox">` the `<label>` wraps (no `for` to get
    wrong), uncontrolled with `defaultChecked` from `isChecked`; a submitted value.
  - `Switch` — a `button role="switch"` with a sliding, colour-changing thumb; the same
    state kind as `Checkbox` and the "takes effect on flip" affordance. `aria-checked`, so a
    screen reader reads "on/off" rather than "checked/unchecked".
  - `RadioGroup` — the stacked sibling of `SegmentedControl`, the same `SinglePicker` +
    `RovingFocus` composition rendered `role="radiogroup"`: arrow keys move-and-check, Tab
    enters once, disabled options leave the focus group but stay selectable via
    `selectedValue`.

### Patch Changes

- d5046d0: Field: adopt the control's own `id` instead of overwriting it. A control written
  `<input id="rename-pattern" />` used to lose its id to a minted `<baseId>-control`,
  breaking the outside-in references the id exists for (a deep link, an autofill hint,
  a server-rendered error summary, a consumer's own selector). Precedence is now
  `<Field id>` → the child's own `id` → generated; the `Field` prop still wins when
  both are set (it is the outer, later declaration). The `<label htmlFor>` follows
  `controlId` as before, so the label/control pair still agrees. Reported by a consumer.
- 5a4433d: Share the slot/clone `ref` + `on*` merge primitives. `mergeRefs`, `chainHandlers`,
  `isMergeableRef`, `isEventHandlerName` and the `MergeableRef` type move into
  `@charcuterie/logic/react` (`mergeRefsAndHandlers.ts`) and become public exports of
  `@charcuterie/logic`; `@charcuterie/ui`'s `slotWiring.ts` imports them instead of
  carrying a byte-identical copy, keeping only its own `mergeSlotWiring`. No behaviour
  change — the React implementation (with its React 19 callback-ref cleanup) is the one
  kept. The Preact mirror is intentionally _not_ shared: its `mergeRefs` is genuinely
  different (Preact has no ref-cleanup return), so this is a react↔ui dedup only.
- Updated dependencies [5a4433d]
  - @charcuterie/logic@1.2.0

## 2.4.1

### Patch Changes

- 4fe17e7: Combobox: virtualized option rows are measured, not pinned to the 36px
  estimate — so a wrapping (two-line) label no longer overlaps the row below it.

  The windowed list gave each row a fixed `height: virtualRow.size` from the
  `estimateSize: 36` guess. A long option label wraps to ~56px, so the row's
  content overran its 36px box and the next row (positioned at estimate pitch)
  was drawn on top of it — the popup rendered as overlapping text in a narrow
  panel with many long entries (a media library of long folder names). Each row
  now carries `ref={rowVirtualizer.measureElement}` + `data-index` and no fixed
  height, so the virtualizer reads its real height and lays the rest out below.
  Adds a `VirtualizedLongOptions` story as the regression guard.

- Updated dependencies [fe06d02]
  - @charcuterie/tokens@1.1.3

## 2.4.0

### Minor Changes

- 2f097f9: EmptyState: widen `headingLevel` from `2 | 3 | 4` to `2 | 3 | 4 | 5 | 6`. The cap
  was a guess about document structure the consumer knows better — an empty state
  nested inside an already-deep section needs `5` or `6` to keep the outline from
  skipping, and the implementation (`` `h${headingLevel}` ``) never cared about the
  upper bound. Type-only widening; no runtime or default change (still defaults to
  `2`). Reported by a consumer; was queued for 1.1.

### Patch Changes

- 0e975b4: Listbox/Combobox: disabled options now look disabled, the Listbox active
  option is visible when opened by mouse, and a multi-select chip removes on a
  click anywhere (not only the ✕).

  - **Disabled colour was clobbered.** The option row set `text-content-primary`
    in its base class and `text-content-disabled` conditionally — equal
    specificity, base emitted last, so a disabled option rendered full-strength.
    It read as a normal row the arrow keys "wrongly" skipped. The base now sets no
    colour; one of the two applies.
  - **Listbox active row was invisible on mouse-open.** The roving focus lands on
    the first/selected option when the popup opens, but the indicator was a
    `:focus-visible` ring, which a mouse-triggered open does not match — so the
    active option had no highlight and the first ArrowDown looked like it skipped
    it. The active row now takes a fill on `:focus` (any focus), keeping the
    keyboard ring on top.
  - **Whole chip removes.** A multi-select chip is now a single remove `<button>`
    (the ✕ is decorative) rather than a label wrapping a small ✕ button — a bigger
    target, no nested interactive element, and it tints danger on hover.

- Updated dependencies [7ed1bda]
  - @charcuterie/tokens@1.1.2

## 2.3.0

### Minor Changes

- 64709dc: Combobox: add attached-input mode (`inputRef`). Combobox binds to a
  consumer-owned `<input>` instead of rendering its own — the field is both the
  value and the query — anchoring a list-only popup to it and mirroring the
  combobox ARIA onto it. Because the consumer owns `isVisible`, a select does not
  auto-dismiss in this mode, which supports drill-down (e.g. folder navigation
  that appends a segment and re-queries the new directory without closing). Also
  adds an optional `anchorRef` to `useAnchoredOverlay` for anchoring a panel to an
  existing element rather than a cloned trigger.

### Patch Changes

- 64709dc: Combobox/Listbox: fix an invisible option highlight, and make Combobox
  multi-select tags persistent.

  - The option row carried a base `bg-transparent`, a plain `background-color`
    utility Tailwind emits _after_ the `bg-intent-*-surface` state tints — so at
    equal specificity it silently won every row. Combobox's keyboard cursor
    (`aria-activedescendant`) and both components' selected fills rendered with no
    background, which read as "the arrow keys do nothing". The base class no
    longer sets a background (a button is transparent by default), so the tints
    apply.
  - The row highlight also switches from `intent-neutral-surface` to
    `intent-neutral-surface-hover`: on the `surface-overlay` panel the plain tint
    is darker than the surface in every dark scheme, so even once it applied it
    read as no change. `-hover` is the visible token there.
  - Combobox multi-select (`isMultiple`) chips now render as an always-visible,
    removable tag row above the trigger instead of inside the popup, so a picked
    value stays on screen after the popup closes. Each chip shows the option's
    human label (e.g. "English", not "eng") and an ✕ remove control.

- 64709dc: Select: drop the per-component 44px min-touch-target floor so its height
  matches Button (and every other control) at the same `size`. Height now comes
  from the shared control-size/density system only — at desktop density `md` is
  40px, not 44px; touch sizing remains the density axis's job. See the
  controls-share-one-height decision.

## 2.2.0

### Minor Changes

- 47ffef6: `ColorSchemeToggle` and `ColorSchemeSwitcher` now take an `intent` prop (the same
  `IntentName` tone union `Button`/`IconButton` accept) and forward it to the underlying
  `IconButton`.

  **Intended, non-accidental default change:** `intent` defaults to `neutral`, where the
  control previously inherited `IconButton`'s `accent` default. A scheme switcher is toolbar
  chrome, so its ghost hover now renders `hover:bg-intent-neutral-surface` and its icon
  `text-intent-neutral-content` instead of accent-violet — which is what makes it read as
  chrome on real app surfaces and removes the need for consumers to override it with an
  `!important` className. `appearance` still defaults to `ghost`. Pass `intent="accent"` (or
  any tone) to restore an accent action.

## 2.1.0

### Minor Changes

- b3be03d: Add `Swatch` — a colour presented as content, with a required accessible name.

  `Badge` and `LiveStatusIndicator` both take an `intent`, so neither can show a colour the
  design system does not own and cannot name: a controller's sticker, castkit's album accent,
  a user's tag colour. `DOT_SIZE_CLASS` is exported precisely so an app can hand-roll one of
  these, and three across the fleet did — each without a name a screen reader or `getByRole`
  could read.

  `Swatch` is that dot, named. The colour is a `color` prop that lands in an inline `style`
  (the sanctioned escape hatch for a runtime value); the meaning travels in a required
  `label`; and it renders as a `role="img"` so `getByRole("img", { name })` resolves in both
  the dot-only and labelled forms. `appearance="outline"` keeps the hue and drops the fill —
  the one state a status colour cannot borrow from `intent`, for a subject that is present but
  inactive — and its own size scale is larger than `DOT_SIZE_CLASS` because a swatch is
  content, not punctuation.

  Surfaced by `sibling-app`, the fleet's newest consumer.

### Patch Changes

- Updated dependencies [bb55056]
  - @charcuterie/tokens@1.1.1

## 2.0.1

### Patch Changes

- 25cc0a8: `Dialog`'s `children` is optional again. M8 typed it as required, but the old
  chrome `Modal` extended `<dialog>`'s DOM props and so allowed a body-less
  dialog — a confirm whose question is its `heading` and whose answers are its
  `footer`, with nothing in between. That is a real shape (image-viewer's
  delete-confirm renders exactly it), so requiring `children` was an unintended
  break beyond the documented `Modal` → `Dialog` rename. Restored to optional.

## 2.0.0

### Major Changes

- 8de9c4d: M8 — the overlay rebuild and the picker family (`ui@2.0.0`, breaking).

  **Breaking:** `Modal` is now the **base layer** (portalled backdrop + dismiss + focus trap,
  no chrome). The old chrome-bearing component is renamed to **`Dialog`** verbatim, and
  `ModalSize` becomes `DialogSize`. Callers that used `heading`/`footer`/`size`/`headingLevel`
  move `Modal` → `Dialog` (props unchanged — mechanical).

  - **Overlays portal to `document.body`** instead of the platform top layer, so a panel is no
    longer clipped by an `overflow: hidden`/`transform` ancestor. New `Overlay/` foundation:
    `OverlayStack` (provider + one shared `bg-scrim`), `OverlayPanel`, `useAnchoredOverlay`.
    Stacking is portal append order at one `--layer-modal`; `OverlayStackProvider` gives N
    stacked modals one scrim and top-first dismissal.
  - `Popover`, `Menu`, `Tooltip` portalled; the `popover="manual"`/`showPopover()` machinery
    is gone, and `userEvent.keyboard("{Escape}")` now presses Escape for real.
  - New **`Listbox`** (single-select, rich options, roving focus + type-ahead) and
    **`Combobox`** (searchable, filtering, `aria-activedescendant`, loading/error/empty/footer,
    creatable, multiple chips, virtualized) — siblings of the native `Select`, which stays.
  - New runtime dependency `@tanstack/react-virtual` (MIT, US-origin) for `Combobox` windowing.
  - `Lightbox` migrates from `Modal` to `Dialog` (no behaviour change).
  - New export: `OverlayStackProvider`. Removed export: `ModalSize`.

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

- 0daa161: Add `Lightbox` — a thumbnail that opens its own full-size view, skinned over `Modal`. The thumbnail is the trigger (and carries the accessible name; the image inside it goes `alt=""`), the enlarged view is `object-contain` clamped to the viewport, and Escape / backdrop / focus-restore / scroll-lock are all inherited from `Modal`. Supports an uncontrolled default (pass `thumbnail`) and a controlled mode (`isOpen` / `onOpenChange`) for a trigger elsewhere on the page.

### Patch Changes

- Updated dependencies [cab09e5]
  - @charcuterie/tokens@1.1.0
  - @charcuterie/logic@1.1.0

## 1.0.1

### Patch Changes

- 8f78d5b: `SelectProps.options` accepts a `readonly` array.

  A consumer's options table is usually a constant, and TypeScript will not hand a `readonly`
  array to a mutable parameter — an `as const` options list failed with `TS4104` and had to be
  copied at every call site. `Select` only ever `.map`s over the list, so the mutable parameter
  was asking for a permission it never uses.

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

- Updated dependencies [8f78d5b]
  - @charcuterie/logic@1.0.1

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

### Minor Changes

- a01d7a6: Slot components nest, `FieldGroup` labels several controls, and a `LogViewer` follows after a reveal

  Two defects, both found by a real consumer rather than by this repo's own suite, and both
  of the same shape: **two components each individually correct, wrong in composition.**

  **`Field` and `Tooltip` could not nest.** Both clone onto their one child, so
  `<Field><Tooltip><input/></Tooltip></Field>` handed `Field`'s `id`, `aria-describedby`,
  `aria-invalid` and `required` to the `Tooltip` **component**, which declares none of them.
  `cloneElement` does not care, React drops them with no warning, TypeScript never sees it
  (`Children.only` returns a `ReactElement` whose props are `any`), every test passed and the
  render was pixel-identical. The only symptom was a `<label htmlFor>` pointing at an id
  nowhere in the document — the exact unnamed-textbox defect `Field` exists to prevent, this
  time produced by the library.

  The rule now is that **a slot is a pass-through**. New `SlotProps` and `mergeSlotProps`
  (both exported) define the five keys a cloning ancestor injects and how they merge:
  last-write-wins for four, and a **join** for `aria-describedby`, which is a list — a
  `Field` naming its description and its error and a `Tooltip` naming its tip is the whole
  nesting problem in one attribute, and a plain spread keeps one and loses the other. Outer
  first. It works in both orders, and the second is not symmetrical: a `Tooltip` around a
  `Field` hands down not one attribute but a working component — floating-ui's hover, focus
  and dismiss handlers and `refs.setReference` — all of which reach the control too, or the
  tip is a floating node with no trigger and no anchor.

  **New `FieldGroup`** — a `<fieldset>` + `<legend>` for one label over several controls,
  which is where `Field` cannot go: an `id` names one element and a `<label htmlFor>` points
  at one, so a `Field` over three inputs names one of them and leaves two anonymous. Six of
  mux-magic's sixteen field components are in that position. This is the one place in the
  library where `<fieldset>` is right, because here the content really is a form-control
  grouping. `error` on a group is **described, not asserted**: `aria-invalid` has no group
  form, it belongs on the control that is actually invalid, and cloning it onto every child
  would mark the valid ones invalid. That limitation is stated rather than papered over.

  **A `LogViewer` inside a collapsed `Accordion` never followed.** `AccordionSection` renders
  its panel `hidden` rather than unmounting it, deliberately — an unmounted panel loses a
  scroll position and any subscription its content opened, and the fleet's log panes are
  exactly that. A `hidden` subtree has no layout box, so the mount effect measured
  `scrollHeight 0`, wrote `scrollTop = 0`, and never ran again: neither `isFollowing` nor the
  lines change when the section opens. Measured in mux-magic on a 60-line pane —
  `scrollHeight 0` collapsed, `scrollHeight 976 / clientHeight 254 / scrollTop 0` after
  expanding — so the log opened on its **first** line. That is this component's own `}, [])`
  bug rebuilt out of two components whose individual decisions are both right, invisible to
  both of their test suites. Fixed with a `ResizeObserver` on the pane, live only while
  following: `ResizeObserver` answers "does it have a box", which is the precondition the
  measurement needs, where an `IntersectionObserver` answers "is it on screen", which is a
  different question with two wrong answers here. mux-magic's downstream `DisclosedLogViewer`
  workaround is now deletable.

  Every fix carries a regression test proven to fail without it. `SlotProps` is a `Pick` out
  of React's `InputHTMLAttributes` rather than a hand-written shape, because three of its
  five keys are booleans whose names are the DOM's and cannot take the house `is`/`has`
  prefix.

### Patch Changes

- Updated dependencies [eeb924b]
- Updated dependencies [6694053]
- Updated dependencies [a01d7a6]
  - @charcuterie/tokens@1.0.0
  - @charcuterie/logic@1.0.0

## 0.2.0

### Minor Changes

- a1fdc38: M6's nine P1 components: `Select`, `Menu`, `Tooltip`, `Toast` (with `ToastRegion`),
  `Accordion`, `Field`, `LogViewer`, `SortableTableHeader`, and `FileDropZone`.

  Additive — nothing existing changes shape. Pre-1.0 the minor is this repo's breaking
  channel, and a caret on a `0.x` pins the minor, so a consumer wanting these must move its
  range rather than resolve into them silently.

## 0.1.1

### Patch Changes

- Updated dependencies [a653015]
  - @charcuterie/tokens@0.2.0

## 0.1.0

### Minor Changes

- Initial public release of the Charcuterie fleet library: the design tokens, the five state kinds (Visibility, VisibilityGroup, SinglePicker, MultiplePicker, RovingFocus, Status), the component set, and the shared ESLint + Biome configs.

### Patch Changes

- Updated dependencies
  - @charcuterie/tokens@0.1.0
  - @charcuterie/logic@0.1.0
