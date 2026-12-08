# Usage notes for public UI exports

The package build combines these recipes with the published declarations.

## AnchorLink

Use the plain anchor fallback in a custom router adapter. Use `TextLink` for visible text navigation or `UnstyledLink` to preserve an app's link treatment. Provide link text that names the destination.

```tsx
<AnchorLink href="/help">Help</AnchorLink>
```

## FieldGroup

Group related controls under a single legend. Use `Field` to associate one control with its label, description, and error. Each child still needs its own accessible name.

```tsx
import { Checkbox } from "@charcuterie/ui"

<FieldGroup label="Notifications">
  <Checkbox label="Activity alerts" />
  <Checkbox label="Weekly summary" />
</FieldGroup>
```

## ReactRouterAdapter

Wrap the routed React tree to give Charcuterie real anchor navigation and per-entry scroll restoration. Use `RouterLinkProvider` to connect a different router. Keep the link text and href that users can navigate with or open in a new tab.

```tsx
import { BrowserRouter } from "react-router"

<BrowserRouter>
  <ReactRouterAdapter><h1>Projects</h1></ReactRouterAdapter>
</BrowserRouter>
```

## ReactRouterLink

Use the React Router link adapter inside a custom `RouterLinkProvider` setup. Prefer `ReactRouterAdapter` when the application also uses `Main` scroll restoration. The link uses `href` and needs meaningful link text.

```tsx
<ReactRouterLink href="/settings">Settings</ReactRouterLink>
```

## RouterLinkProvider

Inject an app's router link for Charcuterie components below this provider. Use `ReactRouterAdapter` for React Router. Your link implementation needs real hrefs, an accessible name, and native modifier-click behavior.

```tsx
import type { ComponentProps } from "react"

function AppRouter({ link, children }: ComponentProps<typeof RouterLinkProvider>) {
  return <RouterLinkProvider link={link}>{children}</RouterLinkProvider>
}
```

## ScrollMemoryProvider

Give `Main` its current history entry when wiring a custom router. The React Router adapter handles this automatically. Keep `Main` as the page landmark and use a distinct key for each history entry.

```tsx
import type { ComponentProps } from "react"
import { Main } from "@charcuterie/ui"

function RoutedPage({ entry, children }: ComponentProps<typeof ScrollMemoryProvider>) {
  return <ScrollMemoryProvider entry={entry}><Main>{children}</Main></ScrollMemoryProvider>
}
```

## ToastRegion

Place this region once to stack transient notifications and dismiss them through one callback. Use `Alert` for a persistent notice in the page. Give the live region an accessible name and keep important errors available elsewhere if the toasts expire.

```tsx
import type { ComponentProps } from "react"

function Notifications({ toasts, onDismiss }: ComponentProps<typeof ToastRegion>) {
  return <ToastRegion label="Notifications" toasts={toasts} onDismiss={onDismiss} />
}
```

## UnstyledLink

Use this for an existing app-specific link treatment that needs the shared router adapter. Use `TextLink` or `ButtonLink` when the library should provide the visual treatment. Keep a visible focus indicator in your custom styles.

```tsx
<UnstyledLink className="project-link" href="/projects">Projects</UnstyledLink>
```

## useAdaptiveColumns

Use this to calculate the library's column count and content width for a custom grid. Use `AdaptiveGrid` for a complete layout. Mount the returned ref on the measured container and preserve logical item order as the columns reflow.

```tsx
const { containerRef, columns } = useAdaptiveColumns({ itemCount: 3, itemBlockSize: 180 })
const grid = <div ref={containerRef} style={{ gridTemplateColumns: `repeat(${columns}, 1fr)` }} />
```

## useCommandPalette

Use this to wire the default open state, initial query, and keyboard shortcuts for `CommandPalette`. Use `useCommandPaletteHotkeys` when the app already owns that state. Keep a named trigger so the palette can be opened without knowing a shortcut.

```tsx
import { Button } from "@charcuterie/ui"

const palette = useCommandPalette()
return <Button onClick={() => palette.open()}>Search commands</Button>
```

