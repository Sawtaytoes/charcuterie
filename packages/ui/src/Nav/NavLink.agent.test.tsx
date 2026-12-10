/**
 * What an agent sees of `Nav`'s destinations under a provider: each
 * is one `link` entry, `NavLink`, named by its label, whose value is
 * its `href`. `Nav` mounts a destination once, in the bar or in the
 * folded panel, so it is one entry in every layout, and folding the
 * bar does not leave an entry behind. Its behavior for a person is in
 * `Nav.test.tsx`; this file covers only the bridge's registration.
 */

import type { AgentBridge } from "@charcuterie/logic/agent"
import { act } from "react"
import { expect, test, vi } from "vitest"

import {
  readEntries,
  renderForAgent,
} from "../agentBridge.testHelpers.tsx"
import { expectAgentNamesUnique } from "../testing/agent/index.ts"
import { Nav } from "./Nav.tsx"
import type { NavRailItem } from "./navItems.ts"

/** An icon is decoration, never part of the name. */
const icon = <span>*</span>

const ITEMS: NavRailItem[] = [
  { href: "/", icon, key: "now", label: "On air" },
  {
    href: "/tonight",
    icon,
    key: "tonight",
    label: "Tonight",
  },
  {
    href: "https://example.com",
    icon,
    isExternal: true,
    key: "help",
    label: "Help",
  },
]

const EXPECTED = [
  { label: "On air", value: "/" },
  { label: "Tonight", value: "/tonight" },
  {
    label: "Help (opens in a new tab)",
    value: "https://example.com",
  },
]

/** The bar in a box of `inlineSize`, which folds it when the links do not fit. */
const renderBar = (inlineSize: string) => (
  <div style={{ inlineSize }}>
    <Nav
      items={ITEMS}
      label="Main"
      layout="bar"
      menuLabel="Main menu"
    />
  </div>
)

const readLinks = (bridge: AgentBridge) =>
  readEntries(bridge)
    .filter(({ component }) => component === "NavLink")
    .map(({ actions, kind, label, value }) => ({
      actions,
      kind,
      label,
      value,
    }))

const asLinks = (
  expected: readonly { label: string; value: string }[],
) =>
  expected.map(({ label, value }) => ({
    actions: ["press"],
    kind: "link",
    label,
    value,
  }))

test("each destination in the bar is one NavLink entry whose value is its href", async () => {
  const page = await renderForAgent(renderBar("60rem"))

  const bridge = page.bridge()

  await vi.waitFor(() => {
    expect(readLinks(bridge)).toEqual(asLinks(EXPECTED))
  })

  await expectAgentNamesUnique(bridge)

  await page.unmount()
})

test("a folded bar holds no link entry until its panel opens, then one for each destination", async () => {
  const page = await renderForAgent(renderBar("60rem"))

  const bridge = page.bridge()

  await vi.waitFor(() => {
    expect(readLinks(bridge)).toHaveLength(EXPECTED.length)
  })

  // The bar's links reach its measuring callback through the agent's
  // ref, or the bar could not measure them and would never fold.
  await page.rerender(renderBar("3rem"))

  await vi.waitFor(() => {
    expect(
      page.canvas.getByRole("button", {
        name: "Main menu",
      }),
    ).toBeInTheDocument()
  })

  expect(readLinks(bridge)).toEqual([])

  await act(async () => {
    page.canvas
      .getByRole("button", { name: "Main menu" })
      .click()
  })

  await vi.waitFor(() => {
    expect(readLinks(bridge)).toEqual(asLinks(EXPECTED))
  })

  await expectAgentNamesUnique(bridge)

  // Wide again: the panel's links unmount, and the bar's register.
  await page.rerender(renderBar("60rem"))

  await vi.waitFor(() => {
    expect(
      page.canvas.queryByRole("button", {
        name: "Main menu",
      }),
    ).toBeNull()
  })

  await vi.waitFor(() => {
    expect(readLinks(bridge)).toEqual(asLinks(EXPECTED))
  })

  await page.unmount()

  expect(readLinks(bridge)).toEqual([])
})

test("a rail and a bottom bar each hold one NavLink entry for each destination", async () => {
  for (const layout of ["rail", "bottom"] as const) {
    const page = await renderForAgent(
      <Nav items={ITEMS} label="Main" layout={layout} />,
    )

    expect(readLinks(page.bridge()), layout).toEqual(
      asLinks(EXPECTED),
    )

    await page.unmount()
  }
})
