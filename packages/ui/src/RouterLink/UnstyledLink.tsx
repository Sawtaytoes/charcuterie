import { useAgentControl } from "@charcuterie/logic/agent/react"
import type { ReactNode } from "react"

import { AnchorLink } from "./AnchorLink.tsx"
import { useRouterLink } from "./RouterLinkProvider.tsx"
import {
  getIsRoutedHref,
  type RouterLinkProps,
} from "./routerLink.ts"

export type UnstyledLinkProps = RouterLinkProps

/**
 * A router-aware link that owns no paint.
 *
 * Use this only when the caller already owns the complete visual
 * treatment. `TextLink` and `ButtonLink` remain the defaults for the
 * two link appearances the library owns.
 *
 * An in-app destination goes through the injected router. Another
 * origin, another scheme, or a same-page fragment stays a platform
 * anchor. With no provider, the injected component is `AnchorLink`,
 * so this remains a working `<a href>` in Storybook and tests.
 *
 * Under `AgentRegistryProvider`, it is one `link` entry, owned by the
 * DOM: its value is its `href`, and its name is its text, with hidden
 * text removed. `AnchorLink` registers nothing, so a link it renders
 * for `UnstyledLink`, `TextLink`, or `ButtonLink` is one entry.
 * Outside a provider, none of this runs, and `ref` reaches the
 * element unchanged.
 */
export const UnstyledLink = ({
  href,
  ...linkProps
}: UnstyledLinkProps): ReactNode => {
  const RouterLink = useRouterLink()
  // Outside a provider, the caller's own ref itself.
  const linkRef = useAgentControl(
    linkProps.ref,
    "UnstyledLink",
    "link",
  )
  const LinkElement = getIsRoutedHref(href)
    ? RouterLink
    : AnchorLink

  // Only a registration's own ref, so a router link gets the props it
  // got before the agent bridge: a `ref` only when one was passed.
  return (
    <LinkElement
      {...linkProps}
      href={href}
      {...(linkRef === linkProps.ref
        ? undefined
        : { ref: linkRef })}
    />
  )
}
