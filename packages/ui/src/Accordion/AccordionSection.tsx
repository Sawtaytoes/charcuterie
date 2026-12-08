import type { AgentNode } from "@charcuterie/logic/agent/react"
import {
  AgentOwnedPlaceScope,
  readAgentName,
} from "@charcuterie/logic/agent/react"
import type { ReactNode } from "react"
import { useEffect, useLayoutEffect, useState } from "react"

import { requireAgentPart } from "../agentNames.ts"
import { FOCUS_RING_CLASS } from "../intentStyles.ts"
import {
  toDisclosureMotionClass,
  usePresence,
  watchAnimationSettled,
} from "../Motion/usePresence.ts"
import { toClassName } from "../toClassName.ts"
import type {
  AccordionHeadingLevel,
  AccordionItem,
} from "./Accordion.tsx"

/**
 * Written out rather than interpolated into a tag name. React
 * accepts `` `h${level}` `` perfectly well; a reader and a grep do
 * not, and "which heading levels does this component emit" should be
 * answerable by looking.
 */
const HEADING_TAG: Record<
  AccordionHeadingLevel,
  "h2" | "h3" | "h4" | "h5" | "h6"
> = {
  2: "h2",
  3: "h3",
  4: "h4",
  5: "h5",
  6: "h6",
}

/** What a section needs for the agent bridge, inside a provider. */
export type AccordionSectionAgent = {
  /** Whether the section is open, read from the core when an agent reads. */
  getIsShown: () => boolean
  /** The accordion's entry: the section is a place it owns. */
  owner: AgentNode
  /** The header's tracked element; throws when none is tracked. */
  readHeader: () => Element
  /** A ref callback that tracks the header's element. */
  trackHeader: (
    element: Element | null,
  ) => (() => void) | undefined
}

export type AccordionSectionProps = {
  /**
   * The accordion's bridge, passed only inside a provider: the
   * section is a place the accordion owns. Left out, the section is
   * no place and tracks nothing, as before the agent bridge.
   */
  agent?: AccordionSectionAgent
  headingLevel: AccordionHeadingLevel
  id: string
  isExpanded: boolean
  item: AccordionItem
  onToggle: (key: string) => void
  panelId: string
  /**
   * `VisibilityGroup.register` or `MultiplePicker.register`,
   * whichever kind the accordion is running. Both have this shape,
   * which is the point of the kinds being separate rather than one
   * configurable one.
   */
  register: (key: string) => () => void
}

/**
 * Its own file for the same reason `TabTrigger` is: **registration
 * is an effect**, and an effect cannot run in a loop.
 *
 * A disabled section stays out of the group entirely — it is not a
 * member, so nothing can expand it, including a consumer passing its
 * key in `expandedKeys`. That is registration-as-membership again,
 * and it is the behaviour a `<summary>` cannot have at all.
 */
