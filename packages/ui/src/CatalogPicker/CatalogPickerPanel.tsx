import { useUniqueId } from "@charcuterie/logic"
import type { AgentNode } from "@charcuterie/logic/agent/react"
import { AgentOwnedPlaceScope } from "@charcuterie/logic/agent/react"
import type { ControlSize } from "@charcuterie/tokens"
import type {
  KeyboardEvent as ReactKeyboardEvent,
  ReactNode,
  RefObject,
} from "react"
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react"

import { requireAgentPart } from "../agentNames.ts"
import type { PickerAgentLink } from "../pickerAgent.ts"
import { trackPickerChoice } from "../pickerAgent.ts"
import { SearchInput } from "../SearchInput/SearchInput.tsx"
import { toClassName } from "../toClassName.ts"
import { CatalogPickerOption } from "./CatalogPickerOption.tsx"
import { CatalogPickerRail } from "./CatalogPickerRail.tsx"
import {
  buildCatalogSections,
  buildCatalogTabs,
  type CatalogPickerGroup,
  type CatalogPickerItem,
  pickInitialTabKey,
  toQueryWords,
} from "./catalogPickerView.ts"

export type CatalogPickerPanelProps = {
  /**
   * **Internal** to `CatalogPicker`: leave it unset. Inside an agent
   * provider, the picker's link, which holds each listed row's element
   * for the picker's one agent entry. Without it, a row gets no ref.
   */
  agentLink?: PickerAgentLink | null
  /**
   * **Internal** to `CatalogPicker`: leave it unset. Inside an agent
   * provider, the picker's entry, or its composite's, which owns the
   * search field's clear button, so a picker that is hidden or
   * read-denied takes the button along. The button also follows the
   * marks on the picker's trigger, which `agentLink` holds. Without it, the button registers as a button of
   * its own, as in 4.33.0.
   */
  agentOwner?: AgentNode | null
  /** The glyph inside the search field's clear button. Without one there is no clear button; Escape clears. */
  clearIcon?: ReactNode
  /** The query the panel opens with. For the stories' boards; `CatalogPicker` always opens empty. */
  defaultQuery?: string
  emptyLabel: string
  favorites: readonly string[]
  favoritesLabel: string
  groups: readonly CatalogPickerGroup[]
  /** The search field, for the overlay's initial focus. */
  inputRef?: RefObject<HTMLInputElement | null>
  /** Already stepped down for a short window by `usePanelItemSize`. */
  itemSize: ControlSize
  items: readonly CatalogPickerItem[]
  /** What the picker is for. Names the search field and the list, and (as "<label> groups") the rail. */
  label: string
  /** Escape on an empty query. The Escape is consumed before this runs, so no enclosing overlay sees it. */
  onDismiss: () => void
  onSelect: (value: string) => void
  searchPlaceholder: string
  value?: string
}

const SEARCH_SIZE: Record<ControlSize, "lg" | "md"> = {
  lg: "lg",
  md: "md",
  sm: "md",
}

const GROUP_HEADING_INSET_CLASS: Record<
  ControlSize,
  string
> = {
  lg: "px-(--control-padding-inline-lg)",
  md: "px-(--control-padding-inline-md)",
  sm: "px-(--control-padding-inline-sm)",
}

/**
 * How many frames the panel waits for its height cap before it gives
 * up on centring the chosen row. `useAnchoredOverlay` writes the cap
 * onto the element inside floating-ui's `size` middleware, a frame or
 * two after mount, and until then the list has nothing to scroll.
 */
const SCROLL_ATTEMPTS = 5

const nextEnabledIndex = (
  rows: readonly { item: CatalogPickerItem }[],
  from: number,
  step: number,
) => {
  for (
    let index = from + step;
    index >= 0 && index < rows.length;
    index += step
  ) {
    if (rows[index]?.item.isDisabled !== true) {
      return index
    }
  }

  return from
}