## useCommandPaletteHotkeys

Use this to connect palette shortcuts to app-owned state. Use `useCommandPalette` when you also want the library to manage opening and closing. Keep a named trigger and disable the shortcut listener while the palette is open.

```tsx
function useSearchShortcut(isVisible: boolean, openPalette: (query?: string) => void) {
  useCommandPaletteHotkeys({ isEnabled: !isVisible, onOpen: openPalette })
}
```

## useDeploymentUpdate

Use this when a deployed web app needs to signal that a new build is available. Use a normal status control for other network activity. Offer a named reload action and keep the current page available so readers can finish their work.

```tsx
import { Button } from "@charcuterie/ui"

const { isUpdateAvailable, reload } = useDeploymentUpdate()
return isUpdateAvailable ? <Button onClick={reload}>Reload to update</Button> : null
```

## useLastPresentValue

Use this to keep the last selected content available while an overlay closes. Use `usePresence` to manage when an element can leave the DOM. Let the overlay hide its exiting content from assistive technology after dismissal.

```tsx
function useDialogItem<Item>(selectedItem: Item | null) {
  return useLastPresentValue(selectedItem)
}
```

## useListMotion

Use this to animate items entering, leaving, or moving in an app-owned list. Use `usePresence` for one element. Spread the motion props on a wrapper that the hook owns and keep the stable key.

```tsx
function ProjectList({ projects }: { projects: readonly { id: string; label: string }[] }) {
  const { entries } = useListMotion({ items: projects, getKey: (project) => project.id })
  return <ul>{entries.map(({ key, item, motionProps }) =>
    <li key={key} {...motionProps}>{item.label}</li>)}</ul>
}
```

## useNavLayout

Use this to select a rail, compact rail, or menu layout for `Nav` and persist the user's preference. Use a fixed bar layout when it already fits your navigation. Give compact rail destinations icons and keep their accessible labels.

```ts
const nav = useNavLayout({ storageKey: "app-navigation" })
// Render Nav with nav.layout, and call nav.toggle from a named control.
```

## usePresence

Use this to keep one app-owned element mounted during its exit. Use `useListMotion` for a collection. Pair it with the shipped motion classes and hide exiting content from assistive technology.

```tsx
import { toFadeMotionClass } from "@charcuterie/ui"

function Details({ isVisible }: { isVisible: boolean }) {
  const { isMounted, isExiting, presenceRef } = usePresence<HTMLDivElement>(isVisible)
  return isMounted ? (
    <div aria-hidden={isExiting} className={toFadeMotionClass(isExiting)} inert={isExiting} ref={presenceRef}>
      Details
    </div>
  ) : null
}
```

## useRouterLink

Use this when implementing a custom link that must use the current router adapter. Use `TextLink`, `ButtonLink`, or `UnstyledLink` for ordinary application links. Pass an href and visible text and keep the link's native keyboard and modifier-click behavior.

```tsx
const Link = useRouterLink()
return <Link href="/settings">Settings</Link>
```

## useValueChangeMotion

Use this to highlight a changing value. Use `useListMotion` for added, removed, or reordered items. If a value needs to be announced, use a suitable live region independently of the animation.

```tsx
function JobTotal({ total }: { total: number }) {
  const motion = useValueChangeMotion(total)
  return <span {...motion}>Total: {total}</span>
}
```

## CatalogPicker

```tsx
import { useState } from "react"

function TemplateChoice() {
  const [template, setTemplate] = useState("weekly")
  return <CatalogPicker
    groups={[{ id: "shared", label: "Shared" }]}
    items={[{ groupId: "shared", label: "Weekly report", value: "weekly" }]}
    label="Template" onChange={setTemplate} value={template} />
}
```

## CopyButton

```tsx
<CopyButton value="INV-1042">Copy invoice number</CopyButton>
```

## DataTable

```tsx
<DataTable
  columns={[{ header: "Name", key: "name", renderCell: (row) => row.name }]}
  getRowKey={(row) => row.id}
  getRowLabel={(row) => row.name}
  label="Projects"
  rows={[{ id: "plan", name: "Planning" }]}
/>
```

