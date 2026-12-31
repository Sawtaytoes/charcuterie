/**
 * The agent bridge's source rule, the acceptance check of phase 5e:
 * every `ui` component that calls a state-kind hook or renders a
 * control registers an entry, contributes to one, or is listed below
 * with a reason
 * ([design](../../../docs/2026-12-03-agent-bridge-design.md), "The
 * components and the stories").
 *
 * The check reads the source with the TypeScript compiler, in
 * `scripts/agentSourceRule.ts`, so it sees every module, not only
 * what a story renders. A module is covered when it:
 *
 * - calls a state-kind hook or core: `use<Kind>` or `create<Kind>`
 *   from `@charcuterie/logic` for each kind the engine's `AgentKind`
 *   names that has one;
 * - renders a native control (`<button>`, `<input>`, `<select>`,
 *   `<textarea>`, `<summary>`, `<dialog>`, or an `<a>` with an `href`
 *   or a spread), an element with a widget or window role, a
 *   focusable element with a press handler, a `contentEditable`
 *   element, a tag whose type may be one of those, or a component from
 *   another package the check cannot read;
 * - or renders a `ui` module that does.
 *
 * Each covered module then:
 *
 * - **registers**: it reaches one of the seam's entry hooks, itself
 *   or through a function it calls;
 * - **contributes**: it calls no state-kind hook, and hands an element
 *   or a part to an entry another component registers: it reaches
 *   `trackAgentElement`, `attachAgentElement`, or
 *   `trackAgentControlPart`, itself or through a helper. Each is
 *   listed in `contributors`, with the module that registers the entry.
 *   No module does today;
 * - **composes**: it calls no state-kind hook and renders no control
 *   of its own, only other `ui` modules, each covered in its own row.
 *   These are listed in `composesOnly`, so a new one is a choice
 *   someone made;
 * - or is **exempt**, in `exemptions`, with a reason the test checks.
 *
 * The lists cannot go stale: a listed module that no longer exists,
 * that now registers or contributes, or that no longer needs its row,
 * fails the check.
 *
 * **What it cannot see.** It works per module, so a module that
 * registers one entry and renders a second, unregistered control
 * passes; the `*.agent.test.tsx` files cover what each entry holds.
 * State a component keeps in `useState`, not in a state-kind hook,
 * is invisible to it unless the component also renders a control.
 */

import { readFile } from "node:fs/promises"
import { join, resolve } from "node:path"

import ts from "typescript"
import { expect, test } from "vitest"

import {
  type Contributor,
  type Exemption,
  readContributorProblems,
  readExemptionProblems,
  readSourceRule,
  readStatus,
} from "../scripts/agentSourceRule.ts"

const sourceDirectory = resolve(import.meta.dirname)

const packageDirectory = resolve(sourceDirectory, "..")

const designFile = resolve(
  packageDirectory,
  "../../docs/2026-12-03-agent-bridge-design.md",
)

const logicSourceDirectory = resolve(
  packageDirectory,
  "../logic/src",
)

/** The last phase the code has built. */
const BUILT_PHASE = 5

/**
 * Modules that render other `ui` modules' controls and none of their
 * own. The test checks each claim.
 */
