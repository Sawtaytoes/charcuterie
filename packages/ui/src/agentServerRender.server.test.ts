/**
 * The components that register for the agent bridge, rendered on the
 * server inside a provider, by React's development server renderer.
 * That renderer seals the objects `useRef` returns, so the seam must
 * add no field to one. A server render runs no layout effect, so
 * nothing registers.
 *
 * `createElement` rather than JSX: this node project runs `.ts` tests.
 */

import { createAgentBridge } from "@charcuterie/logic/agent"
import {
  AgentRegistryProvider,
  createAgentRegistry,
} from "@charcuterie/logic/agent/react"
import type { RefObject } from "react"
import { createElement, createRef } from "react"
import { renderToString } from "react-dom/server"
import { expect, test } from "vitest"

import { Accordion } from "./Accordion/Accordion.tsx"
import type { BadgeButtonProps } from "./BadgeButton/BadgeButton.tsx"
import { BadgeButton } from "./BadgeButton/BadgeButton.tsx"
import { Board } from "./Board/Board.tsx"
import { Button } from "./Button/Button.tsx"
import { ButtonLink } from "./ButtonLink/ButtonLink.tsx"
import { CatalogPicker } from "./CatalogPicker/CatalogPicker.tsx"
import { Checkbox } from "./Checkbox/Checkbox.tsx"
import { DataTable } from "./DataTable/DataTable.tsx"
import type { FieldProps } from "./Field/Field.tsx"
import { Field } from "./Field/Field.tsx"
import { GroupedList } from "./GroupedList/GroupedList.tsx"
import type { IconButtonProps } from "./IconButton/IconButton.tsx"
import { IconButton } from "./IconButton/IconButton.tsx"
import { Nav } from "./Nav/Nav.tsx"
import { Picker } from "./Picker/Picker.tsx"
import { RadioGroup } from "./RadioGroup/RadioGroup.tsx"
import { ReorderList } from "./ReorderList/ReorderList.tsx"
import { UnstyledLink } from "./RouterLink/UnstyledLink.tsx"
import { SegmentedControl } from "./SegmentedControl/SegmentedControl.tsx"
import { Slider } from "./Slider/Slider.tsx"
import { Switch } from "./Switch/Switch.tsx"
import { Tabs } from "./Tabs/Tabs.tsx"
import { TextLink } from "./TextLink/TextLink.tsx"

test("inside a provider, the development server renderer renders Tabs, Accordion, RadioGroup, and SegmentedControl, and nothing registers", () => {
  // The development build is the one that seals a ref.
  expect(process.env.NODE_ENV).not.toBe("production")

  const registry = createAgentRegistry()

  const html = renderToString(
    createElement(
      AgentRegistryProvider,
      { registry },
      createElement(Tabs, {
        label: "Bay 3",
        tabs: [
          {
            content: "Open items",
            key: "open",
            label: "Open",
          },
          {
            content: "Closed items",
            key: "closed",
            label: "Closed",
          },
        ],
      }),
      createElement(Accordion, {
        expandedKeys: ["push"],
        items: [
          {
            content: "Email settings",
            key: "email",
            label: "Email",
          },
          {
            content: "Push settings",
            key: "push",
            label: "Push",
          },
        ],
        label: "Notifications",
      }),
      createElement(RadioGroup, {
        items: [
          { label: "Daily", value: "daily" },
          { label: "Weekly", value: "weekly" },
        ],
        label: "Digest",
      }),
      createElement(SegmentedControl, {
        items: [
          { label: "List", value: "list" },
          { label: "Grid", value: "grid" },
        ],
        label: "View",
      }),
    ),
  )

  expect(html).toContain("Push settings")

  expect(createAgentBridge(registry).snapshot()).toEqual([])
})

/** An element every control's `ref` accepts. */
type AnyControlElement = HTMLAnchorElement &
  HTMLButtonElement

/** Phase 5b's DOM-owned controls, each with a caller's ref where it takes one. */
const renderControls = (
  ref: RefObject<AnyControlElement | null>,
) => [
  createElement(Button, { key: "button", ref }, "Save"),
  createElement(
    IconButton,
    {
      key: "icon",
      label: "Refresh",
      ref,
    } as IconButtonProps,
    "R",
  ),
  createElement(Checkbox, {
    description: "Daily",
    key: "checkbox",
    label: "Email me",
  }),
  createElement(Switch, { key: "switch", label: "Pause" }),
  createElement(BadgeButton, {
    children: "Start point",
    key: "badge-button",
    onClick: () => undefined,
    ref,
  } satisfies BadgeButtonProps & { key: string }),
  createElement(Slider, {
    key: "slider",
    label: "Volume",
    value: 40,
  }),
  createElement(
    Field,
    {
      description: "Shown on invoices",
      error: "Required",
      key: "field",
      label: "Project name",
      ref,
    } as FieldProps,
    createElement("input", { defaultValue: "Atlas" }),
  ),
  createElement(
    TextLink,
    { href: "/help", key: "text-link", ref },
    "Help",
  ),
  createElement(
    ButtonLink,
    { href: "/billing", key: "button-link", ref },
    "Billing",
  ),
  createElement(
    UnstyledLink,
    { href: "/docs", key: "unstyled-link", ref },
    "Docs",
  ),
  createElement(Nav, {
    items: [{ href: "/tonight", label: "Tonight" }],
    key: "nav",
    label: "Main",
    layout: "rail",
  }),
  createElement(Tabs, {
    activeHref: "/general",
    key: "routed-tabs",
    label: "Sections",
    tabs: [
      { href: "/general", label: "General" },
      { href: "/members", label: "Members" },
    ],
  }),
]

