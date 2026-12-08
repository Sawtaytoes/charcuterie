import type { Ref } from "react"
import { useContext } from "react"

import type {
  AgentEntryDescriptor,
  AgentKind,
} from "../types.ts"
import type { AgentEntryRef } from "./AgentScopeContext.ts"
import {
  AgentScopeContext,
  peekProvidedSeam,
  readProvidedSeam,
} from "./AgentScopeContext.ts"
import {
  useScopedLatestRef,
  useSeamLayoutEffect,
} from "./useSeamEffects.ts"

/** The kinds a DOM-owned control registers as. */
export type AgentControlKind = Extract<
  AgentKind,
  "button" | "checkbox" | "link" | "number" | "text"
>

/** The kinds a native `<input>` or `<textarea>` registers as. */
export type AgentNativeControlKind = Extract<
  AgentControlKind,
  "number" | "text"
>

/**
 * A control's element parts, other than the control itself. A `label`
 * is the element the component renders as the control's own label and
 * points `aria-labelledby` at, such as a switch's label beside it.
 */
export type AgentControlPart =
  | "description"
  | "error"
  | "label"

/**
 * The description and error a `Field` tracks for a control that
 * registers its own entry: see `readAgentControlParts`.
 */
export type AgentControlParts = Required<
  Pick<
    AgentEntryDescriptor,
    "getDescription" | "getError" | "getHasError"
  >
>

/** What `useBuiltAgentControl`'s builder returns. */
export type AgentControl = {
  component: string
  kind: AgentControlKind
  /** `number` only: the step, when the element cannot say it. */
  step?: number
}

/**
 * The registration both control hooks share: one context read, one
 * ref, and two layout effects, as `useAgentEntry` calls. Outside a
 * provider it calls nothing else, builds nothing, and returns `ref`
 * itself.
 */
const useControlRegistration = <
  ControlElement extends Element,
>(
  ref: Ref<ControlElement> | undefined,
  input: string | (() => AgentControl | null),
  kind?: AgentControlKind | null,
  step?: number,
  native?: unknown,
  slotProps?: object,
  hasParts?: boolean,
): Ref<ControlElement> | undefined => {
  const scope = useContext(AgentScopeContext)

  // A native control's kind is told apart inside a provider only, by
  // code the provider brings.
  const ownKind =
    scope && native !== undefined
      ? readProvidedSeam().toNativeControlKind(
          native,
          slotProps,
        )
      : kind

  const control = scope
    ? typeof input === "function"
      ? input()
      : ownKind
        ? {
            component: input,
            kind: ownKind,
            ...(step === undefined ? {} : { step }),
          }
        : null
    : null

  // A builder that returns `null`, or a `null` kind, registers nothing,
  // as outside a provider: a `Field` around a control that registers
  // itself, or a trigger whose composite registers later.
  const active = control && scope

  const seam = active && readProvidedSeam()

  // A `Field` around a child that is not a native control, such as a
  // `Picker`, registers nothing. Only when the field has a description
  // or an error does it hold the element its ref reaches, inside a
  // provider, so the child's own entry can read them: see
  // `readAgentControlParts`. Otherwise the caller's ref comes back.
  const host =
    scope && native !== undefined && !control && hasParts
      ? readProvidedSeam()
      : null

  // The descriptor finds this control's elements by its latest-ref,
  // which the next hook makes, and reads them only after a commit.
  let latest: AgentEntryRef | undefined

  const descriptor: AgentEntryDescriptor | undefined =
    seam && control
      ? seam.describeControl(
          control,
          () => latest as AgentEntryRef,
        )
      : undefined

  latest = useScopedLatestRef(
    active,
    descriptor,
  ) as AgentEntryRef

  useSeamLayoutEffect(
    () =>
      active
        ? readProvidedSeam().registerEntry(
            active,
            latest as AgentEntryRef,
            null,
          )
        : undefined,
    [active, latest],
  )

  const tracker = seam || host

  return tracker
    ? (tracker.trackControl(
        latest,
        ref,
      ) as Ref<ControlElement>)
    : ref
}

/**
 * Registers a DOM-owned control: a button, a link, a checkbox, a text
 * field, or a number, whose value the element holds. Returns the ref
 * to put on that element.
 *
 * A `null` kind registers nothing, inside a provider too, and returns
 * `ref` itself: for an element that renders a control some other
 * entry speaks for.
 *
 * Inside an `AgentRegistryProvider`, the returned ref is a callback,
 * the same one while `ref` stays the same, that holds the element by
 * its ref and passes it on to `ref` as React would. The entry reads
 * the element when an agent reads: its name, from the DOM, with hidden
 * text removed; its value (`checked` or `aria-checked`, `value`,
 * `valueAsNumber` or `aria-valuenow`, or `href`); whether it is
 * disabled (`:disabled`, `aria-disabled`, or inside `inert`) or read
 * only (`readOnly` or `aria-readonly`); and a number's range. A
 * password field, or a secret `autocomplete`, is secret.
 *
 * Outside a provider, it returns `ref` itself, and does no more work
 * than `useAgentEntry`: one context read, one ref, and two layout
 * effects. The arguments are plain values, so a list of links builds
 * nothing for each link.
 */