const composesOnly: readonly string[] = [
  "ActionMenu/ActionMenu.tsx",
  "Board/Board.tsx",
  "Board/BoardLaneList.tsx",
  "ColorSchemeSwitcher/ColorSchemeSwitcher.tsx",
  "ColorSchemeToggle/ColorSchemeToggle.tsx",
  "CommandPalette/CommandPalette.tsx",
  "DataTable/DataTable.tsx",
  "DisplayMap/DisplayMap.tsx",
  "GroupedList/GroupedList.tsx",
  "GroupedList/GroupedListRows.tsx",
  "LaneTimeline/LaneTimeline.tsx",
  "LaneTimeline/LaneTimelineLane.tsx",
  "LogViewer/LogViewer.tsx",
  "NavBar/NavBar.tsx",
  "QueryBuilder/QueryBuilder.tsx",
  "QueryBuilder/QueryBuilderCombinator.tsx",
  "QueryBuilder/QueryBuilderGroup.tsx",
  "QueryBuilder/QueryBuilderRow.tsx",
  "RouterLink/RouterLinkProvider.tsx",
  "ScheduleBoard/ScheduleBoard.tsx",
  "ScheduleBoard/ScheduleDayCards.tsx",
  "ScheduleBoard/ScheduleHourGrid.tsx",
  "Stepper/Stepper.tsx",
  "TableColumns/TableColumns.tsx",
  "TableViewport/TableViewport.tsx",
  "Tabs/RoutedTabs.tsx",
  "Tabs/Tabs.tsx",
  "Toast/ToastRegion.tsx",
  "reactRouter/ReactRouterAdapter.tsx",
]

/**
 * Every covered module that neither registers nor contributes, and
 * why. Phase 8 is the design's overlays phase: `Dialog`, `Modal`,
 * `Popover`, and `Menu` entries, declared reveal edges, and `option`
 * entries for the options of an open list or menu. No other later
 * phase adds a component's entry, so a control no phase names is
 * `unscheduled`.
 */
/**
 * Modules that hand an element or a part to an entry another component
 * registers, each with that component. None does today, so a new one
 * is a choice someone made, and the test checks its owner.
 */
const contributors: Readonly<Record<string, Contributor>> =
  {}

