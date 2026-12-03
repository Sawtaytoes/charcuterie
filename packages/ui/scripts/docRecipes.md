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
<FieldGroup label="Notifications">
  <Checkbox label="Activity alerts" />
  <Checkbox label="Weekly summary" />
</FieldGroup>
```

## ReactRouterAdapter

Wrap the routed React tree to give Charcuterie real anchor navigation and per-entry scroll restoration. Use `RouterLinkProvider` to connect a different router. Keep the link text and href that users can navigate with or open in a new tab.

```tsx
<BrowserRouter>
  <ReactRouterAdapter><App /></ReactRouterAdapter>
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
<RouterLinkProvider link={AppRouterLink}><App /></RouterLinkProvider>
```

## ScrollMemoryProvider

Give `Main` its current history entry when wiring a custom router. The React Router adapter handles this automatically. Keep `Main` as the page landmark and use a distinct key for each history entry.

```tsx
<ScrollMemoryProvider entry={{ key: entryKey, path: pathname }}>
  <Main><Page /></Main>
</ScrollMemoryProvider>
```

## ToastRegion

Place this region once to stack transient notifications and dismiss them through one callback. Use `Alert` for a persistent notice in the page. Give the live region an accessible name and keep important errors available elsewhere if the toasts expire.

```tsx
<ToastRegion label="Notifications" toasts={toasts} onDismiss={dismissToast} />
```

## UnstyledLink

Use this for an existing app-specific link treatment that needs the shared router adapter. Use `TextLink` or `ButtonLink` when the library should provide the visual treatment. Keep a visible focus indicator in your custom styles.

```tsx
<UnstyledLink className="project-link" href="/projects">Projects</UnstyledLink>
```

## useAdaptiveColumns

Use this to calculate the library's column count and content width for a custom grid. Use `AdaptiveGrid` for a complete layout. Mount the returned ref on the measured container and preserve logical item order as the columns reflow.

```tsx
const { containerRef, columns } = useAdaptiveColumns({ itemCount: items.length, itemBlockSize: 180 })
return <div ref={containerRef}><ItemGrid columns={columns} items={items} /></div>
```

## useCommandPalette

Use this to wire the default open state, initial query, and keyboard shortcuts for `CommandPalette`. Use `useCommandPaletteHotkeys` when the app already owns that state. Keep a named trigger so the palette can be opened without knowing a shortcut.

```tsx
const palette = useCommandPalette()
return <Button onClick={() => palette.open()}>Search commands</Button>
```

## useCommandPaletteHotkeys

Use this to connect palette shortcuts to app-owned state. Use `useCommandPalette` when you also want the library to manage opening and closing. Keep a named trigger and disable the shortcut listener while the palette is open.

```ts
useCommandPaletteHotkeys({ isEnabled: !isVisible, onOpen: openPalette })
```

## useDeploymentUpdate

Use this when a deployed web app needs to signal that a new build is available. Use a normal status control for other network activity. Offer a named reload action and keep the current page available so readers can finish their work.

```tsx
const { isUpdateAvailable, reload } = useDeploymentUpdate()
return isUpdateAvailable ? <Button onClick={reload}>Reload to update</Button> : null
```

## useLastPresentValue

Use this to keep the last selected content available while an overlay closes. Use `usePresence` to manage when an element can leave the DOM. Let the overlay hide its exiting content from assistive technology after dismissal.

```ts
const dialogItem = useLastPresentValue(selectedItem)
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
const { isMounted, isExiting, presenceRef } = usePresence<HTMLDivElement>(isVisible)
return isMounted ? (
  <div aria-hidden={isExiting} className={toFadeMotionClass(isExiting)} inert={isExiting} ref={presenceRef}>
    Details
  </div>
) : null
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
const motion = useValueChangeMotion(total)
return <span {...motion}>Total: {total}</span>
```

## CatalogPicker

```tsx
<CatalogPicker
  groups={[{ id: "shared", label: "Shared" }]}
  items={[{ groupId: "shared", label: "Weekly report", value: "weekly" }]}
  label="Template"
  onChange={setTemplate}
  value={template}
/>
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
  label="Projects"
  rows={[{ id: "plan", name: "Planning" }]}
/>
```

## DropRail

```tsx
<DropRail
  isOpen={isMoving}
  label="Move to"
  onDismiss={cancelMove}
  onPick={moveItemToTarget}
  targets={[{ key: "archive", label: "Archive" }]}
/>
```

## Popover

```tsx
const { hide, isVisible, toggle } = useVisibility()
return (
  <Popover heading="Filters" isVisible={isVisible} onDismiss={hide}
    trigger={<Button onClick={toggle}>Filters</Button>}>
    <Checkbox label="Include completed" />
  </Popover>
)
```

## ReorderList

```tsx
<ReorderList
  items={steps}
  label="Steps"
  onReorder={reorderSteps}
  renderItem={({ isFirst, isLast, item, moveBy }) => (
    <>
      {item.label}
      <Button isDisabled={isFirst} onClick={() => moveBy(-1)}>Move {item.label} up</Button>
      <Button isDisabled={isLast} onClick={() => moveBy(1)}>Move {item.label} down</Button>
    </>
  )}