## DropRail

```tsx
function MoveTargets({ isMoving, move }: { isMoving: boolean; move: (key: string) => void }) {
  return <DropRail isOpen={isMoving} label="Move to" onPick={move}
    targets={[{ key: "archive", label: "Archive" }]} />
}
```

## Popover

```tsx
import { Button, Checkbox } from "@charcuterie/ui"
import { useVisibility } from "@charcuterie/logic"

function Filters() {
  const { hide, isVisible, toggle } = useVisibility()
  return <Popover heading="Filters" isVisible={isVisible} onDismiss={hide}
    trigger={<Button onClick={toggle}>Filters</Button>}>
    <Checkbox label="Include completed" />
  </Popover>
}
```

## ReorderList

```tsx
import { Button } from "@charcuterie/ui"

function StepList({ items, reorder }: {
  items: { key: string; label: string }[]
  reorder: (from: number, to: number) => void
}) {
  return <ReorderList items={items} label="Steps" onReorder={reorder}
    renderItem={({ isFirst, isLast, item, moveBy }) => <>
      {item.label}
      <Button isDisabled={isFirst} onClick={() => moveBy(-1)}>Move {item.label} up</Button>
      <Button isDisabled={isLast} onClick={() => moveBy(1)}>Move {item.label} down</Button>
    </>} />
}
```

## ScheduleBoard

```tsx
<ScheduleBoard bands={[]} items={[]} label="Appointments" layout="hours"
  days={[{ key: "mon", label: "Monday", dateLabel: "June 1" }]} />
```

## ActionTiles

```tsx
function StartProject({ createProject }: { createProject: () => void }) {
  return <ActionTiles label="Start a project" onChoose={createProject}
    items={[
      { label: "Create", value: "create", hint: "Start with a blank project" },
      { href: "/templates", label: "Browse templates", value: "templates" },
    ]} />
}
```

## Alert

```tsx
<Alert heading="Connection interrupted" intent="warning"
  description="Changes are saved locally until you reconnect." />
```

## BadgeButton

```tsx
function ActiveFilter({ filterActive }: { filterActive: () => void }) {
  return <BadgeButton onClick={filterActive}>Active</BadgeButton>
}
```

## Button

```tsx
function SaveButton({ save, isSaving }: { save: () => void; isSaving: boolean }) {
  return <Button intent="accent" isLoading={isSaving} onClick={save}>Save changes</Button>
}
```

## ButtonLink

```tsx
<ButtonLink href="/projects/new" intent="accent">New project</ButtonLink>
```

## Chart

Provide a title and label every series. Use the values table when the reader needs the exact numbers as text.

```tsx
<Chart title="Jobs completed" labels={["Mon", "Tue"]}
  series={[{ id: "done", label: "Completed", values: [4, 7] }]} />
```

## Checkbox

```tsx
import { useState } from "react"

function ArchiveFilter() {
  const [isChecked, setIsChecked] = useState(false)
  return <Checkbox isChecked={isChecked} label="Include archived" onChange={setIsChecked} />
}
```

## ColorSchemeToggle

```tsx
import type { ComponentProps } from "react"

function SchemeControl({ icons, mode, onCycle }: ComponentProps<typeof ColorSchemeToggle>) {
  return <ColorSchemeToggle icons={icons} mode={mode} onCycle={onCycle} />
}
```

## CommandPalette

```tsx
import type { ComponentProps } from "react"
import { Button, useCommandPalette } from "@charcuterie/ui"

function Commands({ items }: Pick<ComponentProps<typeof CommandPalette>, "items">) {
  const { open, paletteProps } = useCommandPalette()
  return <>
    <Button onClick={() => open()}>Search commands</Button>
    <CommandPalette {...paletteProps} items={items} label="Search commands" />
  </>
}
```

## ComparisonChart

Supply a title and distinct labels. Set `isTableVisible` if readers need exact values in a semantic table.

