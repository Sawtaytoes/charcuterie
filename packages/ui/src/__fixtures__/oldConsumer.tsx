/**
 * A strict consumer written against the published API:
 * `@charcuterie/logic` 2.14.0 and `@charcuterie/ui` 4.31.1. It
 * compiles against those declarations, and `publishedTypes.test.ts`
 * checks it still compiles against this head.
 *
 * Every export this branch changed has a usage here, in the shapes
 * consumers write: a wrapper with its return type annotated, an
 * `interface` that extends each props type, each field that was
 * required read as its non-optional type, and each props object
 * passed to its component. A type that becomes required, optional,
 * narrower, or a union where it was not breaks it.
 *
 * Kept out of `dist` by `tsconfig.build.json`.
 */

import type {
  AgentBridge,
  AgentEntryDescriptor,
  AgentOutputChoice,
  AgentOutputEntry,
  AgentQueryResult,
  AgentRegionDescriptor,
  AgentRegistry,
  AgentSnapshotEntry,
} from "@charcuterie/logic/agent"
import {
  createAgentBridge,
  REDACTED,
} from "@charcuterie/logic/agent"
import type {
  AgentCompositeScopeProps,
  AgentPlaceScopeProps,
  AgentRegionProps,
} from "@charcuterie/logic/agent/react"
import {
  AgentCompositeScope,
  AgentPlaceScope,
  AgentRegion,
  useAgentEntry,
} from "@charcuterie/logic/agent/react"
import type {
  AccordionItem,
  AccordionProps,
  RadioGroupProps,
  RadioItem,
  SegmentedControlProps,
  SegmentedItem,
  TabsPanelProps,
  TabsProps,
} from "@charcuterie/ui"
import {
  Accordion,
  RadioGroup,
  SegmentedControl,
  Tabs,
} from "@charcuterie/ui"
import type {
  AccordionHeadingLevel,
  AccordionProps as SourceAccordionProps,
} from "@charcuterie/ui/src/Accordion/Accordion.tsx"
import { Accordion as SourceAccordion } from "@charcuterie/ui/src/Accordion/Accordion.tsx"
import type { AccordionSectionProps } from "@charcuterie/ui/src/Accordion/AccordionSection.tsx"
import { AccordionSection } from "@charcuterie/ui/src/Accordion/AccordionSection.tsx"
import type { RadioGroupProps as SourceRadioGroupProps } from "@charcuterie/ui/src/RadioGroup/RadioGroup.tsx"
import { RadioGroup as SourceRadioGroup } from "@charcuterie/ui/src/RadioGroup/RadioGroup.tsx"
import type { SegmentedControlProps as SourceSegmentedControlProps } from "@charcuterie/ui/src/SegmentedControl/SegmentedControl.tsx"
import { SegmentedControl as SourceSegmentedControl } from "@charcuterie/ui/src/SegmentedControl/SegmentedControl.tsx"
import { PanelTabs } from "@charcuterie/ui/src/Tabs/PanelTabs.tsx"
import type {
  AgentQueries as SourceAgentQueries,
  AgentTarget as SourceAgentTarget,
} from "@charcuterie/ui/src/testing/index.ts"
import {
  expectAgentDrivable as sourceExpectAgentDrivable,
  expectHiddenFromAgents as sourceExpectHiddenFromAgents,
} from "@charcuterie/ui/src/testing/index.ts"
import type {
  AgentQueries,
  AgentTarget,
} from "@charcuterie/ui/testing"
import {
  expectAgentDrivable,
  expectHiddenFromAgents,
} from "@charcuterie/ui/testing"
import type { ComponentProps, ReactNode } from "react"

// `@charcuterie/logic/agent`

/** A wrapper whose return type says it returns nothing. */
export const useSaveEntry = (
  entry: AgentEntryDescriptor,
): void => useAgentEntry(entry)

export interface ShadowRegionDescriptor
  extends AgentRegionDescriptor {
  name: string
}

export const registerShadowRegion = (
  registry: AgentRegistry,
  descriptor: ShadowRegionDescriptor,
): void => {
  registry.registerRegion(descriptor)
}

export interface LabeledChoice extends AgentOutputChoice {
  hint: string
}

export const toChoiceText = (
  choice: LabeledChoice,
): string =>
  `${choice.label.toUpperCase()} ${choice.value.toUpperCase()} ${choice.hint}`

