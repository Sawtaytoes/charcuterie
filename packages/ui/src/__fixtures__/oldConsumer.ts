/**
 * A strict consumer written against the published API:
 * `@charcuterie/logic` 2.14.0 and `@charcuterie/ui` 4.31.1. It
 * compiles against those declarations, and `publishedTypes.test.ts`
 * checks it still compiles against this head. A props type that
 * becomes required, optional, or a union where it was not breaks it.
 *
 * Kept out of `dist` by `tsconfig.build.json`.
 */

import type { AgentOutputChoice } from "@charcuterie/logic/agent"
import type { AgentPlaceScopeProps } from "@charcuterie/logic/agent/react"
import type { AccordionSectionProps } from "@charcuterie/ui/src/Accordion/AccordionSection.tsx"

/** A wrapper that extends the place props: an interface needs a known shape. */
export interface TitledPlaceProps
  extends AgentPlaceScopeProps {
  hint: string
}

/** Reads `label` as text, as a required `string` allows. */
export const toPlaceTitle = (props: TitledPlaceProps) =>
  `${props.label.toUpperCase()}: ${props.hint}`

/** Reads `value` as text, as a required `string` allows. */
export const toChoiceText = (choice: AgentOutputChoice) =>
  choice.value.toUpperCase()

/** A section built from the props 4.31.1 requires, and no others. */
export const sectionProps: AccordionSectionProps = {
  headingLevel: 3,
  id: "billing",
  isExpanded: false,
  item: {
    content: null,
    key: "billing",
    label: "Billing",
  },
  onToggle: () => undefined,
  panelId: "billing-panel",
  register: () => () => undefined,
}
