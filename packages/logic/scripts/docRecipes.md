# Usage notes for public logic exports

The package build combines these examples with the published declarations. Run hook examples inside a component or another hook.

## useClonedChild

Use this for a slot that adds props to exactly one element. For ordinary composition, render children directly. Pass the accessibility props the child needs and make sure it forwards them to its DOM element. The hook merges event handlers and refs.

```tsx
import type { ReactElement } from "react"

function Slot({ child, isVisible }: { child: ReactElement; isVisible: boolean }) {
  return useClonedChild(child, { "aria-expanded": isVisible })
}
```

## useColorScheme

Use this to build a custom scheme control. Use `ColorSchemeSwitcher` from UI for a complete control. The hook stores the preference and resolves `system` with an injected resolver. Expose the selected preference in a labeled control.

```ts
const { mode, setMode } = useColorScheme({ mode: "system" })
// Call setMode("dark") from the user's selection handler.
```

## useFlipList

Use this to animate reordering of existing DOM children. For entry and exit animation, use UI's `useListMotion`. Give each child a stable key. Preserve DOM reading order and focus as items move. The hook respects the reduced-motion duration tokens.

```tsx
function SortableNames({ names }: { names: readonly string[] }) {
  const listRef = useFlipList<HTMLUListElement>({ signature: names.join(",") })
  return <ul ref={listRef}>{names.map((name) => <li data-flip-key={name} key={name}>{name}</li>)}</ul>
}
```

## useLatestRef

Use this to read the latest committed value from a callback that outlives a render. Use reactive state for values that must update the UI. The ref has no DOM or accessibility behavior.

```tsx
function useSaveHandler(onSave: () => void) {
  const onSaveRef = useLatestRef(onSave)
  return () => onSaveRef.current()
}
```

## useLinkedIds

Use this to wire IDs between a trigger and a target that can mount independently. For a single static pair, an ID from `useUniqueId` is enough. Register actual DOM IDs, return the registration cleanup from an effect, and apply the returned ARIA values.

```tsx
import { useEffect } from "react"

function usePanelIds(triggerId: string, panelId: string) {
  const { ariaControls, ariaLabelledBy, registerTarget, registerTrigger } = useLinkedIds()
  useEffect(() => registerTrigger(triggerId), [registerTrigger, triggerId])
  useEffect(() => registerTarget(panelId), [registerTarget, panelId])
  return { ariaControls, ariaLabelledBy }
}
```

## useLongPress

Use this to add a second touch or pen action to an existing surface. Use an ordinary action control for the primary action. Spread all the handlers on the target and give keyboard users a named control that performs the secondary action.

```tsx
import type { LongPressPoint } from "@charcuterie/logic"

function Item({ openAt, openItem }: { openAt: (point: LongPressPoint) => void; openItem: () => void }) {
  const hold = useLongPress({ onLongPress: openAt })
  return <button {...hold} onClick={openItem} type="button">Open item</button>
}
```

## useMediaQuery

Use this when application behavior depends on an environment query. Use a CSS media query when only styling changes. Pass a stable matcher for the environment. Keep focus reachable when a layout changes.

```ts
import { matchMediaMatcher } from "@charcuterie/logic/browser"
import { useState } from "react"

const [matcher] = useState(() => matchMediaMatcher("(min-width: 48rem)"))
const { isMatching } = useMediaQuery({ matcher, isMatching: false })
```

## useMultiplePicker

Use this when several registered values can stay selected. Use `useSinglePicker` for exclusive selection. The hook manages selection state. The caller implements focus, keyboard interaction, and the checked or selected attributes appropriate to the control.

```tsx
import { useEffect } from "react"

const { register, toggle, selectedValues } = useMultiplePicker<string>()
useEffect(() => register("news"), [register])
// Call toggle("news") from the News option's handler.
```

## useRovingFocus

Use this for a composite widget with one tab stop and moving focus. Pair it with a picker if the widget also selects values. Register focusable members and wire the widget's keyboard events and tab indices. Moving focus can leave selection unchanged.

```ts
const { register, next, activeValue } = useRovingFocus<string>()
// Register each focusable member and use activeValue to assign the tab stop.
// Call next() on the widget's forward arrow key.
```

## useSinglePicker

Use this to choose one registered value. Use `useMultiplePicker` for a set and `useRovingFocus` for focus. The caller implements the roles, selected attributes, and keyboard behavior of the widget.

```tsx
import { useEffect } from "react"

const { register, select, selectedValue } = useSinglePicker({ selectedValue: "overview" })
useEffect(() => register("overview"), [register])
// Call select(value) from the option's selection handler.
```

## useStatus

Use this for a lifecycle with allowed transitions. Use `useVisibility` for a simple shown or hidden state. If a status change needs an announcement, present the status in a named live region.