```tsx
<ComparisonChart title="Jobs completed" labels={["North", "South"]} isTableVisible
  series={[{ id: "done", label: "Completed", values: [4, 7] }]} />
```

## Header

```tsx
import { ButtonLink } from "@charcuterie/ui"

<Header heading="Projects" actions={<ButtonLink href="/projects/new">New project</ButtonLink>} />
```

## IconButton

```tsx
import type { ReactNode } from "react"

function UndoButton({ icon, undo }: { icon: ReactNode; undo: () => void }) {
  return <IconButton label="Undo" onClick={undo}>{icon}</IconButton>
}
```

## LaneTimeline

```tsx
<LaneTimeline label="Release schedule" lanes={[]}
  range={{ start: "2026-06-01", end: "2026-06-30" }} />
```

## PortraitTiles

```tsx
function Reviewers({ assign }: { assign: (key: string) => void }) {
  return <PortraitTiles label="Choose reviewer" onChoose={assign}
    items={[{ initials: "AS", label: "Alex Smith", value: "alex" }]} />
}
```

## ProgressCard

```tsx
<ProgressCard aria-label="Indexing files" header="Indexing files"
  progressLabel="Indexing progress" value={72} max={100} valueText="72%" />
```

## RadioGroup

```tsx
import { useState } from "react"

function FormatChoice() {
  const [format, setFormat] = useState("summary")
  return <RadioGroup label="Report format" selectedValue={format}
    onChange={(value) => { if (value !== null) setFormat(value) }}
    items={[{ label: "Summary", value: "summary" }, { label: "Full", value: "full" }]} />
}
```

## SegmentedControl

```tsx
import { useState } from "react"

function SortOrder() {
  const [order, setOrder] = useState("newest")
  return <SegmentedControl label="Sort order" selectedValue={order}
    onChange={(value) => { if (value !== null) setOrder(value) }}
    items={[{ label: "Newest", value: "newest" }, { label: "Oldest", value: "oldest" }]} />
}
```

## Slider

```tsx
import { useState } from "react"

function VolumeControl() {
  const [volume, setVolume] = useState(50)
  return <Slider label="Volume" min={0} max={100} step={5} value={volume} onChange={setVolume} />
}
```

## Spinner

```tsx
<Spinner label="Loading projects" isLabelVisible />
```

## Switch

```tsx
import { useState } from "react"

function NotificationsSwitch() {
  const [hasNotifications, setHasNotifications] = useState(false)
  return <Switch label="Enable notifications" isChecked={hasNotifications} onChange={setHasNotifications} />
}
```

## TableColumns

```tsx
import type { ComponentProps } from "react"

function ProjectColumns({ columns, onChange }: ComponentProps<typeof TableColumns>) {
  return <TableColumns columns={columns} label="Project columns" onChange={onChange} />
}
```

## TableViewport

```tsx
import type { ReactNode } from "react"

function ProjectComparison({ table }: { table: ReactNode }) {
  return <TableViewport columnCount={5} label="Project comparison">{table}</TableViewport>
}
```

## TextLink

```tsx
<TextLink appearance="standalone" href="/projects">Back to projects</TextLink>
```

## ValuePairs

Give the group a descriptive label and pair each value with its visible term so the value has context.

```tsx
<ValuePairs label="Job totals"
  items={[{ id: "done", label: "Completed", value: "24" }]} />
```

## VirtualizedGrid

```tsx
import { Card } from "@charcuterie/ui"

<VirtualizedGrid itemBlockSize={128} label="Projects"
  items={[{ id: "plan", name: "Planning" }, { id: "build", name: "Implementation" }]}
  getItemKey={(project) => project.id}
  renderItem={(project) => <Card heading={project.name} />} />
```

## VisuallyHidden

```tsx
import { Button } from "@charcuterie/ui"

<Button>Retry<VisuallyHidden> upload</VisuallyHidden></Button>
```

## Picker

```tsx
import { useState } from "react"

function LanguagePicker() {
  const [language, setLanguage] = useState("en")
  return <Picker label="Language" value={language} onChange={setLanguage}
    options={[{ label: "English", value: "en" }, { label: "Spanish", value: "es" }]} />
}
```

