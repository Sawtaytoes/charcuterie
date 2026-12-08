/**
 * A strict consumer of what phase 5b of the agent bridge adds: the
 * seam's control hooks and their types, and `useButtonElement` at
 * `Button`'s source path. These exist only at this head, so
 * `publishedTypes.test.ts` compiles this file against the head alone.
 * Each type is pinned exactly, so a change to one is a decision, not
 * an accident, once it publishes.
 *
 * It also pins the `ref` each forwarding control's props type names,
 * read from the props, as a consumer extracts it.
 */

import type {
  AgentControl,
  AgentControlKind,
  AgentControlPart,
  AgentKind,
  AgentNativeControlKind,
} from "@charcuterie/logic/agent/react"
import {
  type trackAgentControlPart,
  useAgentControl,
  type useBuiltAgentControl,
  type useNativeAgentControl,
} from "@charcuterie/logic/agent/react"
import type {
  ButtonLinkProps,
  IconButtonProps,
  UnstyledLinkProps,
} from "@charcuterie/ui"
import type {
  ButtonProps,
  useButtonElement,
} from "@charcuterie/ui/src/Button/Button.tsx"
import type { ComponentProps, ReactNode, Ref } from "react"

/** `true` only when `Actual` and `Expected` are exactly one type. */
type IsExact<Actual, Expected> =
  (<Probe>() => Probe extends Actual ? 1 : 2) extends <
    Probe,
  >() => Probe extends Expected ? 1 : 2
    ? true
    : false

export const areControlTypesExact: [
  IsExact<
    AgentControlKind,
    Extract<
      AgentKind,
      "button" | "checkbox" | "link" | "number" | "text"
    >
  >,
  IsExact<AgentNativeControlKind, "number" | "text">,
  IsExact<
    AgentControlPart,
    "description" | "error" | "label"
  >,
  IsExact<
    AgentControl,
    {
      component: string
      kind: AgentControlKind
      step?: number
    }
  >,
] = [true, true, true, true]

export const areControlHooksExact: [
  IsExact<
    typeof useAgentControl,
    <ControlElement extends Element>(
      ref: Ref<ControlElement> | undefined,
      component: string,
      kind: AgentControlKind | null,
      step?: number,
    ) => Ref<ControlElement> | undefined
  >,
  IsExact<
    typeof useBuiltAgentControl,
    <ControlElement extends Element>(
      ref: Ref<ControlElement> | undefined,
      build: () => AgentControl | null,
    ) => Ref<ControlElement> | undefined
  >,
  // Phase 5c adds the optional `hasParts`: a 2.17.0 call, with four
  // arguments, compiles and behaves as before.
  IsExact<
    typeof useNativeAgentControl,
    <ControlElement extends Element>(
      ref: Ref<ControlElement> | undefined,
      component: string,
      control: unknown,
      slotProps: object,
      hasParts?: boolean,
    ) => Ref<ControlElement> | undefined
  >,
  IsExact<
    typeof trackAgentControlPart,
    (
      control: unknown,
      part: AgentControlPart,
    ) =>
      | ((element: Element | null) => undefined)
      | undefined
  >,
  IsExact<
    typeof useButtonElement,
    (
      props: ButtonProps,
      component: string,
      kind?: "button" | null,
    ) => ReactNode
  >,
] = [true, true, true, true, true]

/** Each forwarding control's `ref`, extracted from its props. */
export const areControlRefsExact: [
  IsExact<
    IconButtonProps["ref"],
    ComponentProps<"button">["ref"]
  >,
  IsExact<
    ButtonLinkProps["ref"],
    ComponentProps<"a">["ref"]
  >,
  IsExact<
    UnstyledLinkProps["ref"],
    ComponentProps<"a">["ref"]
  >,
] = [true, true, true]

/** A consumer's own control, with an annotated return type. */
export const SaveButton = ({
  ref,
}: {
  ref?: Ref<HTMLButtonElement>
}): ReactNode => (
  <button
    ref={useAgentControl(ref, "SaveButton", "button")}
    type="button"
  >
    Save
  </button>
)