```ts
const job = useStatus<"ready" | "running">({
  initialState: "ready",
  transitions: { ready: ["running"], running: ["ready"] },
})
// Call job.transitionTo("running") when the job starts.
```

## useStoreValue

Use this to subscribe to an existing core. Use a state-kind hook when the component should also create and own the core. Present the resulting state through the widget's semantic props.

```tsx
import type { ReadableCore } from "@charcuterie/logic"

function useJobState(core: ReadableCore<{ completed: number }>) {
  return useStoreValue(core)
}
```

## useTree

Use this when an editor needs nested groups, stable node IDs, and commands that move or edit nodes. Use a picker for flat choices or `QueryBuilder` from UI for a complete query editor. Supply names and keyboard actions for the editor's controls.

```ts
const tree = useTree<"and" | "or", string>({ defaultCombinator: "and" })
// Call tree.addLeaf(tree.state.rootId, "is:open") from an Add rule control.
```

## useUniqueId

Use this for a stable DOM ID that can accept a caller's explicit ID. Use `useLinkedIds` when targets register and unregister independently. Put the same ID on the control and in the label's `htmlFor`.

```tsx
function NameField({ id }: { id?: string }) {
  const inputId = useUniqueId(id)
  return <><label htmlFor={inputId}>Name</label><input id={inputId} /></>
}
```

## useVisibility

Use this for one independently shown panel. Use `useVisibilityGroup` when only one keyed panel can show at a time. The hook stores visibility. The widget owns the trigger's ARIA, keyboard dismissal, and focus restoration.

```ts
const { isVisible, show, hide } = useVisibility()
// Use show for the open action and hide for dismissal.
```

## useVisibilityGroup

Use this when several registered panels share exclusive visibility. Use `useVisibility` for independent panels or a picker for selected data. Attach `aria-expanded` and the correct target IDs to the triggers.

```tsx
import { useEffect } from "react"

const { register, show, visibleKey } = useVisibilityGroup({ visibleKey: "details" })
useEffect(() => register("details"), [register])
// Call show("details") from the Details trigger.
```

## QueryProvider

Wrap React consumers of the shared TanStack Query client. Use the OpenAPI entry for typed API calls on top of it. Surface loading and error states in the UI so users can discover them without watching a visual indicator.

```tsx
<QueryProvider><p>Project dashboard</p></QueryProvider>
```

## ChartPlot

Use this to render an interactive TanStack chart in a React or Preact app. Use `renderChartSvg` for a standalone static image or UI's `Chart` for an optional values table. Provide a meaningful title and series labels.

```tsx
<ChartPlot title="Jobs completed" labels={["Monday", "Tuesday"]}
  series={[{ id: "done", label: "Completed", values: [4, 7] }]} />
```

## ComparisonPlot

Use this React surface to compare values on a shared scale. Use `ChartPlot` for trends over several labels. Supply a descriptive title and labels. Provide the values as text if the plot is the only place they would otherwise appear.

```tsx
<ComparisonPlot title="Completed jobs" maximum={10} width={400} height={180}
  values={[{ id: "done", label: "Completed", value: 7, colour: "currentColor" }]} />
```

## AgentRegistryProvider

Wrap the part of a React app that an agent may read. Pass `registry` to share one registry with `createAgentBridge`. Without it, the provider makes its own. Without a provider, every agent hook and scope renders as usual and registers nothing. Registration runs in effects, so a server render registers nothing either. A provider nested inside another keeps the enclosing privacy: with the same registry it changes nothing, and with a new registry it carries the marks of every `AgentRegion` above it into that registry. Render the provider from the first render: adding or removing it above a component that is already mounted remounts the content that component's agent places own, such as a `Tabs` panel or an `Accordion` section.

```tsx
import { createAgentRegistry } from "@charcuterie/logic/agent/react"

const registry = createAgentRegistry()

const App = () => (
  <AgentRegistryProvider registry={registry}>
    <p>Settings</p>
  </AgentRegistryProvider>
)
```

## useAgentRegistry

Read the registry from the nearest `AgentRegistryProvider`. It returns `null` outside a provider, so call it in a component below the provider. Load the engine only when an agent asks, so the page does not ship `snapshot` and `query` up front.

```tsx
import {
  AgentRegistryProvider,
  useAgentRegistry,
} from "@charcuterie/logic/agent/react"

const ConnectAgent = () => {
  const registry = useAgentRegistry()
  const connect = async () => {
    if (!registry) return
    const { createAgentBridge } = await import("@charcuterie/logic/agent")
    createAgentBridge(registry).snapshot()
  }
  return <button type="button" onClick={connect}>Connect an agent</button>
}

const App = () => (
  <AgentRegistryProvider>
    <ConnectAgent />
  </AgentRegistryProvider>
)
```