## AdaptiveGrid

Keep DOM order consistent with reading order when the layout reflows. Let the children supply their own semantic names and interactive behavior.

```tsx
import { Card } from "@charcuterie/ui"

<AdaptiveGrid itemBlockSize={180}>
  <Card heading="Planning" />
  <Card heading="Implementation" />
</AdaptiveGrid>
```

## HtmlEditor

Give the editing surface a descriptive label. Keep editable HTML in the HTML editor family and use `HtmlView` for the read-only projection.

## ColorPicker

```tsx
import { useState } from "react"

function AccentPicker() {
  const [colour, setColour] = useState("#1565c0")
  return <ColorPicker label="Accent" value={colour} onChange={setColour}
    presets={[{ name: "Blue", value: "#1565c0" }]} />
}
```

## Menu

```tsx
import { Button } from "@charcuterie/ui"
import { useVisibility } from "@charcuterie/logic"

function ProjectMenu({ archive }: { archive: () => void }) {
  const { isVisible, toggle, hide } = useVisibility()
  return <Menu isVisible={isVisible} onDismiss={hide}
    trigger={<Button onClick={toggle}>Project actions</Button>}
    items={[{ key: "archive", label: "Archive", onSelect: archive }]} />
}
```

## Toast

```tsx
function SavedNotice({ removeNotice }: { removeNotice: () => void }) {
  return <Toast title="Project saved" onRemove={removeNotice} />
}
```

## Accordion

```tsx
<Accordion items={[
  { key: "details", label: "Project details", content: <p>Updated today.</p> },
]} />
```

## ActionMenu

```tsx
function ProjectActions({ archive }: { archive: () => void }) {
  return <ActionMenu label="Project actions"
    items={[{ key: "archive", label: "Archive", onSelect: archive }]} />
}
```

## Avatar

```tsx
<Avatar name="Alex Smith" size="sm" />
```

## Board

```tsx
<Board label="Project board" lanes={[
  { key: "todo", label: "To do", items: [] },
  { key: "done", label: "Done", items: [] },
]} />
```

## Combobox

```tsx
import { useState } from "react"

function FruitChoice() {
  const [query, setQuery] = useState("")
  const [isVisible, setIsVisible] = useState(true)
  const options = [{ label: "Apple", value: "apple" }].filter(({ label }) =>
    label.toLowerCase().includes(query.toLowerCase()))
  return <Combobox isVisible={isVisible} options={options} query={query}
    placeholder="Find fruit" onQueryChange={setQuery}
    onDismiss={() => setIsVisible(false)}
    onSelect={(value) => { setQuery(value); setIsVisible(false) }} />
}
```

## DatePicker

```tsx
import type { ComponentProps } from "react"

function DueDate({ onChange }: Pick<ComponentProps<typeof DatePicker>, "onChange">) {
  return <DatePicker label="Due date" onChange={onChange} value="2026-06-01" />
}
```

## Dialog

```tsx
import { Button } from "@charcuterie/ui"
import { useVisibility } from "@charcuterie/logic"

function Details() {
  const { isVisible, show, hide } = useVisibility()
  return <>
    <Button onClick={show}>Show details</Button>
    <Dialog heading="Project details" isVisible={isVisible} onClose={hide}>
      <p>The project is ready to review.</p>
    </Dialog>
  </>
}
```

## Field

```tsx
<Field label="Project name" isRequired><input name="project" /></Field>
```

## FileDropZone

```tsx
function UploadArea({ queueUploads }: { queueUploads: (files: File[]) => void }) {
  return <FileDropZone label="Upload project images" accept="image/*" onDropFiles={queueUploads} />
}
```

## Lightbox

```tsx
<Lightbox src="/images/site-plan.jpg" alt="Site plan" heading="Site plan" />
```

## Listbox