/>
```

## ScheduleBoard

```tsx
<ScheduleBoard
  bands={bands}
  days={[{ key: "mon", label: "Monday", dateLabel: "June 1" }]}
  items={appointments}
  label="Appointments"
  layout="hours"
/>
```

## ActionTiles

```tsx
<ActionTiles
  items={[
    { hint: "Start with a blank project", label: "Create", value: "create" },
    { href: "/templates", label: "Browse templates", value: "templates" },
  ]}
  label="Start a project"
  onChoose={createProject}
/>
```

## Alert

```tsx
<Alert heading="Connection interrupted" intent="warning"
  description="Changes are saved locally until you reconnect." />
```

## BadgeButton

```tsx
<BadgeButton onClick={showActive}>Active</BadgeButton>
```

## Button

```tsx
<Button intent="accent" isLoading={isSaving} onClick={save}>Save changes</Button>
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
<Checkbox isChecked={includesArchived} label="Include archived"
  onChange={setIncludesArchived} />
```

## ColorSchemeToggle

```tsx
<ColorSchemeToggle icons={schemeIcons} mode={mode} onCycle={setMode} />
```

## CommandPalette

```tsx
const { open, paletteProps } = useCommandPalette()
return (
  <>
    <Button onClick={() => open()}>Search commands</Button>
    <CommandPalette {...paletteProps} items={commands} label="Search commands" />
  </>
)
```

## ComparisonChart

Supply a title and distinct labels. Set `isTableVisible` if readers need exact values in a semantic table.

```tsx
<ComparisonChart title="Jobs completed" labels={["North", "South"]} isTableVisible
  series={[{ id: "done", label: "Completed", values: [4, 7] }]} />
```

## Header

```tsx
<Header heading="Projects" actions={<ButtonLink href="/projects/new">New project</ButtonLink>} />
```

## IconButton

```tsx
<IconButton label="Undo" onClick={undo}><UndoIcon aria-hidden="true" /></IconButton>
```

## LaneTimeline

```tsx
<LaneTimeline label="Release schedule" lanes={lanes}
  range={{ start: "2026-06-01", end: "2026-06-30" }} />
```

## PortraitTiles

```tsx
<PortraitTiles
  items={[{ initials: "AS", label: "Alex Smith", value: "alex" }]}
  label="Choose reviewer"
  onChoose={assignReviewer}
/>
```

## ProgressCard

```tsx
<ProgressCard aria-label="Indexing files" header="Indexing files"
  progressLabel="Indexing progress" value={72} max={100} valueText="72%" />
```

## RadioGroup

```tsx
<RadioGroup label="Report format" selectedValue={format} onChange={setFormat}
  items={[{ label: "Summary", value: "summary" }, { label: "Full", value: "full" }]} />
```

## SegmentedControl

```tsx
<SegmentedControl label="Sort order" selectedValue={order} onChange={setOrder}
  items={[{ label: "Newest", value: "newest" }, { label: "Oldest", value: "oldest" }]} />
```

## Slider

```tsx
<Slider label="Volume" min={0} max={100} step={5} value={volume} onChange={setVolume} />
```

## Spinner

```tsx
<Spinner label="Loading projects" isLabelVisible />
```

## Switch

```tsx
<Switch label="Enable notifications" isChecked={hasNotifications} onChange={setHasNotifications} />
```

## TableColumns

```tsx
<TableColumns columns={columns} label="Project columns" onChange={setColumns} />
```

## TableViewport

```tsx
<TableViewport columnCount={5} label="Project comparison">
  {projectTable}
</TableViewport>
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
<VirtualizedGrid itemBlockSize={128} label="Projects"
  items={[{ id: "plan", name: "Planning" }, { id: "build", name: "Implementation" }]}
  getItemKey={(project) => project.id}
  renderItem={(project) => <Card heading={project.name} />} />
```

## VisuallyHidden

```tsx
<Button>Retry<VisuallyHidden> upload</VisuallyHidden></Button>
```

## Picker

```tsx
<Picker label="Language" value={language} onChange={setLanguage}
  options={[{ label: "English", value: "en" }, { label: "Spanish", value: "es" }]} />
```

## AdaptiveGrid

Keep DOM order consistent with reading order when the layout reflows. Let the children supply their own semantic names and interactive behavior.

```tsx
<AdaptiveGrid itemBlockSize={180}>
  {projects.map((project) => <Card heading={project.name} key={project.id} />)}
</AdaptiveGrid>
```

## HtmlEditor

Give the editing surface a descriptive label. Keep editable HTML in the HTML editor family and use `HtmlView` for the read-only projection.