const exemptions: Readonly<Record<string, Exemption>> = {
  "ColorPalette/ColorPaletteOption.tsx": {
    note: "A swatch radio option. ColorPalette tracks its element through the `trackElement` callback it passes down, for its one entry.",
    of: "ColorPalette/ColorPalette.tsx",
    reason: "part",
  },
  "DisplayMap/DisplayMapOption.tsx": {
    note: "A monitor's radio option. DisplayMapPicker tracks its element through the `trackElement` callback it passes down, for its one entry.",
    of: "DisplayMap/DisplayMapPicker.tsx",
    reason: "part",
  },
  "Accordion/AccordionSection.tsx": {
    note: "A section's header and panel. Accordion tracks the header's element through the `trackHeader` callback it passes down, for its one entry.",
    of: "Accordion/Accordion.tsx",
    reason: "part",
  },
  "ActionTiles/ActionTiles.tsx": {
    note: "Phase 5 registers links, and a tile with an `href` is a link the list draws itself, as the router's link or an `<a>`, not through TextLink; a tile with `onSelect` is a `<button>`. Each tile needs its own registration and a test that its name is the tile's label.",
    kind: "link",
    phase: 5,
    reason: "overdue",
  },
  "Board/BoardCard.tsx": {
    note: "A card with `onSelect` wraps its title in a `<button>`. Its card is a row scope (phase 5d); the button itself is a follow-up.",
    reason: "unscheduled",
  },
  "Breadcrumbs/Breadcrumbs.tsx": {
    note: "An item with `onSelect` and no `href` is a `<button>` painted as a link. An item with an `href` is a TextLink, which registers. The button is a follow-up.",
    reason: "unscheduled",
  },
  "CatalogPicker/CatalogPickerOption.tsx": {
    note: "A member of the open panel. The panel tracks its element for the picker's entry (phase 5c).",
    of: "CatalogPicker/CatalogPickerPanel.tsx",
    reason: "part",
  },
  "CatalogPicker/CatalogPickerPanel.tsx": {
    note: "The open panel. It tracks its members' elements in the picker's link (`pickerAgent.ts`) for the picker's one entry (phase 5c).",
    of: "CatalogPicker/CatalogPicker.tsx",
    reason: "part",
  },
  "CatalogPicker/CatalogPickerRail.tsx": {
    note: "The open panel's group rail: a toolbar of pressed buttons, each a group tab that filters the members. Phase 5c leaves it out of the picker's entry, and no phase names a filter control, so it needs design.",
    reason: "unscheduled",
  },
  "ColorPicker/ColorPicker.tsx": {
    note: "Its value is a color, which no kind holds, and its panel is a popover (phase 8). Needs design.",
    reason: "unscheduled",
  },
  "ColorPicker/ColorPickerCustomPanel.tsx": {
    note: "The custom-color inputs inside ColorPicker's panel, which registers nothing yet.",
    reason: "unscheduled",
  },
  "Chart/Chart.tsx": {
    note: "A TanStack chart. It takes focus for keyboard tooltips over its points, which only show values; no kind holds a chart.",
    reason: "noEntry",
  },
  "ComparisonChart/ComparisonChart.tsx": {
    note: "A TanStack chart beside a DataTable of the same values. The chart takes focus for keyboard tooltips, which only show values; no kind holds a chart.",
    reason: "noEntry",
  },
  "Combobox/Combobox.tsx": {
    note: "It keeps its selection in React state and, attached, hands it to its caller, with typed text beside it. The kinds table does not place it. Needs design.",
    reason: "unscheduled",
  },
  "Combobox/ComboboxOption.tsx": {
    note: "An option of Combobox, which registers nothing yet.",
    reason: "unscheduled",
  },
  "CommandPalette/CommandPaletteOption.tsx": {
    kind: "option",
    note: "An option in the palette's open list: an `option` entry.",
    phase: 8,
    reason: "phase",
  },
  "CommandPalette/CommandPalettePanel.tsx": {
    kind: "visibility",
    note: "The palette's open list, inside a Modal: the overlay and its options.",
    phase: 8,
    reason: "phase",
  },
  "CopyButton/CopyButton.tsx": {
    note: "Its control is a Button, which registers. The `<textarea>` is `copyText`'s fallback for a page with no clipboard API: off screen, and removed in the same task.",
    reason: "noEntry",
  },
  "DatePicker/DateGrid.tsx": {
    note: "The calendar grid inside DatePicker, which registers nothing yet.",
    reason: "unscheduled",
  },
  "DatePicker/DatePicker.tsx": {
    note: "Its value is a date, typed or picked from a calendar popover. The kinds table does not place it. Needs design.",
    reason: "unscheduled",
  },
  "Dialog/Dialog.tsx": {
    kind: "visibility",
    note: "A `Dialog` entry: the kinds table lists it under `visibility`.",
    phase: 8,
    reason: "phase",
  },
  "DropRail/DropRail.tsx": {
    note: "Drop targets for a drag. An agent does not drag, and the design has no verb for a drop. Needs design.",
    reason: "unscheduled",
  },
  "FileDropZone/FileDropZone.tsx": {
    note: "A file `<input>`. The bridge has no file kind, and an agent cannot hand a page a file.",
    reason: "noEntry",
  },
  "GroupedList/GroupedListRow.tsx": {
    note: "A row with `onSelect` has a select `<button>`. Its row is a row scope (phase 5d); the button is a follow-up.",
    reason: "unscheduled",
  },
  "LaneTimeline/LaneTimelineBar.tsx": {
    note: "A bar with `onSelect` is a `<button>`. A bar with an `href` is an UnstyledLink, which registers. The button is a follow-up.",
    reason: "unscheduled",
  },
  "Lightbox/Lightbox.tsx": {
    kind: "visibility",
    note: "An overlay in a `Dialog`, which phase 8 registers. Its step buttons are `Button`s and register. Its own unregistered control is the thumbnail trigger `<button>` that opens it, a reveal edge, which phase 8 declares.",
    phase: 8,
    reason: "phase",
  },
  "Listbox/Listbox.tsx": {
    kind: "option",
    note: "Inside Picker, it contributes its choices to the picker's entry (phase 5c). A standalone Listbox registers nothing, as phase 5c decided; its open options are `option` entries.",
    phase: 8,
    reason: "phase",
  },
  "Listbox/ListboxOption.tsx": {
    kind: "option",
    note: "An option of an open Listbox: an `option` entry. Inside Picker, Listbox tracks its element for the picker's entry (phase 5c).",
    phase: 8,
    reason: "phase",
  },
  "MarkdownEditor/MarkdownEditor.tsx": {
    note: "The kinds table names it `text`, and phase 5b left it out. Its surface is a `<textarea>`; the image `<input>` is a file input.",
    reason: "unscheduled",
  },
  "MarkdownLine/MarkdownLine.tsx": {
    note: "Phase 5 registers links. Each link is drawn in a map over the parsed runs, as the router's link or an `<a>`, so registering needs a component for each. With an `href`, the plain runs on each side of a markdown link are separate anchors to that one `href`, so one destination can be two entries with different names, and that needs a naming rule.",
    kind: "link",
    phase: 5,
    reason: "overdue",
  },
  "MediaTile/MediaTile.tsx": {
    note: "The kinds table names its status, read only. Its retry `<button>` is a follow-up too.",
    reason: "unscheduled",
  },
  "Menu/Menu.tsx": {
    kind: "visibility",
    note: "A `Menu` entry and its items.",
    phase: 8,
    reason: "phase",
  },
  "Menu/MenuAction.tsx": {
    kind: "option",
    note: "A menu item: an `option` entry in an open menu.",
    phase: 8,
    reason: "phase",
  },
  "Modal/Modal.tsx": {
    kind: "visibility",
    note: "A `Modal` entry: the kinds table lists it under `visibility`.",
    phase: 8,
    reason: "phase",
  },
  "Nav/Nav.tsx": {
    kind: "visibility",
    note: "Its `useVisibility` opens the overflow popover that holds the links that do not fit.",
    phase: 8,
    reason: "phase",
  },
  "Overlay/OverlayPanel.tsx": {
    kind: "visibility",
    note: "The panel under Dialog, Modal, and Popover.",
    phase: 8,
    reason: "phase",
  },
  "Popover/Popover.tsx": {
    kind: "visibility",
    note: "A `Popover` entry, with its declared reveal edge.",
    phase: 8,
    reason: "phase",
  },
  "PortraitTiles/PortraitTiles.tsx": {
    note: "Phase 5 registers links, and a tile with an `href` is a link the list draws itself, as the router's link or an `<a>`, not through TextLink; a tile with `onSelect` is a `<button>`. Each tile needs its own registration and a test that its name is the tile's label.",
    kind: "link",
    phase: 5,
    reason: "overdue",
  },
  "RadioGroup/RadioGroupOption.tsx": {
    note: "An option. RadioGroup tracks its element.",
    of: "RadioGroup/RadioGroup.tsx",
    reason: "part",
  },
  "RangeSlider/RangeSlider.tsx": {
    note: "The kinds table names it `number`, with a `[number, number]` value. Two thumbs need design.",
    reason: "unscheduled",
  },
  "RouterLink/AnchorLink.tsx": {
    note: "The default link element. The link that renders it registers (phase 5b).",
    of: "RouterLink/UnstyledLink.tsx",
    reason: "part",
  },
  "ScheduleBoard/ScheduleItem.tsx": {
    note: "An item's `<button>`. A follow-up.",
    reason: "unscheduled",
  },
  "SearchInput/SearchInput.tsx": {
    note: "The kinds table names it `text`, and phase 5b left its `<input>` out. Its clear button is an IconButton, which registers.",
    reason: "unscheduled",
  },
  "SegmentedControl/SegmentedOption.tsx": {
    note: "An option. SegmentedControl tracks its element.",
    of: "SegmentedControl/SegmentedControl.tsx",
    reason: "part",
  },
  "Select/Select.tsx": {
    note: "The native Select is deprecated and gets no entry (section 2).",
    reason: "noEntry",
  },
  "Shell/Shell.tsx": {
    note: "Its one `<a>` is the skip link to its own main region. It moves focus, not the page.",
    reason: "noEntry",
  },
  "SortableTableHeader/SortableTableHeader.tsx": {
    note: "A column's sort `<button>`. A follow-up.",
    reason: "unscheduled",
  },
  "Tabs/TabTrigger.tsx": {
    note: "A tab. Tabs tracks its element.",
    of: "Tabs/PanelTabs.tsx",
    reason: "part",
  },
  "TimecodeInput/TimecodeInput.tsx": {
    note: "Its value is a timecode, typed. The kinds table does not place it. Needs design.",
    reason: "unscheduled",
  },
  "Toast/Toast.tsx": {
    note: "The kinds table names its status, read only. Its dismiss button is an IconButton, which registers.",
    reason: "unscheduled",
  },
  "Toolbar/Toolbar.tsx": {
    kind: "visibility",
    note: "Its `useVisibility` opens the overflow menu that holds the items that do not fit. Its items are Buttons and IconButtons, which register.",
    phase: 8,
    reason: "phase",
  },
  "Tooltip/Tooltip.tsx": {
    note: "Its visibility follows hover and focus on its trigger, and it holds no control: its text names or describes the trigger, which registers on its own. The kinds table does not list it.",
    reason: "noEntry",
  },
  "htmlEditor/HtmlEditor.tsx": {
    note: "A rich-text editor. Its value is HTML, which no kind holds. Needs design.",
    reason: "unscheduled",
  },
  "htmlEditor/HtmlView.tsx": {
    note: "`createElement` draws only `safeHtml.ts`'s allowed tags, none of them a control, and an `<a>` with an `href` renders as a TextLink, which registers (phase 5b).",
    reason: "noEntry",
  },
  "markdownEditorCodeMirror/MarkdownEditorCodeMirror.tsx": {
    note: "A CodeMirror editor. Its value is markdown text in an editor the check cannot read. Needs design.",
    reason: "unscheduled",
  },
  "markdownEditorCodeMirror/MarkdownView.tsx": {
    note: "Read-only markdown in CodeMirror, with content links and task checkboxes drawn by CodeMirror. Needs design.",
    reason: "unscheduled",
  },
  "reactRouter/ReactRouterLink.tsx": {
    note: "The router link an app gives RouterLinkProvider. The link that renders it registers (phase 5b), as for AnchorLink.",
    reason: "noEntry",
  },
}