export const AccordionSection = ({
  agent,
  headingLevel,
  id,
  isExpanded,
  item,
  onToggle,
  panelId,
  register,
}: AccordionSectionProps): ReactNode => {
  const { isDisabled = false, key, label } = item

  const Heading = HEADING_TAG[headingLevel]

  const {
    isExiting: isCollapsing,
    isMounted: isShown,
    presenceRef,
  } = usePresence<HTMLDivElement>(isExpanded)

  // Latched on the first change and never cleared. Before it, the
  // section is in the state the page loaded with, and that should not
  // move; after it, collapsing back to that state still animates.
  const [isInitiallyExpanded] = useState(isExpanded)

  const [hasToggled, setHasToggled] = useState(false)

  if (!hasToggled && isExpanded !== isInitiallyExpanded) {
    setHasToggled(true)
  }

  // The open class comes off when the open animation ends. Left on, it
  // would replay each time an ancestor goes from hidden to shown (a
  // tab switched back to), and its `overflow: clip` would keep
  // clipping the open section's content.
  const [isOpenSettled, setIsOpenSettled] = useState(false)

  const [isLastExpanded, setIsLastExpanded] =
    useState(isExpanded)

  if (isLastExpanded !== isExpanded) {
    setIsLastExpanded(isExpanded)

    setIsOpenSettled(false)
  }

  // `isShown`: a collapsed section has no open class. Without it, the
  // class would sit on the hidden panel after a collapse, and the effect
  // below would not run again for the next open.
  const hasOpenClass =
    hasToggled && isShown && !isCollapsing && !isOpenSettled

  // The open class also comes off when the open does not run or is
  // cancelled, because then no `animationend` comes: under reduced
  // motion, in a browser without `interpolate-size`, and when reduced
  // motion is turned on part-way.
  useLayoutEffect(() => {
    const panel = presenceRef.current

    if (!hasOpenClass || panel === null) {
      return
    }

    return watchAnimationSettled(
      panel,
      "charcuterie-disclosure-in",
      () => {
        setIsOpenSettled(true)
      },
    )
  }, [hasOpenClass, presenceRef])

  useEffect(() => {
    if (isDisabled) {
      return
    }

    return register(key)
  }, [isDisabled, key, register])

  return (
    <div className="bg-surface-raised">
      <Heading className="m-0 text-md">
        <button
          aria-controls={panelId}
          aria-expanded={isExpanded}
          className={toClassName(
            "flex w-full cursor-pointer items-center justify-between gap-3 bg-transparent px-4 py-3 text-start font-medium text-content-primary text-sm transition-colors duration-(--duration-fast) ease-standard",
            "hover:bg-intent-neutral-surface",
            isDisabled &&
              "cursor-not-allowed text-content-disabled hover:bg-transparent",
            FOCUS_RING_CLASS,
          )}
          disabled={isDisabled}
          id={id}
          onClick={() => {
            onToggle(key)
          }}
          ref={agent?.trackHeader}
          type="button"
        >
          {label}

          <svg
            // Decoration. The button already announces
            // `aria-expanded`, which is the same fact said properly.
            aria-hidden="true"
            className={toClassName(
              "size-4 shrink-0 text-content-secondary transition-transform duration-(--duration-fast) ease-standard",
              isExpanded && "rotate-180",
            )}
            fill="none"
            focusable={false}
            stroke="currentColor"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={1.75}
            viewBox="0 0 24 24"
            xmlns="http://www.w3.org/2000/svg"
          >
            <path d="m6 9 6 6 6-6" />
          </svg>
        </button>
      </Heading>

      {/*
        `group`, not `region`, and the difference is a landmark.

        The APG's accordion pattern says a panel *may* take
        `role="region"` and adds a caveat in the same breath: avoid
        it "in circumstances that create landmark region
        proliferation". A component library has to assume the worst
        case, and the worst case arrived on the first board — four
        accordions produced four landmarks named "Disc", and axe's
        `landmark-unique` failed the story. A real page with a job
        list does exactly that.

        Dropping the role entirely was the first fix and it was
        wrong: `aria-labelledby` on a roleless `<div>` is **inert**,
        so the panel would have lost its name rather than just its
        landmark — caught by `useAriaPropsSupportedByRole`, which is
        the one linter rule in this file that was right.

        `group` is the role the caveat is reaching for: "a set of UI
        objects **not** intended to be included in a page summary".
        It keeps `aria-labelledby` meaningful and stays out of the
        landmark list.
      */}
      {/* biome-ignore lint/a11y/useSemanticElements: the semantic element for `group` is `<fieldset>`, which is a form-control grouping — it drags `<legend>` semantics and form-reset behaviour onto an accordion panel that contains prose. */}
      <div
        aria-labelledby={id}
        // The height animates open and shut (`styles.css`). The
        // padding lives on the inner box, because a padded box
        // collapsed to `height: 0` is still as tall as its padding.
        // No class until the section is first toggled, so a section
        // that starts open does not animate open on page load.
        className={toClassName(
          "text-content-secondary text-sm",
          (hasOpenClass || (hasToggled && isCollapsing)) &&
            toDisclosureMotionClass(isCollapsing),
        )}
        // `hidden` rather than unmounting, matching `Tabs`. A panel
        // that unmounts loses a scroll position, a partially typed
        // form, and any subscription its content opened — and the
        // fleet's log panes are exactly that.
        //
        // A collapsing panel stays un-hidden for the length of its
        // close animation, and is `inert` while it does.
        hidden={!isShown}
        id={panelId}
        inert={isCollapsing ? true : undefined}
        onAnimationEnd={(event) => {
          if (
            event.target === event.currentTarget &&
            event.animationName ===
              "charcuterie-disclosure-in"
          ) {
            setIsOpenSettled(true)
          }
        }}
        ref={presenceRef}
        // `group`, not `region`. A `group` is explicitly "a set of
        // UI objects **not** intended to be included in a page
        // summary", so it carries `aria-labelledby` and the
        // trigger↔panel relationship without joining the landmark
        // list — which is exactly the distinction the APG's caveat
        // is reaching for and does not have a role for.
        role="group"
      >
        <div className="px-4 pt-1 pb-4">
          {agent === undefined ? (
            item.content
          ) : (
            <AgentOwnedPlaceScope
              // A panel that is gone throws, so its contents are
              // withheld rather than read without its marks.
              getElement={() =>
                requireAgentPart(presenceRef.current)
              }
              getIsShown={agent.getIsShown}
              getLabel={() =>
                readAgentName(agent.readHeader()).text
              }
              owner={agent.owner}
            >
              {item.content}
            </AgentOwnedPlaceScope>
          )}
        </div>
      </div>
    </div>
  )
}
