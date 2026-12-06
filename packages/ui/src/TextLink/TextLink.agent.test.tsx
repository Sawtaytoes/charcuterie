/**
 * What an agent sees of the links under a provider: `TextLink`,
 * `ButtonLink`, `UnstyledLink`, and each tab of a routed `Tabs` is one
 * `link` entry, whose value is its `href`.
 */

import { createRef } from "react"
import { expect, test } from "vitest"

import {
  findEntry,
  readEntries,
  readEveryOutput,
  renderForAgent,
} from "../agentBridge.testHelpers.tsx"
import { ButtonLink } from "../ButtonLink/ButtonLink.tsx"
import { RouterLinkProvider } from "../RouterLink/RouterLinkProvider.tsx"
import { UnstyledLink } from "../RouterLink/UnstyledLink.tsx"
import { Tabs } from "../Tabs/Tabs.tsx"
import {
  expectAgentNamesUnique,
  expectAgentReadable,
} from "../testing/agent/index.ts"
import { TextLink } from "./TextLink.tsx"

test("each link is one link entry whose value is its href", async () => {
  const page = await renderForAgent(
    <>
      <TextLink href="/help">Read the help</TextLink>
      <ButtonLink href="/billing">Open billing</ButtonLink>
      <UnstyledLink href="/docs">Docs</UnstyledLink>
      <TextLink href="https://example.com" isExternal>
        Example
      </TextLink>
    </>,
  )

  const bridge = page.bridge()

  expectAgentReadable(bridge, {
    actions: ["press"],
    kind: "link",
    label: "Read the help",
  })

  expect(
    readEntries(bridge).map(
      ({ component, kind, label, value }) => ({
        component,
        kind,
        label,
        value,
      }),
    ),
  ).toEqual([
    {
      component: "TextLink",
      kind: "link",
      label: "Read the help",
      value: "/help",
    },
    {
      component: "ButtonLink",
      kind: "link",
      label: "Open billing",
      value: "/billing",
    },
    {
      component: "UnstyledLink",
      kind: "link",
      label: "Docs",
      value: "/docs",
    },
    {
      component: "TextLink",
      kind: "link",
      label: "Example (opens in a new tab)",
      value: "https://example.com",
    },
  ])

  await expectAgentNamesUnique(bridge)

  await page.unmount()
})

test("a link through an injected router link is one entry, and the caller's ref still gets the element", async () => {
  const ref = createRef<HTMLAnchorElement>()

  const page = await renderForAgent(
    <RouterLinkProvider
      link={({ href, ...props }) => (
        <a {...props} data-routed="" href={href} />
      )}
    >
      <TextLink href="/settings" ref={ref}>
        Settings
      </TextLink>
    </RouterLinkProvider>,
  )

  expect(readEntries(page.bridge())).toMatchObject([
    { label: "Settings", value: "/settings" },
  ])

  expect(ref.current?.hasAttribute("data-routed")).toBe(
    true,
  )

  await page.unmount()
})

test("a disabled link has no value and offers no verbs", async () => {
  const page = await renderForAgent(
    <>
      <TextLink href="/soon" isDisabled>
        Soon
      </TextLink>
      <ButtonLink href="/later" isDisabled>
        Later
      </ButtonLink>
    </>,
  )

  const bridge = page.bridge()

  for (const label of ["Soon", "Later"]) {
    const entry = findEntry(bridge, label)

    expect(entry).toMatchObject({
      actions: [],
      isDisabled: true,
      kind: "link",
    })

    expect(entry).not.toHaveProperty("value")
  }

  await page.unmount()
})

test("a routed Tabs registers each tab as a link of Tabs, a disabled one included", async () => {
  const page = await renderForAgent(
    <Tabs
      activeHref="/settings/general"
      label="Settings sections"
      tabs={[
        { href: "/settings/general", label: "General" },
        { href: "/settings/members", label: "Members" },
        {
          href: "/settings/billing",
          isDisabled: true,
          label: "Billing",
        },
      ]}
    />,
  )

  const bridge = page.bridge()

  expect(
    readEntries(bridge).map(
      ({ actions, component, kind, label, value }) => ({
        actions,
        component,
        kind,
        label,
        value,
      }),
    ),
  ).toEqual([
    {
      actions: ["press"],
      component: "Tabs",
      kind: "link",
      label: "General",
      value: "/settings/general",
    },
    {
      actions: ["press"],
      component: "Tabs",
      kind: "link",
      label: "Members",
      value: "/settings/members",
    },
    {
      actions: [],
      component: "Tabs",
      kind: "link",
      label: "Billing",
      value: undefined,
    },
  ])

  await expectAgentNamesUnique(bridge)

  await page.unmount()
})

test("hidden text in a link's name and its href never shows", async () => {
  const page = await renderForAgent(
    <TextLink href="/projects/private-record">
      Project <span data-agent-hidden>private-record</span>
    </TextLink>,
  )

  const bridge = page.bridge()

  expect(findEntry(bridge, "Project")).toMatchObject({
    isValueWithheld: true,
  })

  expect(
    await readEveryOutput(bridge, [
      "Project",
      "private-record",
    ]),
  ).not.toMatch(/private|record/)

  await page.unmount()
})