export const isRedacted = (value: string): boolean =>
  value === REDACTED

export const toQueryError = (
  result: AgentQueryResult,
): string | null =>
  "error" in result ? result.error.toUpperCase() : null

export interface TaggedSnapshotEntry
  extends AgentSnapshotEntry {
  tag: string
}

export const toEntryText = (
  entry: TaggedSnapshotEntry,
): string =>
  `${entry.ref} ${entry.component} ${entry.kind} ${entry.label.toUpperCase()} ${entry.actions.join(",")} ${entry.tag}`

export const countEntries = (
  entries: readonly AgentOutputEntry[],
): number => entries.length

export const createBridge = (
  registry: AgentRegistry,
): AgentBridge => createAgentBridge(registry)

// `@charcuterie/logic/agent/react`

export interface TitledPlaceProps
  extends AgentPlaceScopeProps {
  hint: string
}

export const toPlaceTitle = (
  props: TitledPlaceProps,
): string => `${props.label.toUpperCase()}: ${props.hint}`

export const TitledPlace = (
  props: TitledPlaceProps,
): ReactNode => <AgentPlaceScope {...props} />

export interface NamedRegionProps extends AgentRegionProps {
  name: string
}

export const NamedRegion = ({
  name,
  ...props
}: NamedRegionProps): ReactNode => (
  <AgentRegion {...props} aria-label={name} />
)

export interface PickerScopeProps
  extends AgentCompositeScopeProps {
  hint: string
}

export const readAnchorName = (
  props: PickerScopeProps,
): string =>
  `${props.descriptor.component} ${String(props.descriptor.getElement())}`

export const PickerScope = ({
  hint,
  ...props
}: PickerScopeProps): ReactNode => (
  <AgentCompositeScope {...props}>
    {hint}
  </AgentCompositeScope>
)

// `@charcuterie/ui`

export interface JobAccordionProps extends AccordionProps {
  hint: string
}

export const toAccordionKeys = (
  props: JobAccordionProps,
): string[] =>
  props.items.map((item: AccordionItem) => item.key)

export const JobAccordion = ({
  hint,
  ...props
}: JobAccordionProps): ReactNode => (
  <>
    {hint}
    <Accordion {...props} />
  </>
)

export interface DigestRadioProps extends RadioGroupProps {
  hint: string
}

export const toRadioValues = (
  props: DigestRadioProps,
): string =>
  `${props.label.toUpperCase()} ${props.items.map((item: RadioItem) => item.value).join(",")}`

export const DigestRadio = ({
  hint,
  ...props
}: DigestRadioProps): ReactNode => (
  <>
    {hint}
    <RadioGroup {...props} />
  </>
)

export interface ViewSegmentsProps
  extends SegmentedControlProps {
  hint: string
}

export const toSegmentValues = (
  props: ViewSegmentsProps,
): string =>
  `${props.label.toUpperCase()} ${props.items.map((item: SegmentedItem) => item.value).join(",")}`

export const ViewSegments = ({
  hint,
  ...props
}: ViewSegmentsProps): ReactNode => (
  <>
    {hint}
    <SegmentedControl {...props} />
  </>
)

export interface SectionTabsProps extends TabsPanelProps {
  hint: string
}

export const toTabKeys = (
  props: SectionTabsProps,
): string =>
  `${props.label.toUpperCase()} ${props.tabs.map((tab) => tab.key).join(",")}`

export const SectionTabs = ({
  hint,
  ...props
}: SectionTabsProps): ReactNode => (
  <>
    {hint}
    <Tabs {...props} />
  </>
)

export const AnyTabs = (props: TabsProps): ReactNode => (
  <Tabs {...props} />
)

// `@charcuterie/ui/testing`

export interface NamedTarget extends AgentTarget {
  hint: string
}

export const findDrivable = (
  canvas: AgentQueries,
  target: NamedTarget,
): HTMLElement => expectAgentDrivable(canvas, target)

export const checkHidden = (element: Element): void =>
  expectHiddenFromAgents(element)

// `@charcuterie/ui/src/*`

export interface SourceJobAccordionProps
  extends SourceAccordionProps {
  hint: string
}

export const headingLevel: AccordionHeadingLevel = 3