## useAgentEntry

Register one control for agents while its component is mounted. The hook reads the descriptor through a live reference, so a snapshot always sees the latest props, and the entry keeps its ref while the props change. A Suspense fallback that hides the control withdraws it until the control shows again. Inside an `AgentCompositeScope`, the hook adds its fields to the composite's one entry instead. Outside a provider, it does nothing.

```tsx
const SaveButton = ({ onSave }: { onSave: () => void }) => {
  useAgentEntry({
    component: "Button",
    kind: "button",
    label: "Save",
    ownership: "dom",
  })
  return <button type="button" onClick={onSave}>Save</button>
}
```

## useAgentEntryNode

Register one control as `useAgentEntry` does, and get its node back, for a control that renders places it owns, such as a tab bar and its panels. Pass the node to `AgentOwnedPlaceScope`'s `owner`. Inside an `AgentCompositeScope`, the node is the one the composite gives its parts' places. Outside a provider, it is `null`.

```tsx
import { AgentOwnedPlaceScope } from "@charcuterie/logic/agent/react"

const SectionTabs = () => {
  const owner = useAgentEntryNode({
    component: "Tabs",
    kind: "singlePicker",
    label: "Sections",
    ownership: "component",
  })
  return (
    <AgentOwnedPlaceScope getLabel={() => "Billing"} owner={owner}>
      <p>Card number</p>
    </AgentOwnedPlaceScope>
  )
}
```

## useBuiltAgentEntry

Register one control as `useAgentEntry` does, from a function that builds the descriptor. Inside a provider, the function runs once a render. Outside a provider, it never runs, so a component that renders without a provider builds no descriptor and no callbacks. `useAgentEntry` never calls its descriptor, even a descriptor that is a function.

```tsx
const SaveButton = ({ label }: { label: string }) => {
  useBuiltAgentEntry(() => ({
    component: "Button",
    kind: "button",
    label,
    ownership: "dom",
  }))
  return <button type="button">{label}</button>
}
```

## useBuiltAgentEntryNode

Register one control as `useAgentEntryNode` does, from a function that builds the descriptor, and get its node back. The function runs once a render inside a provider and never outside one. Outside a provider, the node is `null`.

```tsx
import { AgentOwnedPlaceScope } from "@charcuterie/logic/agent/react"

const SectionTabs = ({ label }: { label: string }) => {
  const owner = useBuiltAgentEntryNode(() => ({
    component: "Tabs",
    kind: "singlePicker",
    label,
    ownership: "component",
  }))
  return (
    <AgentOwnedPlaceScope getLabel={() => "Billing"} owner={owner}>
      <p>Card number</p>
    </AgentOwnedPlaceScope>
  )
}
```

## useBuiltAgentEntryInComposite

Register one control as `useBuiltAgentEntry` does, with a builder that is given the `AgentCompositeScope` the entry is part of, or `null`. Call `getKind()` on it from a descriptor callback or getter, to choose what the part gives the composite. `outer` is the composite that one is part of, or `null`. Only the outermost composite registers an entry, and a nested one gives its fields to the one around it, so check every composite up to the entry, through `outer`. `useBuiltAgentEntry` calls its builder with no argument.

```tsx
import type { AgentComposite } from "@charcuterie/logic/agent/react"

// Every composite up to the entry takes a single value.
const getIsValueTaken = (level: AgentComposite | null): boolean =>
  level === null || (level.getKind() === "singlePicker" && getIsValueTaken(level.outer))

const RegionPicker = ({ value }: { value: string }) => {
  useBuiltAgentEntryInComposite((composite) => ({
    component: "RegionPicker",
    kind: "singlePicker",
    label: "Region",
    ownership: "caller",
    get read() {
      return getIsValueTaken(composite) ? () => value : undefined
    },
  }))
  return <button type="button">{value}</button>
}
```

## useBuiltAgentEntryNodeInComposite

Register one control as `useBuiltAgentEntryNode` does, and get its node back, with a builder that is given the composite, as `useBuiltAgentEntryInComposite`'s is.

```tsx
import { AgentOwnedPlaceScope } from "@charcuterie/logic/agent/react"

const SectionTabs = ({ label }: { label: string }) => {
  const owner = useBuiltAgentEntryNodeInComposite((composite) => ({
    component: composite === null ? "Tabs" : "TabsPart",
    kind: "singlePicker",
    label,
    ownership: "component",
  }))
  return (
    <AgentOwnedPlaceScope getLabel={() => "Billing"} owner={owner}>
      <p>Card number</p>
    </AgentOwnedPlaceScope>
  )
}
```

## useAgentControl