test("inside a provider, the development server renderer renders the DOM-owned controls, and nothing registers or reaches a ref", () => {
  expect(process.env.NODE_ENV).not.toBe("production")

  const registry = createAgentRegistry()

  const ref = createRef<AnyControlElement>()

  const html = renderToString(
    createElement(
      AgentRegistryProvider,
      { registry },
      ...renderControls(ref),
    ),
  )

  for (const text of [
    "Save",
    "Start point",
    "Email me",
    "Atlas",
    "/help",
    "/tonight",
    "/members",
  ]) {
    expect(html).toContain(text)
  }

  expect(ref.current).toBeNull()

  expect(createAgentBridge(registry).snapshot()).toEqual([])
})

test("inside a provider, the development server renderer renders phase 5c's Picker and CatalogPicker, and nothing registers or reaches a ref", () => {
  expect(process.env.NODE_ENV).not.toBe("production")

  const registry = createAgentRegistry()

  const ref = createRef<HTMLButtonElement>()

  const html = renderToString(
    createElement(
      AgentRegistryProvider,
      { registry },
      createElement(Picker, {
        label: "Region",
        onChange: () => undefined,
        options: [
          { label: "Atlas", value: "atlas" },
          { label: "Beta", value: "beta" },
        ],
        ref,
        value: "atlas",
      }),
      // A field lends a picker its parts: on a server, nothing either.
      createElement(
        Field,
        {
          description: "Where it ships",
          error: "Required",
          label: "Depot",
        } as FieldProps,
        createElement(Picker, {
          label: "Depot",
          onChange: () => undefined,
          options: [{ label: "North", value: "north" }],
          value: "north",
        }),
      ),
      createElement(CatalogPicker, {
        groups: [{ id: "one", label: "Provider One" }],
        items: [
          {
            groupId: "one",
            label: "Gamma",
            value: "gamma",
          },
        ],
        label: "Model",
        onChange: () => undefined,
        ref,
        value: "gamma",
      }),
    ),
  )

  expect(html).toContain("Atlas")

  expect(html).toContain("Gamma")

  expect(html).toContain("Where it ships")

  expect(ref.current).toBeNull()

  expect(createAgentBridge(registry).snapshot()).toEqual([])
})

test("inside a provider, the development server renderer renders phase 5d's row lists, and no row or entry registers", () => {
  expect(process.env.NODE_ENV).not.toBe("production")

  const registry = createAgentRegistry()

  // A row registers no entry, so an empty snapshot alone cannot show
  // that no row registered: every registration notifies.
  let notifications = 0

  const unsubscribe = registry.subscribe(() => {
    notifications += 1
  })

  const html = renderToString(
    createElement(
      AgentRegistryProvider,
      { registry },
      createElement(
        DataTable<{ id: string; name: string }>,
        {
          columns: [
            {
              header: "Name",
              key: "name",
              renderCell: (row) => row.name,
            },
            {
              header: "Actions",
              key: "actions",
              renderCell: (row) =>
                createElement(
                  Button,
                  { "aria-label": `Remove ${row.name}` },
                  "Remove",
                ),
            },
          ],
          getRowKey: (row) => row.id,
          getRowLabel: (row) => row.name,
          label: "Members",
          rows: [{ id: "sam", name: "Sam Rivera" }],
        },
      ),
      createElement(GroupedList, {
        groups: [
          {
            heading: "Screens",
            items: [
              {
                actions: createElement(
                  Button,
                  null,
                  "Open",
                ),
                key: "lobby",
                label: "Lobby",
              },
            ],
            key: "screens",
          },
        ],
      }),
      createElement(Board, {
        label: "Work",
        laneLayout: "rows",
        lanes: [
          {
            items: [{ key: "t1", title: "Fix the login" }],
            key: "todo",
            label: "Todo",
          },
        ],
      }),
      createElement(ReorderList, {
        items: [{ key: "a", label: "Alpha" }],
        label: "Queue",
        onReorder: () => undefined,
        renderItem: ({ item }) =>
          createElement(Button, null, `Move ${item.label}`),
      }),
    ),
  )

  expect(notifications).toBe(0)

  // A positive control: a row that does register is counted.
  registry.registerRow({ rowKey: "probe" }).release()

  expect(notifications).toBeGreaterThan(0)

  unsubscribe()

  for (const text of [
    "Sam Rivera",
    "Lobby",
    "Fix the login",
    "Move Alpha",
  ]) {
    expect(html).toContain(text)
  }

  expect(createAgentBridge(registry).snapshot()).toEqual([])
})