export const SourceJobAccordion = ({
  hint,
  ...props
}: SourceJobAccordionProps): ReactNode => (
  <>
    {hint}
    <SourceAccordion {...props} />
  </>
)

/** A wrapper that extends the section props: an interface needs a known shape. */
export interface TitledSectionProps
  extends AccordionSectionProps {
  hint: string
}

/** Reads each field 4.31.1 required as its own type. */
export const toSectionText = (
  props: TitledSectionProps,
): string =>
  `${props.id} ${props.panelId} ${props.item.key} ${String(props.isExpanded)} ${props.headingLevel} ${props.hint}`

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

export const BillingSection = (): ReactNode => (
  <AccordionSection {...sectionProps} />
)

export interface SourceDigestRadioProps
  extends SourceRadioGroupProps {
  hint: string
}

export const SourceDigestRadio = ({
  hint,
  ...props
}: SourceDigestRadioProps): ReactNode => (
  <>
    {hint}
    <SourceRadioGroup {...props} />
  </>
)

export interface SourceViewSegmentsProps
  extends SourceSegmentedControlProps {
  hint: string
}

export const SourceViewSegments = ({
  hint,
  ...props
}: SourceViewSegmentsProps): ReactNode => (
  <>
    {hint}
    <SourceSegmentedControl {...props} />
  </>
)

type PanelTabsProps = ComponentProps<typeof PanelTabs>

export interface SourcePanelTabsProps
  extends PanelTabsProps {
  hint: string
}

export const toPanelTabKeys = (
  props: SourcePanelTabsProps,
): string =>
  `${props.label.toUpperCase()} ${props.tabs.map((tab) => tab.key).join(",")}`

export const SourcePanelTabs = ({
  hint,
  ...props
}: SourcePanelTabsProps): ReactNode => (
  <>
    {hint}
    <PanelTabs {...props} />
  </>
)

export const findSourceDrivable = (
  canvas: SourceAgentQueries,
  target: SourceAgentTarget,
): HTMLElement => sourceExpectAgentDrivable(canvas, target)

export const checkSourceHidden = (element: Element): void =>
  sourceExpectHiddenFromAgents(element)

// Each props object and descriptor built from only what the published
// version required, so a field that becomes required breaks it.

export const plainRegion: AgentRegionDescriptor = {}

export const registerPlainRegion = (
  registry: AgentRegistry,
): void => {
  registry.registerRegion({ getElement: () => null })
}

export const plainChoice: AgentOutputChoice = {
  label: "List",
  value: "list",
}

export const plainError: AgentQueryResult = {
  error: "Nothing on this page has that name.",
}

export const plainEntry: AgentSnapshotEntry = {
  actions: ["press"],
  component: "Button",
  kind: "button",
  label: "Save",
  ref: "c1",
}

export const plainEntries: readonly AgentOutputEntry[] = [
  plainEntry,
]

export const PlainAgentScopes = (): ReactNode => (
  <AgentRegion>
    <AgentPlaceScope label="Billing">
      <AgentCompositeScope
        descriptor={{
          component: "Picker",
          getElement: () => null,
          kind: "singlePicker",
          ownership: "caller",
        }}
      />
    </AgentPlaceScope>
  </AgentRegion>
)

const PLAIN_ITEMS = [{ label: "List", value: "list" }]

const PLAIN_TABS = [
  { content: null, key: "billing", label: "Billing" },
]

export const PlainComponents = (): ReactNode => (
  <>
    <Accordion items={[]} />
    <SourceAccordion items={[]} />
    <RadioGroup items={PLAIN_ITEMS} label="View" />
    <SourceRadioGroup items={PLAIN_ITEMS} label="View" />
    <SegmentedControl items={PLAIN_ITEMS} label="View" />
    <SourceSegmentedControl
      items={PLAIN_ITEMS}
      label="View"
    />
    <Tabs label="Sections" tabs={PLAIN_TABS} />
    <PanelTabs label="Sections" tabs={PLAIN_TABS} />
  </>
)

export const findPlainDrivable = (
  canvas: AgentQueries,
): HTMLElement =>
  expectAgentDrivable(canvas, { role: "button" })

export const findPlainSourceDrivable = (
  canvas: SourceAgentQueries,
): HTMLElement =>
  sourceExpectAgentDrivable(canvas, { role: "button" })