const readProgram = () => {
  const parsed = ts.getParsedCommandLineOfConfigFile(
    join(packageDirectory, "tsconfig.json"),
    {},
    {
      ...ts.sys,
      onUnRecoverableConfigFileDiagnostic: (diagnostic) => {
        throw new Error(
          ts.flattenDiagnosticMessageText(
            diagnostic.messageText,
            "\n",
          ),
        )
      },
    },
  )

  if (!parsed) {
    throw new Error("ui's tsconfig.json did not parse.")
  }

  return ts.createProgram({
    options: parsed.options,
    rootNames: parsed.fileNames,
  })
}

const report = readSourceRule({
  logicSourceDirectory,
  program: readProgram(),
  sourceDirectory,
})

const getStatus = (module: string) =>
  readStatus(report, module)

const describeFacts = (module: string) => {
  const facts = report.modules.get(module)

  if (!facts) {
    return "is not a module that renders"
  }

  return [
    ...[...facts.stateHooks].map((hook) => `calls ${hook}`),
    ...[...facts.controls].map(
      (control) => `renders ${control}`,
    ),
    ...[...facts.composes]
      .filter((one) => report.flagged.has(one))
      .map((one) => `renders ${one}`),
  ].join("; ")
}

test("the rule reads the whole package, and finds the entries phase 5 registered", () => {
  // A broken reader that sees nothing would pass every rule below,
  // so it must see the package and the controls it already knows.
  expect(report.modules.size).toBeGreaterThan(100)
  expect(report.flagged.size).toBeGreaterThan(80)

  expect([...report.stateHookNames].sort()).toEqual([
    "createMultiplePicker",
    "createSinglePicker",
    "createStatus",
    "createVisibility",
    "createVisibilityGroup",
    "useMultiplePicker",
    "useSinglePicker",
    "useStatus",
    "useVisibility",
    "useVisibilityGroup",
  ])

  const registering = [...report.flagged]
    .filter((module) => getStatus(module) === "registers")
    .sort()

  expect(registering).toEqual([
    "Accordion/Accordion.tsx",
    "BadgeButton/BadgeButton.tsx",
    "Button/Button.tsx",
    "ButtonLink/ButtonLink.tsx",
    "CatalogPicker/CatalogPicker.tsx",
    "Checkbox/Checkbox.tsx",
    "ColorPalette/ColorPalette.tsx",
    "DisplayMap/DisplayMapPicker.tsx",
    "IconButton/IconButton.tsx",
    "Nav/NavLink.tsx",
    "Picker/Picker.tsx",
    "RadioGroup/RadioGroup.tsx",
    "RouterLink/UnstyledLink.tsx",
    "SegmentedControl/SegmentedControl.tsx",
    "Slider/Slider.tsx",
    "Switch/Switch.tsx",
    "Tabs/PanelTabs.tsx",
    "Tabs/TabLink.tsx",
    "TextLink/TextLink.tsx",
    // `Field` registers through `useNativeAgentControl`, but renders
    // its caller's control by cloning it, so it renders none itself.
  ])

  expect(getStatus("Field/Field.tsx")).toBe("registers")

  // Pinned as the registering list is, so a module that starts to
  // contribute is a choice someone made.
  expect(
    [...report.modules.keys()]
      .filter(
        (module) => getStatus(module) === "contributes",
      )
      .sort(),
  ).toEqual(Object.keys(contributors).sort())
})

