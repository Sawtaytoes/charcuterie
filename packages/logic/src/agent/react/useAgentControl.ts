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

/** A control's element parts, other than the control itself. */
export type AgentControlPart = "description" | "error"

/** What `useBuiltAgentControl`'s builder returns. */
export type AgentControl = {
  component: string
  kind: AgentControlKind
  /**
   * A string label prop, when the component has one, such as
   * `Field`'s. **Author text**: no user data and no text from a hidden
   * region. Without it, the name is the element's accessible name,
   * with hidden text removed.
   */
  label?: string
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
  kind?: AgentControlKind,
  step?: number,
): Ref<ControlElement> | undefined => {
  const scope = useContext(AgentScopeContext)

  const control = scope
    ? typeof input === "function"
      ? input()
      : {
          component: input,
          kind: kind as AgentControlKind,
          ...(step === undefined ? {} : { step }),
        }
    : null

  // A builder that returns `null` registers nothing, as outside a
  // provider: a `Field` around a control that registers itself.
  const active = control && scope

  const seam = active && readProvidedSeam()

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

  return seam
    ? (seam.trackControl(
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
 * Inside an `AgentRegistryProvider`, the returned ref is a callback,
 * the same one while `ref` stays the same, that holds the element by
 * its ref and passes it on to `ref` as React would. The entry reads
 * the element when an agent reads: its name, with hidden text
 * removed; its value (`checked` or `aria-checked`, `value`,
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
  kind: AgentControlKind,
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
 * A ref callback for a part of a control, such as the element that
 * holds its error, from the ref `useAgentControl` returned. The entry
 * reads the part's text, with hidden text removed, as its
 * `description` or its `error`; a secret entry reports only whether
 * it has an error.
 *
 * `undefined` for any other ref, such as the caller's own ref that the
 * hook returns outside a provider, so a part tracks nothing there.
 */
export const trackAgentControlPart = (
  control: unknown,
  part: AgentControlPart,
): ((element: Element | null) => undefined) | undefined =>
  peekProvidedSeam()?.trackControlPart(control, part)

/**
 * The kind a native control registers as, from the element a component
 * is about to render: `text` for a `<textarea>` or an `<input>` of a
 * text type (`text`, `search`, `email`, `url`, `tel`, or `password`),
 * `number` for a number `<input>`, and `null` for anything else, such as
 * a checkbox `<input>` or a component. `type`, when given, is the type
 * the element renders with in place of its own.
 *
 * For `useBuiltAgentControl`'s builder, which runs only inside a
 * provider. On a page that has rendered no provider, it is `null`: the
 * code that tells the kinds apart arrives with the provider.
 */
export const toNativeAgentControlKind = (
  control: unknown,
  type?: string,
): AgentNativeControlKind | null =>
  peekProvidedSeam()?.toNativeControlKind(control, type) ??
  null
