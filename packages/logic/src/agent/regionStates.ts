/**
 * Whether each `content-visibility: auto` region skips its content, as
 * Chromium last said through `contentvisibilityautostatechange`. A
 * region that renders no element with a box, such as one holding text
 * alone, cannot be asked through `checkVisibility`, so this is its only
 * source.
 *
 * Chromium fires the event on the region after a rendering update,
 * each time the region starts or stops skipping, and once for its
 * first state, skipped or not, when it is inserted or first gets
 * `content-visibility: auto`. It fires nothing when the region is
 * removed, or when a reinsertion or a change of the property leaves the
 * state as it was, so the last state recorded stays right. The event
 * is not composed: a listener on the document never hears a region in a
 * shadow root, so each root gets its own listener. A region that
 * settled before its document or root was listened to has no state
 * until it next changes.
 */

const EVENT_TYPE = "contentvisibilityautostatechange"

const skippedByRegion = new WeakMap<Element, boolean>()

/** The documents and shadow roots listened to, each once. */
const listenedRoots = new WeakSet<Node>()

/** Counts every state recorded, so a read can tell one came during it. */
let stateVersion = 0

const recordState = (event: Event) => {
  const { skipped } = event as { skipped?: unknown }

  // Only the browser's own: page code can dispatch an event of this
  // type, with any `skipped`, during a read.
  if (
    !event.isTrusted ||
    typeof skipped !== "boolean" ||
    event.target === null ||
    (event.target as { nodeType?: unknown }).nodeType !== 1
  ) {
    return
  }

  skippedByRegion.set(event.target as Element, skipped)

  stateVersion += 1
}

/**
 * Listens to the region states in a document or a shadow root, once.
 * Never removed: the bridge has no end, and each listener only records.
 */
export const listenToRegionStates = (
  root: Document | ShadowRoot,
) => {
  if (listenedRoots.has(root)) {
    return
  }

  listenedRoots.add(root)

  root.addEventListener(EVENT_TYPE, recordState, {
    capture: true,
  })
}

/**
 * Whether Chromium last said `region` skips its content: `undefined`
 * when it has said nothing since its root was listened to.
 */
export const readRegionSkipped = (
  region: Element,
): boolean | undefined => skippedByRegion.get(region)

/** A number that changes each time a region's state is recorded. */
export const readRegionStateVersion = () => stateVersion