test("each contributing module is listed, and its owner renders it and registers", () => {
  expect(
    readContributorProblems({ contributors, report }),
  ).toEqual([])
})

test("every ui module that calls a state-kind hook or renders a control registers, contributes, or is listed with a reason", () => {
  const listed = new Set([
    ...composesOnly,
    ...Object.keys(exemptions),
  ])

  const unaccounted = [...report.flagged]
    .filter(
      (module) =>
        getStatus(module) === "neither" &&
        !listed.has(module),
    )
    .sort()
    .map(
      (module) =>
        `${module}: ${describeFacts(module)}. Register it or contribute it (see packages/ui/README.md, "Adding a component"), or list it in agentSourceRule.test.ts with a reason.`,
    )

  expect(unaccounted).toEqual([])
})

test("no listed module registers, contributes, is gone, or no longer needs its row", () => {
  const stale = [
    ...composesOnly,
    ...Object.keys(exemptions),
  ].flatMap((module) => {
    const status = getStatus(module)

    if (status === "missing") {
      return [`${module}: no such module renders`]
    }

    if (status !== "neither") {
      return [
        `${module}: it ${status} now, so remove its row`,
      ]
    }

    if (!report.flagged.has(module)) {
      return [
        `${module}: it calls no state-kind hook and renders no control now, so remove its row`,
      ]
    }

    return []
  })

  expect(stale).toEqual([])
})

test("a module is listed once", () => {
  expect(
    composesOnly.filter((module) => module in exemptions),
  ).toEqual([])

  expect(new Set(composesOnly).size).toBe(
    composesOnly.length,
  )
})

test("each composes-only module renders no control and calls no state-kind hook of its own", () => {
  const wrong = composesOnly.flatMap((module) => {
    const facts = report.modules.get(module)

    return facts &&
      (facts.controls.size > 0 || facts.stateHooks.size > 0)
      ? [`${module}: ${describeFacts(module)}`]
      : []
  })

  expect(wrong).toEqual([])
})

test("each exemption's reason holds", async () => {
  expect(
    readExemptionProblems({
      builtPhase: BUILT_PHASE,
      design: await readFile(designFile, "utf8"),
      exemptions,
      report,
    }),
  ).toEqual([])
})
