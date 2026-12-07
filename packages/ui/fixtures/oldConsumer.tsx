/**
 * A strict consumer written against the published API:
 * `@charcuterie/logic` 2.14.0 and `@charcuterie/ui` 4.31.1. It
 * compiles against those declarations, and `publishedTypes.test.ts`
 * checks it still compiles against this head.
 *
 * Every export this branch changed has a usage here, in the shapes
 * consumers write: a wrapper with its return type annotated, an
 * `interface` that extends each props type, each field bound to a
 * variable annotated with its published type, each callback written
 * with its published parameter types, and each props object passed
 * to its component. A type that becomes required, optional,
 * narrower, or a union where it was not breaks it.
 *
 * It sits outside `src`, so the package does not ship it, and no
 * tsconfig here includes it: it imports `@charcuterie/ui/src/*.tsx`
 * by name, which this package's own options reject.
 */

import type {
  AgentBridge,
  AgentChoice,
  AgentElement,
  AgentEntryDescriptor,
  AgentKind,
  AgentOutputChoice,
  AgentOutputEntry,
  AgentOwnership,
  AgentQueryResult,
  AgentRange,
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
  ButtonLinkProps as RootButtonLinkProps,
  ButtonProps as RootButtonProps,
  CatalogPickerProps as RootCatalogPickerProps,
  CheckboxProps as RootCheckboxProps,
  FieldProps as RootFieldProps,
  IconButtonProps as RootIconButtonProps,
  PickerProps as RootPickerProps,
  SliderProps as RootSliderProps,
  SwitchProps as RootSwitchProps,
  TextLinkProps as RootTextLinkProps,
  UnstyledLinkProps as RootUnstyledLinkProps,
  SegmentedControlProps,
  SegmentedItem,
  TabItem,
  TabsActivation,
  TabsLinkProps,
  TabsOrientation,
  TabsPanelProps,
  TabsProps,
} from "@charcuterie/ui"
import {
  Accordion,
  RadioGroup,
  Button as RootButton,
  type ButtonLink as RootButtonLink,
  type CatalogPicker as RootCatalogPicker,
  type Checkbox as RootCheckbox,
  Field as RootField,
  type IconButton as RootIconButton,
  type Picker as RootPicker,
  type Slider as RootSlider,
  type Switch as RootSwitch,
  TextLink as RootTextLink,
  type UnstyledLink as RootUnstyledLink,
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
import type { ButtonProps as SourceButtonProps } from "@charcuterie/ui/src/Button/Button.tsx"
import { Button as SourceButton } from "@charcuterie/ui/src/Button/Button.tsx"
import type { ButtonLinkProps as SourceButtonLinkProps } from "@charcuterie/ui/src/ButtonLink/ButtonLink.tsx"
import { ButtonLink as SourceButtonLink } from "@charcuterie/ui/src/ButtonLink/ButtonLink.tsx"
import type { CatalogPickerProps as SourceCatalogPickerProps } from "@charcuterie/ui/src/CatalogPicker/CatalogPicker.tsx"
import { CatalogPicker as SourceCatalogPicker } from "@charcuterie/ui/src/CatalogPicker/CatalogPicker.tsx"
import type { CheckboxProps as SourceCheckboxProps } from "@charcuterie/ui/src/Checkbox/Checkbox.tsx"
import { Checkbox as SourceCheckbox } from "@charcuterie/ui/src/Checkbox/Checkbox.tsx"
import type { FieldProps as SourceFieldProps } from "@charcuterie/ui/src/Field/Field.tsx"
import { Field as SourceField } from "@charcuterie/ui/src/Field/Field.tsx"
import type { IconButtonProps as SourceIconButtonProps } from "@charcuterie/ui/src/IconButton/IconButton.tsx"
import { IconButton as SourceIconButton } from "@charcuterie/ui/src/IconButton/IconButton.tsx"
import type { PickerProps as SourcePickerProps } from "@charcuterie/ui/src/Picker/Picker.tsx"
import { Picker as SourcePicker } from "@charcuterie/ui/src/Picker/Picker.tsx"
import type { RadioGroupProps as SourceRadioGroupProps } from "@charcuterie/ui/src/RadioGroup/RadioGroup.tsx"
import { RadioGroup as SourceRadioGroup } from "@charcuterie/ui/src/RadioGroup/RadioGroup.tsx"
import type { UnstyledLinkProps as SourceUnstyledLinkProps } from "@charcuterie/ui/src/RouterLink/UnstyledLink.tsx"
import { UnstyledLink as SourceUnstyledLink } from "@charcuterie/ui/src/RouterLink/UnstyledLink.tsx"
import type { SegmentedControlProps as SourceSegmentedControlProps } from "@charcuterie/ui/src/SegmentedControl/SegmentedControl.tsx"
import { SegmentedControl as SourceSegmentedControl } from "@charcuterie/ui/src/SegmentedControl/SegmentedControl.tsx"
import type { SliderProps as SourceSliderProps } from "@charcuterie/ui/src/Slider/Slider.tsx"
import { Slider as SourceSlider } from "@charcuterie/ui/src/Slider/Slider.tsx"
import type { SwitchProps as SourceSwitchProps } from "@charcuterie/ui/src/Switch/Switch.tsx"
import { Switch as SourceSwitch } from "@charcuterie/ui/src/Switch/Switch.tsx"
import { PanelTabs } from "@charcuterie/ui/src/Tabs/PanelTabs.tsx"
import type { TabLinkProps } from "@charcuterie/ui/src/Tabs/TabLink.tsx"
import { TabLink } from "@charcuterie/ui/src/Tabs/TabLink.tsx"
import type { TextLinkProps as SourceTextLinkProps } from "@charcuterie/ui/src/TextLink/TextLink.tsx"
import { TextLink as SourceTextLink } from "@charcuterie/ui/src/TextLink/TextLink.tsx"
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
import type { ComponentProps, ReactNode, Ref } from "react"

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

// Each field read through the type the published version gave it.
// A template string or a spread accepts `undefined`, so it cannot
// tell a required field from an optional one; an annotated binding
// can. Each callback is bound to its published signature the same way.

export const readEntryDescriptor = (
  descriptor: AgentEntryDescriptor,
): void => {
  const component: string = descriptor.component
  const kind: AgentKind = descriptor.kind
  const ownership: AgentOwnership = descriptor.ownership
  const label: string | undefined = descriptor.label
  const hasOpener: boolean | undefined =
    descriptor.hasOpener
  const isClearable: boolean | undefined =
    descriptor.isClearable
  const isMovable: boolean | undefined =
    descriptor.isMovable
  const isSecret: boolean | undefined = descriptor.isSecret
  const getChoices:
    | (() => readonly AgentChoice[])
    | undefined = descriptor.getChoices
  const getDescription:
    | (() => string | undefined)
    | undefined = descriptor.getDescription
  const getElement:
    | (() => AgentElement | null)
    | undefined = descriptor.getElement
  const getError: (() => string | undefined) | undefined =
    descriptor.getError
  const getHasError: (() => boolean) | undefined =
    descriptor.getHasError
  const getIsDisabled: (() => boolean) | undefined =
    descriptor.getIsDisabled
  const getIsReadOnly: (() => boolean) | undefined =
    descriptor.getIsReadOnly
  const getLabel: (() => string | undefined) | undefined =
    descriptor.getLabel
  const getRange: (() => AgentRange) | undefined =
    descriptor.getRange
  const getTransitions:
    | (() => Readonly<Record<string, readonly string[]>>)
    | undefined = descriptor.getTransitions
  const read: (() => unknown) | undefined = descriptor.read

  console.log(
    component,
    kind,
    ownership,
    label,
    hasOpener,
    isClearable,
    isMovable,
    isSecret,
    getChoices,
    getDescription,
    getElement,
    getError,
    getHasError,
    getIsDisabled,
    getIsReadOnly,
    getLabel,
    getRange,
    getTransitions,
    read,
  )
}

export const readRegionDescriptor = (
  descriptor: AgentRegionDescriptor,
): (() => AgentElement | null) | undefined =>
  descriptor.getElement

export const readOutputChoice = (
  choice: AgentOutputChoice,
): void => {
  const label: string = choice.label
  const value: string = choice.value
  const isDisabled: true | undefined = choice.isDisabled

  console.log(label, value, isDisabled)
}

export const readSnapshotEntry = (
  entry: AgentSnapshotEntry,
): void => {
  const actions: readonly string[] = entry.actions
  const component: string = entry.component
  const kind: AgentKind = entry.kind
  const label: string = entry.label
  const ref: string = entry.ref
  const choiceCount: number | undefined = entry.choiceCount
  const choices: readonly AgentOutputChoice[] | undefined =
    entry.choices
  const description: string | undefined = entry.description
  const error: string | undefined = entry.error
  const hasError: true | undefined = entry.hasError
  const hasReadFailure: true | undefined =
    entry.hasReadFailure
  const isDisabled: true | undefined = entry.isDisabled
  const isNameWithheld: true | undefined =
    entry.isNameWithheld
  const isPlaceWithheld: true | undefined =
    entry.isPlaceWithheld
  const isReadOnly: true | undefined = entry.isReadOnly
  const isSecret: true | undefined = entry.isSecret
  const isShown: false | undefined = entry.isShown
  const isValueWithheld: true | undefined =
    entry.isValueWithheld
  const max: number | undefined = entry.max
  const min: number | undefined = entry.min
  const next: readonly string[] | undefined = entry.next
  const place: string | undefined = entry.place
  const row: string | undefined = entry.row
  const states: readonly string[] | undefined = entry.states
  const step: number | undefined = entry.step
  const value: unknown = entry.value

  console.log(
    actions,
    component,
    kind,
    label,
    ref,
    choiceCount,
    choices,
    description,
    error,
    hasError,
    hasReadFailure,
    isDisabled,
    isNameWithheld,
    isPlaceWithheld,
    isReadOnly,
    isSecret,
    isShown,
    isValueWithheld,
    max,
    min,
    next,
    place,
    row,
    states,
    step,
    value,
  )
}

export const readBridge = (bridge: AgentBridge): void => {
  const snapshot: () => readonly AgentOutputEntry[] =
    bridge.snapshot
  const query: (query: {
    from?: number
    kind?: AgentKind
    place?: string
    text?: string
    within?: string
  }) => Promise<AgentQueryResult> = bridge.query

  console.log(snapshot, query)
}

export const readPlaceScopeProps = (
  props: AgentPlaceScopeProps,
): void => {
  const label: string = props.label
  const children: ReactNode = props.children
  const getElement:
    | (() => AgentElement | null)
    | undefined = props.getElement
  const getIsShown: (() => boolean) | undefined =
    props.getIsShown

  console.log(label, children, getElement, getIsShown)
}

export const readRegionProps = (
  props: AgentRegionProps,
): void => {
  const isHidden: boolean | undefined = props.isHidden
  const isSecret: boolean | undefined = props.isSecret

  console.log(isHidden, isSecret)
}

export const readCompositeScopeProps = (
  props: AgentCompositeScopeProps,
): void => {
  const children: ReactNode = props.children
  const descriptor: AgentEntryDescriptor = props.descriptor
  const getElement: () => AgentElement | null =
    props.descriptor.getElement

  console.log(children, descriptor, getElement)
}

export const readAccordionProps = (
  props: AccordionProps,
  source: SourceAccordionProps,
): void => {
  const items: AccordionItem[] = props.items
  const className: string | undefined = props.className
  const expandedKeys: string[] | undefined =
    props.expandedKeys
  const level: AccordionHeadingLevel | undefined =
    source.headingLevel
  const isMultiple: boolean | undefined = props.isMultiple
  const onChange:
    | ((expandedKeys: string[]) => void)
    | undefined = props.onChange
  const sourceItems: AccordionItem[] = source.items
  const sourceOnChange:
    | ((expandedKeys: string[]) => void)
    | undefined = source.onChange

  console.log(
    items,
    className,
    expandedKeys,
    level,
    isMultiple,
    onChange,
    sourceItems,
    sourceOnChange,
  )
}

export const readAccordionItem = (
  item: AccordionItem,
): void => {
  const content: ReactNode = item.content
  const key: string = item.key
  const label: ReactNode = item.label
  const isDisabled: boolean | undefined = item.isDisabled

  console.log(content, key, label, isDisabled)
}

export const readSectionProps = (
  props: AccordionSectionProps,
): void => {
  const level: AccordionHeadingLevel = props.headingLevel
  const id: string = props.id
  const isExpanded: boolean = props.isExpanded
  const item: AccordionItem = props.item
  const onToggle: (key: string) => void = props.onToggle
  const panelId: string = props.panelId
  const register: (key: string) => () => void =
    props.register

  console.log(
    level,
    id,
    isExpanded,
    item,
    onToggle,
    panelId,
    register,
  )
}

export const readRadioGroupProps = (
  props: RadioGroupProps,
  source: SourceRadioGroupProps,
): void => {
  const items: readonly RadioItem[] = props.items
  const label: string = props.label
  const className: string | undefined = props.className
  const isReadOnly: boolean | undefined = props.isReadOnly
  const minTileInlineSize: number | undefined =
    props.minTileInlineSize
  const onChange:
    | ((selectedValue: string | null) => void)
    | undefined = props.onChange
  const selectedValue: string | undefined =
    props.selectedValue
  const sourceItems: readonly RadioItem[] = source.items
  const sourceLabel: string = source.label
  const sourceOnChange:
    | ((selectedValue: string | null) => void)
    | undefined = source.onChange

  console.log(
    items,
    label,
    className,
    isReadOnly,
    minTileInlineSize,
    onChange,
    selectedValue,
    sourceItems,
    sourceLabel,
    sourceOnChange,
  )
}

export const readRadioItem = (item: RadioItem): void => {
  const label: ReactNode = item.label
  const value: string = item.value
  const hint: ReactNode = item.hint
  const icon: ReactNode = item.icon
  const isDisabled: boolean | undefined = item.isDisabled

  console.log(label, value, hint, icon, isDisabled)
}

export const readSegmentedControlProps = (
  props: SegmentedControlProps,
  source: SourceSegmentedControlProps,
): void => {
  const items: readonly SegmentedItem[] = props.items
  const label: string = props.label
  const className: string | undefined = props.className
  const isFullWidth: boolean | undefined = props.isFullWidth
  const onChange:
    | ((selectedValue: string | null) => void)
    | undefined = props.onChange
  const selectedValue: string | undefined =
    props.selectedValue
  const sourceItems: readonly SegmentedItem[] = source.items
  const sourceLabel: string = source.label
  const sourceOnChange:
    | ((selectedValue: string | null) => void)
    | undefined = source.onChange

  console.log(
    items,
    label,
    className,
    isFullWidth,
    onChange,
    selectedValue,
    sourceItems,
    sourceLabel,
    sourceOnChange,
  )
}

export const readSegmentedItem = (
  item: SegmentedItem,
): void => {
  const label: ReactNode = item.label
  const value: string = item.value
  const isDisabled: boolean | undefined = item.isDisabled

  console.log(label, value, isDisabled)
}

export const readTabsPanelProps = (
  props: TabsPanelProps,
  source: PanelTabsProps,
): void => {
  const label: string = props.label
  const tabs: readonly TabItem[] = props.tabs
  const activeKey: string | undefined = props.activeKey
  const activation: TabsActivation | undefined =
    props.activation
  const className: string | undefined = props.className
  const orientation: TabsOrientation | undefined =
    props.orientation
  const onChange:
    | ((activeKey: string | null) => void)
    | undefined = props.onChange
  const sourceLabel: string = source.label
  const sourceTabs: readonly TabItem[] = source.tabs
  const sourceOnChange:
    | ((activeKey: string | null) => void)
    | undefined = source.onChange

  console.log(
    label,
    tabs,
    activeKey,
    activation,
    className,
    orientation,
    onChange,
    sourceLabel,
    sourceTabs,
    sourceOnChange,
  )
}

export const readTabsLinkProps = (
  props: TabsLinkProps,
): void => {
  const activeHref: string = props.activeHref
  const label: string = props.label

  console.log(activeHref, label)
}

export const readTabItem = (item: TabItem): void => {
  const content: ReactNode = item.content
  const key: string = item.key
  const label: ReactNode = item.label
  const isDisabled: boolean | undefined = item.isDisabled

  console.log(content, key, label, isDisabled)
}

export const readTarget = (
  target: AgentTarget,
  source: SourceAgentTarget,
  canvas: AgentQueries,
  sourceCanvas: SourceAgentQueries,
): void => {
  const role: string = target.role
  const name: RegExp | string | undefined = target.name
  const sourceRole: string = source.role
  const queryAllByRole: (
    role: string,
    options?: { name?: RegExp | string },
  ) => HTMLElement[] = canvas.queryAllByRole
  const sourceQueryAllByRole: (
    role: string,
    options?: { name?: RegExp | string },
  ) => HTMLElement[] = sourceCanvas.queryAllByRole

  console.log(
    role,
    name,
    sourceRole,
    queryAllByRole,
    sourceQueryAllByRole,
  )
}

/** Each published callback, written with its published parameter types. */
export const CallbackComponents = (): ReactNode => (
  <>
    <Accordion
      items={[]}
      onChange={(expandedKeys: string[]) => {
        console.log(expandedKeys)
      }}
    />
    <RadioGroup
      items={[]}
      label="View"
      onChange={(selectedValue: string | null) => {
        console.log(selectedValue)
      }}
    />
    <SegmentedControl
      items={[]}
      label="View"
      onChange={(selectedValue: string | null) => {
        console.log(selectedValue)
      }}
    />
    <Tabs
      label="Sections"
      onChange={(activeKey: string | null) => {
        console.log(activeKey)
      }}
      tabs={[]}
    />
    <AccordionSection
      {...sectionProps}
      onToggle={(key: string) => {
        console.log(key)
      }}
      register={(key: string) => () => {
        console.log(key)
      }}
    />
  </>
)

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

/*
 * Phase 5b registers the DOM-owned controls. Each one's published
 * type is unchanged: the same function type, exactly, and the same
 * props, read from its parameters. Each is used as a consumer uses
 * it, with a wrapper whose return type is annotated and a `ref` where
 * the props take one.
 */

/** `true` only when `Actual` and `Expected` are exactly one type. */
type IsSameType<Actual, Expected> =
  (<Probe>() => Probe extends Actual ? 1 : 2) extends <
    Probe,
  >() => Probe extends Expected ? 1 : 2
    ? true
    : false

export const isButtonExact: IsSameType<
  typeof SourceButton,
  (props: SourceButtonProps) => ReactNode
> = true

export const isIconButtonExact: IsSameType<
  typeof SourceIconButton,
  (props: SourceIconButtonProps) => ReactNode
> = true

export const isCheckboxExact: IsSameType<
  typeof SourceCheckbox,
  (props: SourceCheckboxProps) => ReactNode
> = true

export const isSwitchExact: IsSameType<
  typeof SourceSwitch,
  (props: SourceSwitchProps) => ReactNode
> = true

export const isSliderExact: IsSameType<
  typeof SourceSlider,
  (props: SourceSliderProps) => ReactNode
> = true

export const isFieldExact: IsSameType<
  typeof SourceField,
  (props: SourceFieldProps) => ReactNode
> = true

export const isTextLinkExact: IsSameType<
  typeof SourceTextLink,
  (props: SourceTextLinkProps) => ReactNode
> = true

export const isButtonLinkExact: IsSameType<
  typeof SourceButtonLink,
  (props: SourceButtonLinkProps) => ReactNode
> = true

export const isUnstyledLinkExact: IsSameType<
  typeof SourceUnstyledLink,
  (props: SourceUnstyledLinkProps) => ReactNode
> = true

export const isTabLinkExact: IsSameType<
  typeof TabLink,
  (props: TabLinkProps) => ReactNode
> = true

/** Each control's props, read from its parameters, exactly. */
export const areControlPropsExact: [
  IsSameType<
    Parameters<typeof SourceButton>[0],
    SourceButtonProps
  >,
  IsSameType<
    Parameters<typeof SourceIconButton>[0],
    SourceIconButtonProps
  >,
  IsSameType<
    Parameters<typeof SourceCheckbox>[0],
    SourceCheckboxProps
  >,
  IsSameType<
    Parameters<typeof SourceSwitch>[0],
    SourceSwitchProps
  >,
  IsSameType<
    Parameters<typeof SourceSlider>[0],
    SourceSliderProps
  >,
  IsSameType<
    Parameters<typeof SourceField>[0],
    SourceFieldProps
  >,
  IsSameType<
    Parameters<typeof SourceTextLink>[0],
    SourceTextLinkProps
  >,
  IsSameType<
    Parameters<typeof SourceButtonLink>[0],
    SourceButtonLinkProps
  >,
  IsSameType<
    Parameters<typeof SourceUnstyledLink>[0],
    SourceUnstyledLinkProps
  >,
  IsSameType<Parameters<typeof TabLink>[0], TabLinkProps>,
] = [
  true,
  true,
  true,
  true,
  true,
  true,
  true,
  true,
  true,
  true,
]

/** Each control's `ref`, as its props type it. */
export type ControlRefs = [
  SourceButtonProps["ref"],
  SourceIconButtonProps["ref"],
  SourceFieldProps["ref"],
  SourceTextLinkProps["ref"],
  SourceButtonLinkProps["ref"],
  SourceUnstyledLinkProps["ref"],
]

export const areControlRefsExact: [
  IsSameType<
    SourceButtonProps["ref"],
    ComponentProps<"button">["ref"]
  >,
  IsSameType<
    SourceFieldProps["ref"],
    Ref<HTMLElement> | undefined
  >,
  IsSameType<
    SourceTextLinkProps["ref"],
    ComponentProps<"a">["ref"]
  >,
] = [true, true, true]

/** The controls, each rendered by a wrapper whose return type is annotated. */
export const DomControls = ({
  buttonRef,
  linkRef,
}: {
  buttonRef: Ref<HTMLButtonElement>
  linkRef: Ref<HTMLAnchorElement>
}): ReactNode => (
  <>
    <SourceButton ref={buttonRef}>Save</SourceButton>
    <SourceIconButton label="Refresh" ref={buttonRef}>
      R
    </SourceIconButton>
    <SourceCheckbox label="Email me" />
    <SourceSwitch label="Pause" />
    <SourceSlider label="Volume" />
    <SourceField label="Name">
      <input />
    </SourceField>
    <SourceTextLink href="/help" ref={linkRef}>
      Help
    </SourceTextLink>
    <SourceButtonLink href="/billing" ref={linkRef}>
      Billing
    </SourceButtonLink>
    <SourceUnstyledLink href="/docs" ref={linkRef}>
      Docs
    </SourceUnstyledLink>
    <TabLink
      isCurrent
      item={{ href: "/general", label: "General" }}
      orientation="horizontal"
    />
  </>
)

/** The root exports are the same controls, with the same props. */
export const areRootControlsExact: [
  IsSameType<
    typeof RootButton,
    (props: RootButtonProps) => ReactNode
  >,
  IsSameType<
    typeof RootIconButton,
    (props: RootIconButtonProps) => ReactNode
  >,
  IsSameType<
    typeof RootCheckbox,
    (props: RootCheckboxProps) => ReactNode
  >,
  IsSameType<
    typeof RootSwitch,
    (props: RootSwitchProps) => ReactNode
  >,
  IsSameType<
    typeof RootSlider,
    (props: RootSliderProps) => ReactNode
  >,
  IsSameType<
    typeof RootField,
    (props: RootFieldProps) => ReactNode
  >,
  IsSameType<
    typeof RootTextLink,
    (props: RootTextLinkProps) => ReactNode
  >,
  IsSameType<
    typeof RootButtonLink,
    (props: RootButtonLinkProps) => ReactNode
  >,
  IsSameType<
    typeof RootUnstyledLink,
    (props: RootUnstyledLinkProps) => ReactNode
  >,
  IsSameType<RootButtonProps, SourceButtonProps>,
  IsSameType<RootFieldProps, SourceFieldProps>,
  IsSameType<RootTextLinkProps, SourceTextLinkProps>,
] = [
  true,
  true,
  true,
  true,
  true,
  true,
  true,
  true,
  true,
  true,
  true,
  true,
]

/** A consumer's own button, which passes its props and `ref` through. */
export const SaveButton = (
  props: Parameters<typeof RootButton>[0],
): ReactNode => <RootButton {...props} />

/** A consumer's own field, which passes its props through. */
export const NameField = (
  props: Parameters<typeof RootField>[0],
): ReactNode => <RootField {...props} />

/** A consumer's own link, with its `ref` read from the props type. */
export const HelpLink = ({
  linkRef,
}: {
  linkRef: RootTextLinkProps["ref"]
}): ReactNode => (
  <RootTextLink href="/help" ref={linkRef}>
    Help
  </RootTextLink>
)

/**
 * The pickers changed inside only: each trigger renders through
 * `useButtonElement` now. Each keeps its type, at its path and at the
 * root, and its `ref`.
 */
export const arePickersExact: [
  IsSameType<
    typeof SourcePicker,
    (props: SourcePickerProps) => ReactNode
  >,
  IsSameType<
    typeof SourceCatalogPicker,
    (props: SourceCatalogPickerProps) => ReactNode
  >,
  IsSameType<
    typeof RootPicker,
    (props: RootPickerProps) => ReactNode
  >,
  IsSameType<
    typeof RootCatalogPicker,
    (props: RootCatalogPickerProps) => ReactNode
  >,
  IsSameType<RootPickerProps, SourcePickerProps>,
  IsSameType<
    RootCatalogPickerProps,
    SourceCatalogPickerProps
  >,
  IsSameType<
    SourcePickerProps["ref"],
    ComponentProps<"button">["ref"]
  >,
  IsSameType<
    SourceCatalogPickerProps["ref"],
    ComponentProps<"button">["ref"]
  >,
] = [true, true, true, true, true, true, true, true]

/** Both pickers, as a consumer renders them, with a button ref. */
export const Pickers = ({
  buttonRef,
}: {
  buttonRef: Ref<HTMLButtonElement>
}): ReactNode => (
  <>
    <SourcePicker
      label="Region"
      onChange={(value: string) => value}
      options={[{ label: "North", value: "north" }]}
      ref={buttonRef}
      value="north"
    />
    <SourceCatalogPicker
      groups={[{ id: "one", label: "One" }]}
      items={[
        { groupId: "one", label: "Item", value: "item" },
      ]}
      label="Model"
      onChange={(value: string | null) => value}
      ref={buttonRef}
      value="item"
    />
  </>
)