Register a control whose value the DOM holds: a button, a link, a checkbox, a text field, or a number. Put the ref it returns on the control's element. Inside a provider, the ref is a callback that holds the element by its ref and passes it on to your own `ref`. The entry reads its name, value, disabled and read-only state, and a number's range from that element when an agent reads, with hidden text removed. A `null` kind registers nothing, for an element that another entry speaks for. Outside a provider, it returns your `ref` itself and builds nothing.

```tsx
import type { Ref } from "react"

const SaveButton = ({ ref }: { ref?: Ref<HTMLButtonElement> }) => (
  <button ref={useAgentControl(ref, "SaveButton", "button")} type="button">
    Save
  </button>
)
```

## useBuiltAgentControl

Register a control as `useAgentControl` does, from a function that returns the control's component and kind. Inside a provider, the function runs once a render. Outside a provider, it never runs. Return `null` to register nothing, such as for a child that registers itself. The name is always the element's own, read from the DOM with hidden text removed.

```tsx
const NameField = ({ label }: { label: string }) => {
  const ref = useBuiltAgentControl(undefined, () => ({
    component: "NameField",
    kind: "text",
  }))
  return <input aria-label={label} ref={ref} />
}
```

## useNativeAgentControl

Register the native control a component renders by cloning a child element, as `Field` does. Pass the child and the props you spread over it; the type it registers by is the one the clone renders: an own, enumerable `type` in those props wins, even `undefined`, and a type HTML does not know is text. A `<textarea>` or a text-type `<input>` registers as `text`, a number `<input>` as `number`, and anything else registers nothing. Outside a provider, nothing is built: both arguments are plain values.

```tsx
import type { ReactElement } from "react"
import { cloneElement } from "react"

const LabeledControl = ({
  children,
  ...slotProps
}: {
  children: ReactElement
  type?: string
}) => {
  const ref = useNativeAgentControl(undefined, "LabeledControl", children, slotProps)
  return cloneElement(children, { ...slotProps, ref })
}
```

## AgentCompositeScope

Make several components one agent entry, such as a picker whose button and list each call `useAgentEntry`. The descriptor's `getElement` is required: it is the composite's anchor, such as its trigger's element, and the whole entry takes the marks around it. A composite whose anchor is missing or `null` is withheld. The scope's own descriptor fields win. Its parts fill each field that the descriptor leaves out, in the order they first mounted, and a part that a Suspense fallback hides keeps its position for when it shows again. A part must pass `getElement`: a part under `data-agent-hidden`, or with no element, adds nothing, and a part under `data-agent-secret` makes the whole entry secret. Only parts in the composite's own scope contribute. A part inside a place, a row, or a region within the composite registers on its own, so it keeps that scope's place, row, and marks.

```tsx
import { useRef } from "react"

const RegionPicker = () => {
  const triggerRef = useRef<HTMLButtonElement>(null)
  return (
    <AgentCompositeScope
      descriptor={{
        component: "Picker",
        getElement: () => triggerRef.current,
        kind: "singlePicker",
        label: "Region",
        ownership: "caller",
      }}
    >
      <button ref={triggerRef} type="button">Region</button>
    </AgentCompositeScope>
  )
}
```

## AgentPlaceScope

Name a place, such as a dialog, a tab, or a section, for the entries inside it. Nested places chain outermost first, and a portal keeps its logical place. Pass `getIsShown` when the place can close, so that a snapshot marks its entries as not shown.

```tsx
<AgentPlaceScope label="Notifications" getIsShown={() => true}>
  <p>Email</p>
</AgentPlaceScope>
```

## AgentOwnedPlaceScope

Name a place a control renders and owns, such as a tab panel or an accordion section. `owner` is the node `useAgentEntryNode` returns, so the place follows the control's privacy: a hidden, read-denied, or secret control withholds the place. `getLabel` reads the name when the engine reads. An `owner` of `null` inside a provider hides the place.

```tsx
import { useAgentEntryNode } from "@charcuterie/logic/agent/react"

const BillingTab = () => {
  const owner = useAgentEntryNode({
    component: "Tabs",
    kind: "singlePicker",
    label: "Sections",
    ownership: "component",
  })
  return (
    <AgentOwnedPlaceScope getLabel={() => "Billing"} owner={owner}>
      <p>Card number</p>
    </AgentOwnedPlaceScope>
  )
}
```

## AgentRowScope

Bind entries to one row of a list. `rowKey` gives the row its identity, so a new key gives its entries new refs. `rowLabel` names the row in a snapshot.

```tsx
<AgentRowScope rowKey="row-1" rowLabel="Quarterly report">
  <p>Quarterly report</p>
</AgentRowScope>
```

## AgentRegion

Mark part of the page as hidden from agents, or as secret. It renders a `div` with `data-agent-hidden` or `data-agent-secret`. Every entry inside it takes its marks, portals included.

```tsx
<AgentRegion isSecret>
  <p>API token</p>
</AgentRegion>
```