```tsx
import { Button } from "@charcuterie/ui"
import { useVisibility } from "@charcuterie/logic"

function FormatChoice({ choose }: { choose: (key: string) => void }) {
  const { isVisible, show, hide } = useVisibility()
  return <Listbox isVisible={isVisible} onDismiss={hide} onSelect={choose}
    options={[{ label: "Summary", value: "summary" }]}
    trigger={<Button onClick={show}>Report format</Button>} />
}
```

## Main

```tsx
<Main><h1>Projects</h1><p>No projects yet.</p></Main>
```

## Modal

```tsx
import { Button } from "@charcuterie/ui"
import { useVisibility } from "@charcuterie/logic"

function ProjectNotes() {
  const { isVisible, show, hide } = useVisibility()
  return <>
    <Button onClick={show}>Open notes</Button>
    <Modal aria-label="Project notes" isVisible={isVisible} onClose={hide}>
      <Button onClick={hide}>Close notes</Button>
    </Modal>
  </>
}
```

## Nav

```tsx
<Nav activeHref="/projects" label="Main" items={[{ href: "/projects", key: "projects", label: "Projects" }]} />
```

## NavBar

```tsx
<NavBar currentHref="/projects" label="Main" items={[{ href: "/projects", key: "projects", label: "Projects" }]} />
```

## ProgressBar

```tsx
<ProgressBar label="Import progress" value={45} isValueShown />
```

## QueryBuilder

```tsx
import { useTree } from "@charcuterie/logic"

function Filters() {
  const tree = useTree<"and" | "or", string>({ defaultCombinator: "and" })
  return <QueryBuilder tree={tree} createLeafValue={() => ""}
    combinatorOptions={[{ label: "All", value: "and" }, { label: "Any", value: "or" }]}
    renderLeaf={({ value, onChange }) =>
      <input aria-label="Filter text" value={value} onChange={(event) => onChange(event.currentTarget.value)} />} />
}
```

## Rail

```tsx
<Rail label="Job detail" side="end"><p>No job selected.</p></Rail>
```

## RangeSlider

```tsx
import { useState } from "react"

function SectionRange() {
  const [value, setValue] = useState({ start: 25, end: 75 })
  return <RangeSlider label="Section" value={value} onChange={setValue} />
}
```

## SearchInput

```tsx
import { useState } from "react"

import type { ReactNode } from "react"

function ProjectSearch({ clearIcon }: { clearIcon: ReactNode }) {
  const [value, setValue] = useState("")
  return <SearchInput aria-label="Search projects" clearIcon={clearIcon} value={value}
    onChange={(event) => setValue(event.currentTarget.value)} onClear={() => setValue("")} />
}
```

## Select

```tsx
<Select label="Report format" options={[{ label: "Summary", value: "summary" }]} />
```

## Shell

```tsx
import { Header, Main } from "@charcuterie/ui"

<Shell>
  <Header heading="Projects" />
  <Main><h2>Recent projects</h2></Main>
</Shell>
```

## SortableTableHeader

```tsx
import type { ComponentProps } from "react"

function NameHeader({ onSort }: Pick<ComponentProps<typeof SortableTableHeader>, "onSort">) {
  return <SortableTableHeader onSort={onSort}>Name</SortableTableHeader>
}
```

## Stepper

```tsx
<Stepper label="Setup progress" steps={[{ key: "start", label: "Start", status: "current" }]} />
```

## Swatch

```tsx
<Swatch color="#1565c0" label="Blue" size="sm" />
```

## Tabs

```tsx
<Tabs label="Project sections" tabs={[{ key: "overview", label: "Overview", content: <p>Project summary</p> }]} />
```

## TimecodeInput

```tsx
<TimecodeInput label="Start time" durationMs={120000} valueMs={30000} />
```

## Toolbar

```tsx
function JobActions({ retry }: { retry: () => void }) {
  return <Toolbar overflow="menu" label="Job actions"
    items={[{ key: "retry", label: "Retry", onSelect: retry }]} />
}
```

## Tooltip

```tsx
import { Button } from "@charcuterie/ui"

<Tooltip label="Re-run the current job"><Button>Retry</Button></Tooltip>
```

## MarkdownView

```tsx
<MarkdownView label="Project notes" value="## Next steps" />
```
