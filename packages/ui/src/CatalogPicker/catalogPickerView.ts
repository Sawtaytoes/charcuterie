import type { ReactNode } from "react"

/**
 * One rail tab's subject: a provider, a vendor, an account — whatever
 * the catalog is browsed by.
 */
export type CatalogPickerGroup = {
  /**
   * Draws the initials badge (when the group has no `icon`) and rings
   * the icon. Any CSS color. It is a ring, never the text or the fill
   * behind text, so it cannot fail the contrast gate.
   */
  accentColor?: string
  /** The app's own icon. Charcuterie ships none; without one the group gets an initials badge. */
  icon?: ReactNode
  /** Unique across `groups`. A later group with an `id` already used is dropped, with a console warning. */
  id: string
  /** The rail tab's accessible name and tooltip, and the heading over this group's search results. */
  label: string
}

export type CatalogPickerItem = {
  /** Secondary text beside the label — an account, a slug. Searched. */
  description?: string
  /**
   * The group this item is browsed under, or `null` for none. An item
   * with no group — or with a `groupId` that names no group — is
   * listed on every tab, after the pinned-start rows, so it is never
   * out of reach.
   */
  groupId: string | null
  /** Overrides the group's icon or badge for this row. */
  icon?: ReactNode
  isDisabled?: boolean
  /**
   * The row's visible label and the trigger's text, and the first part
   * of the row's accessible name (then the description, then the
   * group). Searched.
   */
  label: string
  /**
   * Shown at the top (`"start"`) or the bottom (`"end"`) of every rail
   * view, and of the search results when it matches — a "Default"
   * choice that belongs to no tab.
   */
  pinned?: "end" | "start"
  /** Unique across `items`. A later item with a `value` already used is dropped, with a console warning. */
  value: string
}

/**
 * A tab on the rail. Keys are prefixed so a group whose `id` is
 * `"favorites"` cannot collide with the favorites tab.
 */
export type CatalogPickerTab =
  | {
      key: typeof FAVORITES_TAB_KEY
      kind: "favorites"
      label: string
    }
  | {
      group: CatalogPickerGroup
      key: string
      kind: "group"
      label: string
    }

/**
 * One run of rows. A section with a `heading` is a labelled
 * `role="group"` inside the listbox; one without is a plain run of
 * options (pinned rows, and a browsing tab's own rows).
 */
export type CatalogPickerSection = {
  heading?: string
  items: readonly CatalogPickerItem[]
  key: string
}

export const FAVORITES_TAB_KEY = "favorites:"

export const toGroupTabKey = (groupId: string) =>
  `group:${groupId}`

/**
 * The catalog with every repeated item `value` and group `id` dropped:
 * **the first one wins**. A value names one row, so two rows with one
 * value would both read as chosen, and the trigger, the Favorites tab
 * and the highlight could each settle on a different one. The dropped
 * values and ids are returned so the picker can warn about them.
 */
export const toUniqueCatalog = ({
  groups,
  items,
}: {
  groups: readonly CatalogPickerGroup[]
  items: readonly CatalogPickerItem[]
}) => {
  const groupIds = new Set<string>()
  const duplicateGroupIds: string[] = []

  const uniqueGroups = groups.filter((group) => {
    if (groupIds.has(group.id)) {
      duplicateGroupIds.push(group.id)

      return false
    }

    groupIds.add(group.id)

    return true
  })

  const itemValues = new Set<string>()
  const duplicateItemValues: string[] = []

  const uniqueItems = items.filter((item) => {
    if (itemValues.has(item.value)) {
      duplicateItemValues.push(item.value)

      return false
    }

    itemValues.add(item.value)

    return true
  })

  return {
    duplicateGroupIds,
    duplicateItemValues,
    groups:
      duplicateGroupIds.length === 0
        ? groups
        : uniqueGroups,
    items:
      duplicateItemValues.length === 0
        ? items
        : uniqueItems,
  }
}

/**
 * Whether a row is listed on every tab rather than under one: a pinned
 * row, and an unpinned row with no group (or a `groupId` that names no
 * group). Without this an ungrouped row would be on no tab at all, and
 * reachable only by search.
 */