/**
 * The panel's contents: the rail, the search field, and the grouped
 * listbox. `CatalogPicker` renders it inside its anchored overlay, and
 * it mounts fresh on every open, so the tab, the query and the
 * highlight all start from the chosen value each time.
 *
 * ### The ARIA shape
 *
 * - The **search field** is the `role="combobox"` and keeps focus,
 *   exactly as in `Combobox`: arrows move `aria-activedescendant`
 *   through the options, Enter chooses, Escape clears a query and then
 *   closes.
 * - The **list** is one `role="listbox"`. Search results sit in
 *   labelled `role="group"`s, one per group, the APG grouped-listbox
 *   shape `CommandPalette` uses.
 * - The **rail** is a vertical `role="toolbar"` of toggle buttons
 *   (`aria-pressed`). See `CatalogPickerRail` for why it is not a
 *   `tablist`.
 *
 * Tab and Shift+Tab cycle through the search field, its clear button
 * while it shows, and the rail, and nowhere else: the panel is two tab
 * stops (three with a query and a clear button) however long the rail
 * is.
 *
 * ### The highlight follows a value, not a position
 *
 * The active row is remembered by its `value`, so a catalog that
 * refreshes while the panel is open — rows reordered, rows added — keeps
 * the same row highlighted, and Enter chooses what the person saw. Only
 * when that row leaves the view, or becomes disabled, is the highlight
 * reseeded: to the chosen row if the view shows it, else the first
 * enabled row.
 */
/** The search field's owned place adds no name to an entry's place. */
const readNoLabel = () => ""