export const useAgentControl = <
  ControlElement extends Element,
>(
  ref: Ref<ControlElement> | undefined,
  component: string,
  kind: AgentControlKind | null,
  step?: number,
): Ref<ControlElement> | undefined =>
  useControlRegistration(ref, component, kind, step)

/**
 * `useAgentControl`, with a function that returns the control in
 * place of the arguments. Inside a provider, it is called once a
 * render; outside one, never. Returning `null` registers nothing,
 * and the hook returns `ref` itself.
 */
export const useBuiltAgentControl = <
  ControlElement extends Element,
>(
  ref: Ref<ControlElement> | undefined,
  build: () => AgentControl | null,
): Ref<ControlElement> | undefined =>
  useControlRegistration(ref, build)

/**
 * `useAgentControl` for a native control a component renders by
 * cloning `control`, a React element, with `slotProps` spread over its
 * props, as `Field` does. It registers the element the clone renders:
 * a `<textarea>`, or an `<input>` of type `text`, `search`, `email`,
 * `url`, `tel`, or `password`, as `text`, and a number `<input>` as
 * `number`. Anything else registers nothing, and the hook returns
 * `ref`, unless `hasParts` is `true`: the caller tracks a description
 * or an error for the element, with `trackAgentControlPart`. Then,
 * inside a provider, it returns a ref callback that passes the element
 * on to `ref` and holds it, so those parts belong to that element, for
 * a child that registers its own entry, such as a `Picker`, to read
 * through `readAgentControlParts`.
 *
 * The type is the one the clone renders: `slotProps.type` whenever
 * `slotProps` has an **own, enumerable** `type` key, the one a spread
 * copies, even one whose value is `undefined`, which renders a text
 * input; otherwise the element's own. An inherited or non-enumerable
 * `type` is not copied, so the element's own wins. The type is read
 * as the browser reads it: ASCII letters in any case, and a type HTML
 * does not know, `""` included, is text. Both are plain values, so
 * outside a provider the hook builds nothing, and the code that tells
 * the kinds apart arrives with the provider.
 */
export const useNativeAgentControl = <
  ControlElement extends Element,
>(
  ref: Ref<ControlElement> | undefined,
  component: string,
  control: unknown,
  slotProps: object,
  hasParts?: boolean,
): Ref<ControlElement> | undefined =>
  useControlRegistration(
    ref,
    component,
    null,
    undefined,
    control,
    slotProps,
    hasParts,
  )

/**
 * A ref callback for a part of a control, such as the element that
 * holds its error, from the ref `useAgentControl` returned. The entry
 * reads a description or error part as its own rendered text, with
 * hidden and marked text removed: no `aria-labelledby`, `aria-label`,
 * or `alt` on it or inside it is followed. A secret entry reports only
 * whether it has an error. A part under `data-agent-secret` or
 * `data-agent-hidden`, or inside a masked place, that the control is
 * not under too gives nothing. A `label` part is one of the control's
 * own name sources: the control may point `aria-labelledby` at it. Any
 * other element a control's name points at withholds the name whole
 * (see `names.ts`).
 *
 * `undefined` for any other ref, such as the caller's own ref that the
 * hook returns outside a provider, so a part tracks nothing there.
 * Call it only when the hook returned a ref, as
 * `controlRef && trackAgentControlPart(controlRef, "error")`, so a page
 * with no provider does no more than test that ref.
 */
export const trackAgentControlPart = (
  control: unknown,
  part: AgentControlPart,
): ((element: Element | null) => undefined) | undefined =>
  peekProvidedSeam()?.trackControlPart(control, part)

/**
 * The description and error parts a `Field` tracks for `element`, the
 * element its ref reached, for a component that registers its own
 * entry for that element, such as a `Picker` whose trigger a `Field`
 * labels. Call it from the entry's `getElement`, once a read, and use
 * what it returns for `getDescription`, `getError`, and `getHasError`:
 * as for a `Field`'s own text control, a secret entry reports only
 * whether it has an error, all of the parts' text stays private, and a
 * part outside the control's own sources gives nothing. An element no
 * `Field` tracks has no description and no error. It runs only inside
 * an agent read, as a descriptor callback: anywhere else, before or
 * after a provider renders, it throws.
 */
export const readAgentControlParts = (
  element: Element,
): AgentControlParts =>
  readProvidedSeam().readControlParts(element)