export const isOnEveryTab = ({
  groupIds,
  item,
}: {
  groupIds: ReadonlySet<string>
  item: CatalogPickerItem
}) =>
  item.pinned !== undefined ||
  item.groupId === null ||
  !groupIds.has(item.groupId)

/**
 * The words of a query, lowercased. Whitespace separates them; an
 * all-space query has none, and is treated as no query.
 */
export const toQueryWords = (query: string) =>
  query
    .toLowerCase()
    .split(/\s+/u)
    .filter((word) => word.length > 0)

/**
 * Substring match, case-insensitive, every word required: "opus 5"
 * finds "Claude Opus 5.5", and so does "5 opus". The text searched is
 * the label, the description and the group's label, so typing a
 * provider name lists that provider's rows.
 */
export const isCatalogItemMatch = ({
  groupLabel,
  item,
  words,
}: {
  groupLabel: string | undefined
  item: CatalogPickerItem
  words: readonly string[]
}) => {
  const haystack = [
    item.label,
    item.description ?? "",
    groupLabel ?? "",
  ]
    .join("\n")
    .toLowerCase()

  return words.every((word) => haystack.includes(word))
}

/**
 * The favorites, resolved to items in `favorites` order, once each. A
 * value that names no item is skipped. A pinned or ungrouped favorite
 * is included here — it counts toward showing the Favorites tab — but
 * the tab lists it only once, where every tab lists it.
 */
export const resolveFavoriteItems = ({
  favorites,
  items,
}: {
  favorites: readonly string[]
  items: readonly CatalogPickerItem[]
}) => {
  const byValue = new Map<string, CatalogPickerItem>()

  for (const item of items) {
    if (!byValue.has(item.value)) {
      byValue.set(item.value, item)
    }
  }

  const seen = new Set<string>()

  return favorites.flatMap((value) => {
    const item = byValue.get(value)

    if (item === undefined || seen.has(value)) {
      return []
    }

    seen.add(value)

    return [item]
  })
}

/**
 * The rail, top to bottom: the favorites tab when any favorite
 * resolves, then one tab per group that has a row of its own, in
 * `groups` order.
 */
export const buildCatalogTabs = ({
  favorites,
  favoritesLabel,
  groups,
  items,
}: {
  favorites: readonly string[]
  favoritesLabel: string
  groups: readonly CatalogPickerGroup[]
  items: readonly CatalogPickerItem[]
}): CatalogPickerTab[] => {
  const groupIdsWithRows = new Set(
    items
      .filter((item) => item.pinned === undefined)
      .map((item) => item.groupId),
  )

  const groupTabs = groups
    .filter((group) => groupIdsWithRows.has(group.id))
    .map(
      (group): CatalogPickerTab => ({
        group,
        key: toGroupTabKey(group.id),
        kind: "group",
        label: group.label,
      }),
    )

  const hasFavorites =
    resolveFavoriteItems({ favorites, items }).length > 0

  return hasFavorites
    ? [
        {
          key: FAVORITES_TAB_KEY,
          kind: "favorites",
          label: favoritesLabel,
        },
        ...groupTabs,
      ]
    : groupTabs
}

/**
 * Where a fresh open lands: Favorites when the chosen value is a
 * favorite or a row on every tab (and there are favorites), else the
 * chosen row's group, else Favorites, else the first group.
 * `undefined` only for an empty rail.
 */
export const pickInitialTabKey = ({
  favorites,
  items,
  tabs,
  value,
}: {
  favorites: readonly string[]
  items: readonly CatalogPickerItem[]
  tabs: readonly CatalogPickerTab[]
  value: string | undefined
}): string | undefined => {
  const hasFavoritesTab = tabs.some(
    (tab) => tab.kind === "favorites",
  )

  const groupIds = new Set(
    tabs.flatMap((tab) =>
      tab.kind === "group" ? [tab.group.id] : [],
    ),
  )

  const chosen =
    value === undefined
      ? undefined
      : items.find((item) => item.value === value)

  if (
    hasFavoritesTab &&
    chosen !== undefined &&
    (isOnEveryTab({ groupIds, item: chosen }) ||
      favorites.includes(chosen.value))
  ) {
    return FAVORITES_TAB_KEY
  }

  if (chosen?.groupId != null) {
    const groupKey = toGroupTabKey(chosen.groupId)

    if (tabs.some((tab) => tab.key === groupKey)) {
      return groupKey
    }
  }

  return tabs[0]?.key
}