export const CatalogPickerPanel = ({
  clearIcon,
  defaultQuery = "",
  emptyLabel,
  favorites,
  favoritesLabel,
  groups,
  inputRef: externalInputRef,
  itemSize,
  items,
  label,
  onDismiss,
  onSelect,
  searchPlaceholder,
  agentLink,
  agentOwner,
  value,
}: CatalogPickerPanelProps): ReactNode => {
  const listId = useUniqueId()

  const ownInputRef = useRef<HTMLInputElement>(null)

  const inputRef = externalInputRef ?? ownInputRef

  const listRef = useRef<HTMLDivElement>(null)

  const railRef = useRef<HTMLDivElement>(null)

  const tabs = useMemo(
    () =>
      buildCatalogTabs({
        favorites,
        favoritesLabel,
        groups,
        items,
      }),
    [favorites, favoritesLabel, groups, items],
  )

  const [tabKey, setTabKey] = useState(() =>
    pickInitialTabKey({ favorites, items, tabs, value }),
  )

  const [query, setQuery] = useState(defaultQuery)

  const isSearching = toQueryWords(query).length > 0

  // A tab that has since left the rail (its last row went away) falls
  // back to the first one rather than browsing nothing.
  const currentTab =
    tabs.find((tab) => tab.key === tabKey) ?? tabs[0]

  const sections = useMemo(
    () =>
      buildCatalogSections({
        favorites,
        groups,
        items,
        query,
        tab: currentTab,
      }),
    [currentTab, favorites, groups, items, query],
  )

  const groupById = useMemo(
    () =>
      new Map(
        groups.map((group) => [group.id, group] as const),
      ),
    [groups],
  )

  const favoriteValues = useMemo(
    () => new Set(favorites),
    [favorites],
  )

  const indexedSections = useMemo(() => {
    let index = 0

    return sections.map((section, sectionIndex) => ({
      ...section,
      // By position, never from the group's `id`: an `id` with a space
      // in it would split the `aria-labelledby` reference in two.
      headingId: `${listId}-heading-${sectionIndex}`,
      rows: section.items.map((item) => ({
        id: `${listId}-option-${index}`,
        index: index++,
        item,
      })),
    }))
  }, [listId, sections])

  const rows = indexedSections.flatMap(
    (section) => section.rows,
  )

  /**
   * Where the highlight lands for a fresh view: the chosen row when the
   * view shows it, else the first enabled row. A live query always
   * takes the top match — the 2026-08-25 `Combobox` rule, a filter
   * owns the highlight.
   */
  const toSeedValue = (
    viewRows: readonly { item: CatalogPickerItem }[],
    isQueryLive: boolean,
  ) => {
    if (!isQueryLive && value !== undefined) {
      const chosenRow = viewRows.find(
        (row) =>
          row.item.value === value &&
          row.item.isDisabled !== true,
      )

      if (chosenRow !== undefined) {
        return chosenRow.item.value
      }
    }

    return viewRows[nextEnabledIndex(viewRows, -1, 1)]?.item
      .value
  }

  const [activeValue, setActiveValue] = useState(() =>
    toSeedValue(rows, isSearching),
  )

  /**
   * The scroll a fresh view still owes: centre the chosen row, or go
   * back to the top. A new object per view change, so asking twice for
   * the same row is never a no-op.
   */
  const [pendingScroll, setPendingScroll] =
    useState<null | {
      attempt: number
      isCentred: boolean
    }>({ attempt: 0, isCentred: !isSearching })

  const resolvedActiveIndex = rows.findIndex(
    (row) =>
      row.item.value === activeValue &&
      row.item.isDisabled !== true,
  )

  // The highlighted row left the view, or was disabled, under a
  // catalog refresh: reseed it now, during this render, rather than let
  // Enter fall on nothing or on whatever row took its place.
  // A refresh is not a new query, so the chosen row comes first even
  // while a search runs.
  if (resolvedActiveIndex < 0) {
    const seedValue = toSeedValue(rows, false)

    if (seedValue !== activeValue) {
      setActiveValue(seedValue)
    }
  }

  const activeRow =
    resolvedActiveIndex < 0
      ? undefined
      : rows[resolvedActiveIndex]

  const moveActive = (index: number) => {
    const row = rows[index]

    if (row !== undefined) {
      setActiveValue(row.item.value)
    }
  }

  const reseed = (
    nextRows: readonly { item: CatalogPickerItem }[],
    isQueryLive: boolean,
  ) => {
    setActiveValue(toSeedValue(nextRows, isQueryLive))

    setPendingScroll({
      attempt: 0,
      isCentred: !isQueryLive,
    })
  }

  const toRows = (nextQuery: string, nextTabKey?: string) =>
    buildCatalogSections({
      favorites,
      groups,
      items,
      query: nextQuery,
      tab:
        tabs.find((tab) => tab.key === nextTabKey) ??
        tabs[0],
    }).flatMap((section) =>
      section.items.map((item) => ({ item })),
    )

  const changeQuery = (nextQuery: string) => {
    setQuery(nextQuery)

    reseed(
      toRows(nextQuery, tabKey),
      toQueryWords(nextQuery).length > 0,
    )
  }

  const clearQuery = () => {
    changeQuery("")
  }

  const showTab = (nextTabKey: string) => {
    setTabKey(nextTabKey)

    // A tab is a request to see that group, so a search in progress
    // gives way to it rather than leaving the click with no effect.
    setQuery("")

    reseed(toRows("", nextTabKey), false)
  }

  // The scroll lives in an effect because the list has to exist, and
  // be capped, before it can move. Writing `scrollTop` on the list
  // itself (rather than `scrollIntoView`) keeps the page behind the
  // panel from scrolling along with it.
  useEffect(() => {
    if (pendingScroll === null) {
      return
    }

    const list = listRef.current

    if (list === null) {
      setPendingScroll(null)

      return
    }

    if (!pendingScroll.isCentred) {
      list.scrollTop = 0

      setPendingScroll(null)

      return
    }

    const row =
      activeRow === undefined
        ? null
        : document.getElementById(activeRow.id)

    if (row === null) {
      list.scrollTop = 0

      setPendingScroll(null)

      return
    }

    if (
      pendingScroll.attempt < SCROLL_ATTEMPTS &&
      (pendingScroll.attempt === 0 ||
        list.scrollHeight <= list.clientHeight)
    ) {
      const frame = requestAnimationFrame(() => {
        setPendingScroll({
          attempt: pendingScroll.attempt + 1,
          isCentred: true,
        })
      })

      return () => {
        cancelAnimationFrame(frame)
      }
    }

    const listBox = list.getBoundingClientRect()
    const rowBox = row.getBoundingClientRect()

    list.scrollTop +=
      rowBox.top -
      listBox.top -
      (list.clientHeight - rowBox.height) / 2

    setPendingScroll(null)
  }, [activeRow, pendingScroll])

  // Keep the highlight in view as the arrows move it, by the least
  // scroll that shows it.
  useEffect(() => {
    if (pendingScroll !== null || activeRow === undefined) {
      return
    }

    const list = listRef.current
    const row = document.getElementById(activeRow.id)

    if (list === null || row === null) {
      return
    }

    const listBox = list.getBoundingClientRect()
    const rowBox = row.getBoundingClientRect()

    if (rowBox.top < listBox.top) {
      list.scrollTop -= listBox.top - rowBox.top
    } else if (rowBox.bottom > listBox.bottom) {
      list.scrollTop += rowBox.bottom - listBox.bottom
    }
  }, [activeRow, pendingScroll])

  const searchBoxRef = useRef<HTMLDivElement>(null)

  /** The search field's clear button, while it shows. */
  const findClearButton = () =>
    searchBoxRef.current?.querySelector<HTMLButtonElement>(
      "button",
    ) ?? null

  const focusRail = () => {
    const rail = railRef.current

    if (rail === null) {
      return false
    }

    const target = rail.querySelector<HTMLElement>(
      '[tabindex="0"]',
    )

    target?.focus()

    return target !== null
  }

  /**
   * The element inside the panel that last took focus, and whether it
   * was on the rail. A catalog refresh can take that element away — a
   * rail button whose group lost its last row — and the browser then
   * drops focus on `<body>`, outside the panel. The layout effect below
   * puts it back, before anything is painted.
   */
  const lastFocusRef = useRef<null | {
    element: HTMLElement
    isOnRail: boolean
  }>(null)

  useLayoutEffect(() => {
    const lastFocus = lastFocusRef.current

    if (
      lastFocus === null ||
      lastFocus.element.isConnected ||
      (document.activeElement !== null &&
        document.activeElement !== document.body)
    ) {
      return
    }

    lastFocusRef.current = null

    if (!(lastFocus.isOnRail && focusRail())) {
      inputRef.current?.focus()
    }
  })

  const handleEscape = (
    keyboardEvent: ReactKeyboardEvent<HTMLElement>,
  ) => {
    keyboardEvent.preventDefault()

    // Handled here, so it goes no further: an enclosing `Dialog` or
    // `Modal` listens for Escape on the document, and would close
    // under the picker on the same key press.
    keyboardEvent.stopPropagation()

    if (query.length > 0) {
      changeQuery("")

      return
    }

    onDismiss()
  }

  const handleSearchKeyDown = (
    keyboardEvent: ReactKeyboardEvent<HTMLInputElement>,
  ) => {
    // An input method editor is mid-word: its Enter commits the word,
    // its Escape cancels it, and its arrows move its own candidates.
    // None of them is the picker's. (`keyCode` 229 is the "IME busy"
    // code browsers report on the keydown that ends a composition.)
    if (
      keyboardEvent.nativeEvent.isComposing ||
      keyboardEvent.keyCode === 229
    ) {
      return
    }

    switch (keyboardEvent.key) {
      case "ArrowDown": {
        keyboardEvent.preventDefault()
        moveActive(
          nextEnabledIndex(rows, resolvedActiveIndex, 1),
        )

        return
      }
      case "ArrowUp": {
        keyboardEvent.preventDefault()
        moveActive(
          resolvedActiveIndex < 0
            ? nextEnabledIndex(rows, rows.length, -1)
            : nextEnabledIndex(
                rows,
                resolvedActiveIndex,
                -1,
              ),
        )

        return
      }
      // Home and End are not here: they move the caret, as in any text
      // field and in `Combobox` (the APG editable-combobox contract).
      case "Enter": {
        if (activeRow === undefined) {
          return
        }

        keyboardEvent.preventDefault()
        onSelect(activeRow.item.value)

        return
      }
      case "Escape": {
        handleEscape(keyboardEvent)

        return
      }
      case "Tab": {
        // Forward, a showing clear button is next in the page's own
        // order, so the browser takes it there.
        if (
          !keyboardEvent.shiftKey &&
          findClearButton() !== null
        ) {
          return
        }

        // The cycle stays inside the panel: with no rail, Shift+Tab
        // goes back round to a showing clear button, and a field
        // alone keeps focus.
        keyboardEvent.preventDefault()

        if (!focusRail() && keyboardEvent.shiftKey) {
          findClearButton()?.focus()
        }

        return
      }
      default:
    }
  }

  /**
   * Keys on the clear button, which `SearchInput` draws: Tab goes on to
   * the rail (Shift+Tab goes back to the field by itself), and Escape
   * does what it does in the field.
   */
  const handleSearchBoxKeyDown = (
    keyboardEvent: ReactKeyboardEvent<HTMLDivElement>,
  ) => {
    const clearButton = findClearButton()

    if (
      clearButton === null ||
      keyboardEvent.target !== clearButton
    ) {
      return
    }

    if (keyboardEvent.key === "Escape") {
      // The clear button leaves with the query: move off it first.
      inputRef.current?.focus()

      handleEscape(keyboardEvent)

      return
    }

    if (
      keyboardEvent.key === "Tab" &&
      !keyboardEvent.shiftKey
    ) {
      // On to the rail, or round to the field when there is none.
      keyboardEvent.preventDefault()

      if (!focusRail()) {
        inputRef.current?.focus()
      }
    }
  }

  const hasRows = rows.length > 0

  const searchInput = (
    <SearchInput
      aria-activedescendant={activeRow?.id}
      aria-autocomplete="list"
      aria-controls={hasRows ? listId : undefined}
      aria-expanded={hasRows}
      aria-label={label}
      autoCapitalize="off"
      autoComplete="off"
      autoCorrect="off"
      clearIcon={clearIcon ?? null}
      isClearVisible={
        clearIcon !== undefined && query.length > 0
      }
      onChange={(changeEvent) => {
        changeQuery(changeEvent.currentTarget.value)
      }}
      onClear={clearQuery}
      onKeyDown={handleSearchKeyDown}
      placeholder={searchPlaceholder}
      ref={inputRef}
      role="combobox"
      size={SEARCH_SIZE[itemSize]}
      spellCheck={false}
      value={query}
    />
  )

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: only records which control inside took focus (see `lastFocusRef`); the controls themselves are the focusable elements.
    <div
      className="flex min-h-0 min-w-0 flex-1"
      onFocus={(focusEvent) => {
        lastFocusRef.current = {
          element: focusEvent.target,
          isOnRail:
            railRef.current?.contains(focusEvent.target) ??
            false,
        }
      }}
    >
      {tabs.length > 0 ? (
        <CatalogPickerRail
          currentTabKey={
            isSearching ? undefined : currentTab?.key
          }
          itemSize={itemSize}
          label={`${label} groups`}
          onEscape={handleEscape}
          onLeave={(isBackward) => {
            // Backward from the rail is the clear button while it
            // shows, the field otherwise; forward is the field.
            const clearButton = isBackward
              ? findClearButton()
              : null

            if (clearButton === null) {
              inputRef.current?.focus()
            } else {
              clearButton.focus()
            }
          }}
          onShowTab={showTab}
          ref={railRef}
          tabs={tabs}
        />
      ) : null}

      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        {/* biome-ignore lint/a11y/noStaticElementInteractions: only listens for keys bubbling up from the clear button inside, which is the focusable control. */}
        <div
          className="shrink-0 border-border-subtle border-b p-1.5"
          onKeyDown={handleSearchBoxKeyDown}
          ref={searchBoxRef}
        >
          {agentOwner === undefined ? (
            searchInput
          ) : (
            // An owned place with no name: the clear button keeps the
            // entry it had, with no place added. It goes with the entry
            // it is filed under, the picker's or a composite's, and with
            // the marks on the picker's own trigger, so a trigger that is
            // hidden or private takes it along inside a composite too. A
            // trigger that cannot be found withholds it.
            <AgentOwnedPlaceScope
              getElement={() =>
                requireAgentPart(
                  agentLink?.elements.get("trigger"),
                )
              }
              getLabel={readNoLabel}
              owner={agentOwner}
            >
              {searchInput}
            </AgentOwnedPlaceScope>
          )}
        </div>

        {hasRows ? (
          <div
            aria-label={label}
            className="charcuterie-scrollbar min-h-0 flex-1 overflow-y-auto overscroll-contain p-1"
            id={listId}
            ref={listRef}
            role="listbox"
          >
            {indexedSections.map((section) => {
              const options = section.rows.map((row) => (
                <CatalogPickerOption
                  group={
                    row.item.groupId === null
                      ? undefined
                      : groupById.get(row.item.groupId)
                  }
                  id={row.id}
                  isActive={
                    row.index === resolvedActiveIndex
                  }
                  isFavorite={favoriteValues.has(
                    row.item.value,
                  )}
                  isSelected={row.item.value === value}
                  item={row.item}
                  itemSize={itemSize}
                  // By value, never by position: a refresh that moves
                  // rows must not hand a half-done click on one row's
                  // button to another row. A row that moves to another
                  // section gets a new button, which cancels the click.
                  key={row.item.value}
                  onChoose={onSelect}
                  ref={
                    agentLink
                      ? trackPickerChoice(
                          agentLink,
                          row.item.value,
                        )
                      : undefined
                  }
                  onPoint={() => {
                    if (
                      row.index !== resolvedActiveIndex &&
                      row.item.isDisabled !== true
                    ) {
                      setActiveValue(row.item.value)
                    }
                  }}
                />
              ))

              return section.heading === undefined ? (
                <div
                  className="not-first:mt-1"
                  key={section.key}
                  role="presentation"
                >
                  {options}
                </div>
              ) : (
                // biome-ignore lint/a11y/useSemanticElements: a listbox group is `role="group"` (ARIA APG); a `<fieldset>` is invalid content inside `role="listbox"`.
                <div
                  aria-labelledby={section.headingId}
                  className="not-first:mt-1"
                  key={section.key}
                  role="group"
                >
                  <div
                    className={toClassName(
                      GROUP_HEADING_INSET_CLASS[itemSize],
                      "pt-1.5 pb-0.5 font-medium text-content-secondary text-xs",
                    )}
                    id={section.headingId}
                  >
                    {section.heading}
                  </div>

                  {options}
                </div>
              )
            })}
          </div>
        ) : (
          <p className="m-0 px-4 py-6 text-center text-content-muted text-sm">
            {emptyLabel}
          </p>
        )}
      </div>
    </div>
  )
}
