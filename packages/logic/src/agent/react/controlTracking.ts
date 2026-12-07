import type { Ref } from "react"

import { getPassToken, noteControlParts } from "../marks.ts"
import {
  readAgentControlText,
  readAgentMark,
} from "../nameReader.ts"
import type {
  AgentEntryDescriptor,
  AgentRange,
} from "../types.ts"
import type {
  AgentEntryRef,
  AgentProvidedSeam,
} from "./AgentScopeContext.ts"
import type {
  AgentControlKind,
  AgentControlPart,
} from "./useAgentControl.ts"

/**
 * The work `useAgentControl` does only inside a provider: its
 * descriptor, read from the control's own element, and the ref
 * callbacks that hold that element and its parts. Only
 * `AgentRegistryProvider` reaches this module, through the seam it
 * installs, so a page that renders no provider never loads it.
 */

type Slot = AgentControlPart | "control"

/** One attachment of an element, compared by identity. */
type Attachment = { element: Element }

/**
 * A ref callback. It may get any value a ref can: a DOM element, or a
 * child's imperative handle, which may be any value at all.
 */
type TrackerCallback = (value: unknown) => undefined

/**
 * Each control's attached elements, by its latest-ref, which is its
 * own for its whole life, then by slot. Never by id: an element that
 * repeats an id must not stand in for the one the control rendered.
 */
const attachments = new WeakMap<
  AgentEntryRef,
  Map<Slot, Attachment>
>()

/** Each control's ref callback, kept while the caller's ref stays the same. */
const controlCallbacks = new WeakMap<
  AgentEntryRef,
  { callback: TrackerCallback; ref: unknown }
>()

/** The control a ref callback tracks, so its parts can find it. */
const owners = new WeakMap<object, AgentEntryRef>()

/**
 * The control each element is attached as, by identity, so a
 * component that registers its own entry for that element can read
 * the parts a `Field` around it tracks: see `readControlParts`.
 */
const controlsByElement = new WeakMap<
  Element,
  AgentEntryRef
>()

/** Each control's part callbacks, one for each part, kept for its life. */
const partCallbacks = new WeakMap<
  AgentEntryRef,
  Map<AgentControlPart, TrackerCallback>
>()

/**
 * A DOM element from any realm, such as a frame's, where `instanceof
 * Element` is false. Told by the platform's own `nodeType` getter,
 * never by the value's own property: an imperative handle may define a
 * `nodeType` of its own, or one that throws. The getter's brand check
 * throws for anything that is not a node, from any realm, which says
 * "not an element". With no DOM, as on a server, nothing is one.
 */
const getIsElement = (value: unknown): value is Element => {
  if (
    typeof value !== "object" ||
    value === null ||
    typeof Node === "undefined"
  ) {
    return false
  }

  try {
    return (
      Object.getOwnPropertyDescriptor(
        Node.prototype,
        "nodeType",
      )?.get?.call(value) === Node.ELEMENT_NODE
    )
  } catch {
    return false
  }
}

/**
 * Sets the caller's own ref as React would have, with the value React
 * gave, unchanged, once. On attach, an object gets `current` and a
 * callback gets the value, which may be any handle, `null` included,
 * and returns the cleanup to call on detach. On detach, an object gets
 * `null`, and a callback gets its cleanup, or `null` when it returned
 * none.
 */
const forward = (
  ref: Ref<unknown> | undefined,
  isAttaching: boolean,
  value: unknown,
  cleanup: unknown,
): unknown => {
  if (typeof ref === "function") {
    if (isAttaching) {
      return ref(value)
    }

    if (typeof cleanup === "function") {
      cleanup()
    } else {
      ref(null)
    }

    return undefined
  }

  if (ref) {
    // Only `current`: a React ref object gets no other field, since the
    // development server renderer seals it.
    ;(ref as { current: unknown }).current = isAttaching
      ? value
      : null
  }

  return undefined
}

/**
 * A ref callback that holds the element in `slot` for the control
 * `latest` tracks, and forwards what it gets to the caller's `ref`. It
 * returns no cleanup, so React 18 logs no warning, and React 18 and
 * React 19 both detach it with a call with `null`. Each attachment is
 * its own record, so a stale detach never removes a newer attachment.
 *
 * An imperative handle may itself be `null`, so `null` is a detach
 * only while the callback is attached: React attaches and detaches a
 * callback in turn, so a `null` handle attaches, once, and the next
 * `null` detaches it.
 *
 * Only a DOM element is held, from any realm, such as a frame's. A
 * custom child's imperative handle, which may be a number, an object,
 * or a function, is held as nothing, as a missing element is, and is
 * forwarded unchanged.
 */