/**
 * The rows the list shows, as sections. Each row appears once.
 *
 * **Browsing** (empty query): the pinned-start rows, the ungrouped
 * rows, the tab's own rows (favorites in `favorites` order, a group's
 * rows in `items` order), the pinned-end rows. The Favorites tab's own
 * rows leave out a favorite that is already pinned or ungrouped, since
 * every tab lists those. An empty rail browses every unpinned row.
 *
 * **Searching**: matches across every item, whatever tab is current —
 * the pinned-start matches, the ungrouped matches, one headed section
 * per group in `groups` order, the pinned-end matches. Favorites are
 * not their own section in search: a favorite is found under its
 * group, once.
 */
export const buildCatalogSections = ({
  favorites,
  groups,
  items,
  query,
  tab,
}: {
  favorites: readonly string[]
  groups: readonly CatalogPickerGroup[]
  items: readonly CatalogPickerItem[]
  query: string
  tab: CatalogPickerTab | undefined
}): CatalogPickerSection[] => {
  const words = toQueryWords(query)

  const groupById = new Map(
    groups.map((group) => [group.id, group] as const),
  )

  const groupIds = new Set(groupById.keys())

  const groupLabelOf = (item: CatalogPickerItem) =>
    item.groupId === null
      ? undefined
      : groupById.get(item.groupId)?.label

  const isSearching = words.length > 0

  const shown = isSearching
    ? items.filter((item) =>
        isCatalogItemMatch({
          groupLabel: groupLabelOf(item),
          item,
          words,
        }),
      )
    : items

  const pinnedStart = shown.filter(
    (item) => item.pinned === "start",
  )

  const pinnedEnd = shown.filter(
    (item) => item.pinned === "end",
  )

  const unpinned = shown.filter(
    (item) => item.pinned === undefined,
  )

  const ungrouped: CatalogPickerSection = {
    items: unpinned.filter((item) =>
      isOnEveryTab({ groupIds, item }),
    ),
    key: "ungrouped",
  }

  const middle = ((): CatalogPickerSection[] => {
    if (isSearching) {
      return [
        ungrouped,
        ...groups.map(
          (group): CatalogPickerSection => ({
            heading: group.label,
            items: unpinned.filter(
              (item) => item.groupId === group.id,
            ),
            key: toGroupTabKey(group.id),
          }),
        ),
      ]
    }

    if (tab === undefined) {
      return [{ items: unpinned, key: "all" }]
    }

    return [
      ungrouped,
      {
        items:
          tab.kind === "favorites"
            ? resolveFavoriteItems({
                favorites,
                items,
              }).filter(
                (item) => !isOnEveryTab({ groupIds, item }),
              )
            : unpinned.filter(
                (item) => item.groupId === tab.group.id,
              ),
        key: tab.key,
      },
    ]
  })()

  return [
    { items: pinnedStart, key: "pinned-start" },
    ...middle,
    { items: pinnedEnd, key: "pinned-end" },
  ].filter((section) => section.items.length > 0)
}

/**
 * A row's or the trigger's accessible name: its text, then the group
 * in words — `"Opus, Team Two"`. The text's trailing spaces go, so the
 * comma this adds never follows a space; no group, or a group whose
 * label is blank, leaves the text as it is, so this never adds a bare
 * comma.
 */
export const toGroupedName = (
  text: string,
  group: CatalogPickerGroup | undefined,
) =>
  group === undefined || group.label.trim() === ""
    ? text
    : `${text.trimEnd()}, ${group.label}`

/**
 * A badge's text: the first letter or digit of each of the first two
 * words that have one, so "Northwind" is "N", "Contoso Labs" is "CL",
 * and "Contoso (Work)" is "CW" rather than "C(".
 */
export const toInitials = (label: string) =>
  label
    .split(/\s+/u)
    .map((word) => word.match(/[\p{L}\p{N}]/u)?.[0])
    .filter((initial) => initial !== undefined)
    .slice(0, 2)
    .join("")
    .toUpperCase()
