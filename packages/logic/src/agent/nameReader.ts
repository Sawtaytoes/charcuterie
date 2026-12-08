/**
 * `readAgentName`, as the seam exports it: a delegate to the name
 * computation in `names.ts`, which the **engine** installs when an app
 * creates a bridge.
 *
 * A name is needed only inside an agent read, and only the engine runs
 * one. So the computation ships with the engine, which an app can load
 * late, and a component that registers through the seam pays for this
 * delegate alone. Framework-free.
 */

/**
 * A name an agent may see, and whether hidden text was left out of
 * it. `text` is `""` when nothing shown names the element. Then
 * `hasHiddenText` tells the two cases apart:
 *
 * - **`true`**: text names it, but that text is hidden. Treat what it
 *   names as hidden too: a choice whose name is hidden is a hidden
 *   choice, and its value, which an app often builds from the same
 *   text, must not reach an agent.
 * - **`false`**: nothing names it. An agent cannot ask for it by name,
 *   and `expectAgentNamesUnique` reports it to the author.
 */
export type AgentName = {
  hasHiddenText: boolean
  text: string
}

type NameReader = (
  element: Element,
  excluding?: Element,
) => AgentName

let installed: NameReader | null = null

/** Called by `createAgentBridge`, so every read can name what it reads. */
export const installNameReader = (reader: NameReader) => {
  installed = reader
}

/**
 * The element's name, as an agent may see it: its accessible name,
 * built from shown text only, with whitespace collapsed, and whether
 * hidden text was left out. See `AgentName`, and `names.ts` for the
 * rules.
 *
 * **Call it only from a descriptor callback**, such as `getChoices`
 * or a place's `getLabel`, and never for display or for identity.
 * There it runs inside a read, and the read logs every source of the
 * name and checks each one again at its end. The computation ships
 * with the engine, `@charcuterie/logic/agent`, so until an app creates
 * a bridge, which every read needs, the text is `""` and counts as
 * hidden.
 *
 * A closed shadow root's slots are found through the roots its
 * region names: see `getShadowRoots` on `AgentRegion`.
 */
export const readAgentName = (
  element: Element,
): AgentName =>
  // Before a bridge exists, nothing can be known, so it counts as
  // hidden. A new object each call, so no caller can change another's.
  installed
    ? installed(element)
    : { hasHiddenText: true, text: "" }

/**
 * `readAgentName`, leaving `excluding` out of the name whole: call it
 * only from a descriptor callback, as `readAgentName`.
 *
 * `excluding` is an element strictly inside `element`, in the composed
 * tree, that the name leaves out whole. The name never reads it, or
 * any element or text under it, by any route: not through `element`'s
 * content, even where a slot forwards it into another slot, not as an
 * `aria-labelledby` target, and not as a `<label>`.
 * So none of that text is shown, none counts as hidden, none is kept
 * to withhold a value that spells it, and none is checked again at the
 * end of the read. A target or label that is it or under it is
 * dropped as if `element` did not name it; when every
 * `aria-labelledby` target is dropped, the name comes from the next
 * source, as with no `aria-labelledby`. Any other `excluding`, such as
 * `element` itself or an element outside it, excludes nothing. It is
 * for a component's own decoration that Chromium leaves out of the
 * name too, such as a selected option's `aria-hidden` check mark,
 * which would otherwise make an option with no other text read as a
 * hidden choice.
 */
export const readAgentNameExcluding = (
  element: Element,
  excluding: Element,
): AgentName =>
  installed
    ? installed(element, excluding)
    : { hasHiddenText: true, text: "" }

type ControlTextReader = (
  control: Element,
  source: Element,
  labelParts: readonly Element[],
) => AgentName

let installedControlText: ControlTextReader | null = null

/** Called by `createAgentBridge`, so a tracked control can read its own text. */
export const installControlTextReader = (
  reader: ControlTextReader,
) => {
  installedControlText = reader
}

/**
 * For the seam's own control tracking only, never exported from it: a
 * control's text from its own sources. With `source` the control, it
 * is the control's name, with `labelParts`, the label elements its
 * component tracks, as its own sources; with `source` one of its
 * parts, it is that part's text. See `readControlText` in `names.ts`.
 * Before a bridge exists, the text is `""` and counts as hidden.
 */
export const readAgentControlText = (
  control: Element,
  source: Element,
  labelParts: readonly Element[],
): AgentName =>
  installedControlText
    ? installedControlText(control, source, labelParts)
    : { hasHiddenText: true, text: "" }

type MarkReader = (
  element: Element,
  selectors: string,
) => boolean

let installedMarks: MarkReader | null = null

/** Called by `createAgentBridge`, so a read can find a mark above an element. */
export const installMarkReader = (reader: MarkReader) => {
  installedMarks = reader
}

/**
 * Whether `element`, or an element it renders under in the **composed
 * tree**, matches `selectors`: across shadow roots, through the slots
 * a node is assigned to, and up through a same-origin frame, as the
 * engine's own mark checks read. For a descriptor callback only, as
 * `readAgentName`. Before a bridge exists it is `true`, so a check
 * such as `inert` fails closed.
 */
export const readAgentMark = (
  element: Element,
  selectors: string,
): boolean =>
  installedMarks ? installedMarks(element, selectors) : true