const createTracker = (
  latest: AgentEntryRef,
  slot: Slot,
  ref?: Ref<unknown>,
): TrackerCallback => {
  let attachment: Attachment | undefined

  let cleanup: unknown

  let isAttached = false

  return (value) => {
    const isAttaching = value !== null || !isAttached

    isAttached = isAttaching

    const element =
      isAttaching && getIsElement(value) ? value : undefined

    const slots =
      attachments.get(latest) ?? new Map<Slot, Attachment>()

    if (attachment && slots.get(slot) === attachment) {
      slots.delete(slot)

      if (
        slot === "control" &&
        controlsByElement.get(attachment.element) === latest
      ) {
        controlsByElement.delete(attachment.element)
      }
    }

    attachment = element ? { element } : undefined

    if (attachment) {
      slots.set(slot, attachment)

      if (slot === "control") {
        controlsByElement.set(attachment.element, latest)
      }
    }

    if (slots.size > 0) {
      attachments.set(latest, slots)
    } else {
      attachments.delete(latest)
    }

    cleanup = forward(ref, isAttaching, value, cleanup)

    return undefined
  }
}

const isTrue = (element: Element, name: string) =>
  element.getAttribute(name) === "true"

/** A finite number from an attribute, or `undefined`. */
const toNumber = (text: string | null) => {
  const number =
    text === null || text.trim() === ""
      ? Number.NaN
      : Number(text)

  return Number.isFinite(number) ? number : undefined
}

/** The value the element shows, as its kind's wire shape. */
const readValue = (
  kind: AgentControlKind,
  element: Element,
): unknown => {
  switch (kind) {
    case "checkbox":
      // An `<input>` holds its own checkedness; a `role="switch"`
      // button says it with `aria-checked`.
      return "checked" in element
        ? element.checked === true
        : isTrue(element, "aria-checked")
    case "link":
      return element.getAttribute("href") ?? undefined
    case "number": {
      // A number `<input>` holds its own number; a `role="slider"`
      // says it with `aria-valuenow`. An empty field has no value.
      const number =
        "valueAsNumber" in element
          ? Number(element.valueAsNumber)
          : toNumber(element.getAttribute("aria-valuenow"))

      return number !== undefined && Number.isFinite(number)
        ? number
        : undefined
    }
    default:
      return String((element as { value?: unknown }).value)
  }
}

const readRange = (
  element: Element,
  step: number | undefined,
): AgentRange => {
  const min = toNumber(
    element.getAttribute("min") ??
      element.getAttribute("aria-valuemin"),
  )

  const max = toNumber(
    element.getAttribute("max") ??
      element.getAttribute("aria-valuemax"),
  )

  const ownStep =
    step ?? toNumber(element.getAttribute("step"))

  return {
    ...(min === undefined ? {} : { min }),
    ...(max === undefined ? {} : { max }),
    ...(ownStep === undefined ? {} : { step: ownStep }),
  }
}

/** The `<input>` types whose value is free text. */
const TEXT_INPUT_TYPES = new Set([
  "email",
  "password",
  "search",
  "tel",
  "text",
  "url",
])

/**
 * Every `<input>` type HTML knows. Any other value, `""` included,
 * renders a text input, as a missing one does.
 */
const INPUT_TYPES = new Set([
  ...TEXT_INPUT_TYPES,
  "button",
  "checkbox",
  "color",
  "date",
  "datetime-local",
  "file",
  "hidden",
  "image",
  "month",
  "number",
  "radio",
  "range",
  "reset",
  "submit",
  "time",
  "week",
])

/**
 * A part's text, from its own sources, with hidden text removed, or
 * `undefined`. A part that points at text outside it, or sits in a
 * region its control is not in, gives none.
 */
const readPartText = (
  control: Element,
  part: Element | undefined,
) =>
  (part && readAgentControlText(control, part, []).text) ||
  undefined

export const CONTROL_TRACKING: Pick<
  AgentProvidedSeam,
  | "describeControl"
  | "readControlParts"
  | "toNativeControlKind"
  | "trackControl"
  | "trackControlPart"
> = {
  describeControl: (
    { component, kind, step },
    getLatest,
  ): AgentEntryDescriptor => {
    /*
     * The elements, captured once a read. A read calls `getElement`
     * first, once, and then the other fields, with no page callback
     * between, so every field reads the same elements.
     */
    let element: Element | undefined

    let description: Element | undefined

    let error: Element | undefined

    let label: Element | undefined

    const requireElement = () => {
      if (!element) {
        throw new Error("An agent read is missing a part.")
      }

      return element
    }

    return {
      component,
      // Read from the element: what a person sees and what a form
      // submits.
      getDescription: () =>
        readPartText(requireElement(), description),
      getElement: () => {
        const slots = attachments.get(getLatest())

        element = slots?.get("control")?.element

        description = slots?.get("description")?.element

        error = slots?.get("error")?.element

        label = slots?.get("label")?.element

        // One that is missing fails closed: the read withholds the
        // entry rather than read it without its marks.
        const own = requireElement()

        // A read that finds the entry secret keeps all of its
        // description's and error's text private, never reading it.
        noteControlParts(
          [description, error].filter(
            (part) => part !== undefined,
          ),
        )

        return own
      },
      getError: () => readPartText(requireElement(), error),
      getHasError: () => error !== undefined,
      getIsDisabled: () => {
        const own = requireElement()

        // `inert` on any element it renders under in the composed
        // tree, a shadow host's included.
        return (
          own.matches(":disabled") ||
          isTrue(own, "aria-disabled") ||
          readAgentMark(own, "[inert]")
        )
      },
      getIsReadOnly: () => {
        const own = requireElement()

        return (
          (own as { readOnly?: unknown }).readOnly ===
            true || isTrue(own, "aria-readonly")
        )
      },
      kind,
      // Always the element's own name, from its own sources in the
      // DOM, its label part included, with hidden text removed: a label
      // prop's text names the control only where the page shows it.
      getLabel: () => {
        const own = requireElement()

        return readAgentControlText(
          own,
          own,
          label ? [label] : [],
        ).text
      },
      ownership: "dom",
      ...(kind === "number"
        ? {
            getRange: () =>
              readRange(requireElement(), step),
          }
        : {}),
      // A button has no value.
      ...(kind === "button"
        ? {}
        : {
            read: () => readValue(kind, requireElement()),
          }),
    }
  },
  readControlParts: (element) => {
    // Inside a read only, as a descriptor callback: a call anywhere
    // else would read parts no read checks.
    if (getPassToken() === null) {
      throw new Error(
        "readAgentControlParts runs only inside an agent read.",
      )
    }

    const slots = attachments.get(
      controlsByElement.get(element) as AgentEntryRef,
    )

    const description = slots?.get("description")?.element

    const error = slots?.get("error")?.element

    // As a tracked control's `getElement` does: a read that finds the
    // entry secret keeps all of their text private, never reading it.
    noteControlParts(
      [description, error].filter(
        (part) => part !== undefined,
      ),
    )

    return {
      getDescription: () =>
        readPartText(element, description),
      getError: () => readPartText(element, error),
      getHasError: () => error !== undefined,
    }
  },
  toNativeControlKind: (control, slotProps) => {
    const element =
      typeof control === "object" && control !== null
        ? (control as { props?: unknown; type?: unknown })
        : undefined

    if (element?.type === "textarea") {
      return "text"
    }

    if (element?.type !== "input") {
      return null
    }

    // The clone's precedence: a `type` the spread copies, an own and
    // enumerable one, wins, even one whose value is `undefined`, which
    // renders a text input.
    const type =
      slotProps &&
      Object.prototype.propertyIsEnumerable.call(
        slotProps,
        "type",
      )
        ? (slotProps as { type?: unknown }).type
        : (element.props as { type?: unknown } | null)?.type

    // As the browser reads it: ASCII letters in any case, as HTML
    // folds an enumerated attribute, and a type HTML does not know is
    // text. `toLowerCase` would fold a Kelvin sign into `k`.
    const named = String(type ?? "text").replace(
      /[A-Z]/g,
      (letter) => letter.toLowerCase(),
    )

    const inputType = INPUT_TYPES.has(named)
      ? named
      : "text"

    return inputType === "number"
      ? "number"
      : TEXT_INPUT_TYPES.has(inputType)
        ? "text"
        : null
  },
  trackControl: (latest, ref) => {
    const kept = controlCallbacks.get(latest)

    if (kept && kept.ref === ref) {
      return kept.callback
    }

    const callback = createTracker(
      latest,
      "control",
      ref as Ref<unknown> | undefined,
    )

    controlCallbacks.set(latest, { callback, ref })

    owners.set(callback, latest)

    return callback
  },
  trackControlPart: (control, part) => {
    // A ref this module never made, such as a caller's own outside a
    // provider, tracks nothing.
    const latest =
      typeof control === "function"
        ? owners.get(control)
        : undefined

    if (!latest) {
      return undefined
    }

    const parts =
      partCallbacks.get(latest) ??
      new Map<AgentControlPart, TrackerCallback>()

    partCallbacks.set(latest, parts)

    const callback =
      parts.get(part) ?? createTracker(latest, part)

    parts.set(part, callback)

    return callback
  },
}
