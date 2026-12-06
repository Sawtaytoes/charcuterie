import {
  useMultiplePicker,
  useUniqueId,
  useVisibilityGroup,
} from "@charcuterie/logic"
import type {
  AgentName,
  AgentNode,
} from "@charcuterie/logic/agent/react"
import {
  readAgentName,
  requireAgentElement,
  trackAgentElement,
  useBuiltAgentEntryNode,
} from "@charcuterie/logic/agent/react"
import type { ReactNode } from "react"

import {
  requireAgentPart,
  toRenderedChoice,
} from "../agentNames.ts"
import { toClassName } from "../toClassName.ts"
import { AccordionSection } from "./AccordionSection.tsx"

export type AccordionHeadingLevel = 2 | 3 | 4 | 5 | 6

export type AccordionItem = {
  content: ReactNode
  isDisabled?: boolean
  key: string
  label: ReactNode
}

/** A section as one agent read sees it. */
type Section = {
  isDisabled: boolean
  key: string
  name: AgentName
}

export type AccordionProps = {
  className?: string
  /** **Initial** only. Charcuterie owns it from then on. */
  expandedKeys?: string[]
  /**
   * The heading level the triggers sit at. An accordion inside a
   * `Card` that already has an `<h2>` needs `3`, and getting this
   * wrong is a document-outline break that no gate here can see —
   * it depends entirely on the page.
   */
  headingLevel?: AccordionHeadingLevel
  /**
   * Several sections open at once. The default is **exclusive**,
   * because that is what every one of the fleet's disclosure groups
   * does today.
   */
  isMultiple?: boolean
  items: AccordionItem[]
  /**
   * The accordion's accessible name, such as `"Job steps"`. Given, the
   * sections sit in a `role="group"` with this name, and an agent
   * finds the accordion by it. Without it, the accordion has no name,
   * and an agent reaches it only by its ref.
   */
  label?: string
  onChange?: (expandedKeys: string[]) => void
}

/**
 * The keys shown as expanded: the settled ones, and the pending ones
 * only until something registers. See the note in `Accordion`.
 */
const toExpandedKeys = (
  isMultiple: boolean,
  group: {
    pendingKey: string | null
    registeredKeys: readonly string[]
    visibleKey: string | null
  },
  picker: {
    pendingValues: readonly string[]
    registeredValues: readonly string[]
    selectedValues: readonly string[]
  },
): ReadonlySet<string> =>
  isMultiple
    ? new Set([
        ...picker.selectedValues,
        ...(picker.registeredValues.length > 0
          ? []
          : picker.pendingValues),
      ])
    : new Set(
        [
          group.visibleKey ??
            (group.registeredKeys.length > 0
              ? null
              : group.pendingKey),
        ].filter((key) => key !== null),
      )

/** The expanded keys, read from the cores: what a person sees. */
const readExpandedKeys = (
  isMultiple: boolean,
  group: {
    getState: () => Parameters<typeof toExpandedKeys>[1]
  },
  picker: {
    getState: () => Parameters<typeof toExpandedKeys>[2]
  },
) =>
  toExpandedKeys(
    isMultiple,
    group.getState(),
    picker.getState(),
  )

/**
 * A section's bridge, with its key taken at render. Made only inside
 * a provider: outside one, a section gets no extra prop.
 */
const toSectionAgent = (
  owner: AgentNode,
  baseId: string,
  key: string,
  readExpanded: () => ReadonlySet<string>,
) => ({
  agent: {
    getIsShown: () => readExpanded().has(key),
    owner,
    readHeader: () =>
      requireAgentElement(owner, baseId, `header:${key}`),
    trackHeader: trackAgentElement(
      owner,
      baseId,
      `header:${key}`,
    ),
  },
})

/**
 * Eleven sites in the fleet, and the plan called it "nearly free
 * once `Tabs` exists". It is — the exclusive mode is
 * `VisibilityGroup` and nothing else — but the reason it is worth
 * shipping is not the saving.
 *
 * ### The two-owners bug, live, in the app this milestone migrates
 *
 * mux-magic's `JobStepsDisclosure` is built on `<details>`, and
 * `<details>` **owns `open`**. It also wants the state in a Jotai
 * atom so a job can be expanded from elsewhere. Reconciling the two
 * takes three separate mechanisms:
 *
 * ```tsx
 * const detailsRef = useRef<HTMLDetailsElement>(null)
 * const skipNextToggleRef = useRef(isOpen)
 *
 * useEffect(() => {
 *   if (detailsRef.current) detailsRef.current.open = isOpen
 * }, [isOpen])
 *
 * const handleToggle = (event) => {
 *   if (skipNextToggleRef.current) {
 *     skipNextToggleRef.current = false
 *     return          // ← swallow the toggle our own write just fired
 *   }
 *   setStepsOpen(…)
 * }
 * ```
 *
 * That is the Radix argument from `Popover` pointed at the platform:
 * a ref to reach past React, an effect to push state into the DOM,
 * and a guard to stop the DOM's echo coming back. Every one of the
 * three exists only because two things hold one fact.
 *
 * So this is a `<button aria-expanded>` and a `role="region"` — the
 * ARIA Authoring Practices accordion — with `VisibilityGroup`
 * holding the state alone. `<details name="…">` is the platform's
 * own exclusive accordion and was rejected for the same reason, plus
 * one it cannot fix: **a `<summary>` cannot be disabled**, and four
 * of the fleet's eleven sites have a section that is unreachable
 * until a job produces it.
 *
 * ### Two kinds, one component, and both hooks always run
 *
 * `isMultiple` picks between `VisibilityGroup` and `MultiplePicker`,
 * and hooks cannot be conditional — so both are created and one is
 * consulted. That is two empty stores and no DOM, which is cheaper
 * than the alternative: reimplementing exclusivity on top of
 * `MultiplePicker` by deselecting the others, which is precisely the
 * logic `VisibilityGroup` exists to own once.
 *
 * ### What an agent sees
 *
 * Under `AgentRegistryProvider`, the accordion is one entry, owned by
 * the component: a `visibilityGroup` whose value is the open
 * section's name, or `null`, or with `isMultiple`, a `multiplePicker`
 * whose value is the open sections' names in their order. A section
 * is named by the text its header shows. A section whose header shows
 * no text is a hidden choice: an agent cannot name it. Each section
 * is a **place** named by its header, owned by the accordion, so a
 * field inside says where it sits and whether its section is open.
 * Outside a provider, none of this runs.
 */
export const Accordion = ({
  className,
  expandedKeys,
  headingLevel = 3,
  isMultiple = false,
  items,
  label,
  onChange,
}: AccordionProps): ReactNode => {
  const baseId = useUniqueId()

  const [initialKey] = expandedKeys ?? []

  const group = useVisibilityGroup<string>({
    onChange: (visibleKey) => {
      if (!isMultiple) {
        onChange?.(visibleKey === null ? [] : [visibleKey])
      }
    },
    visibleKey: initialKey ?? null,
  })

  const picker = useMultiplePicker<string>({
    onChange: (selectedValues) => {
      if (isMultiple) {
        onChange?.([...selectedValues])
      }
    },
    selectedValues: expandedKeys,
  })

  /**
   * Visible **or** pending, the same load-bearing fallback `Tabs`
   * needs and for the same reason: members register from an effect,
   * so on the first paint the intent still lives in the pending
   * field. Reading only the settled one renders every section
   * collapsed and corrects itself a frame later — a flash on a
   * desktop and a visible jump on the kiosk Pi.
   *
   * **And only until something registers**, which `Tabs` never had
   * to say because it seeds itself from the first *enabled* tab. A
   * key that can never register — a disabled section's — stays
   * pending forever, so an unqualified fallback renders it expanded
   * permanently and `isDisabled` quietly stops meaning anything.
   * Found by the story that passes a disabled key on purpose.
   *
   * Every member registers in one commit, so this really is "before
   * the first effects ran" rather than a race between them.
   */
  const expanded = toExpandedKeys(isMultiple, group, picker)

  // Built only inside a provider: outside one, the accordion makes no
  // descriptor, no callback, and no capture.
  const agentNode = useBuiltAgentEntryNode(() => {
    /**
     * The sections, captured once a read. A read calls `getElement`
     * first, once, and then this descriptor's other fields, with no
     * page callback between, so `getChoices` and `read` share one
     * capture: two would read each item twice, and a getter could
     * answer twice differently. A capture that failed fails both. It
     * belongs to this render's descriptor, so no ref holds it.
     */
    let sections: Section[] | null = null

    return {
      component: "Accordion",
      // The value is the open sections' names, so a name is the value.
      getChoices: () =>
        requireAgentPart(sections).map(
          ({ isDisabled, name }) =>
            toRenderedChoice({
              isDisabled,
              name,
              value: name.text,
            }),
        ),
      // Each section's name and policy, each item field read once,
      // and then the accordion's own element. Elements are tracked
      // only inside a provider, where the node exists.
      getElement: () => {
        try {
          sections = items.map(({ isDisabled, key }) => ({
            isDisabled: isDisabled === true,
            key,
            name: readAgentName(
              requireAgentElement(
                agentNode,
                baseId,
                `header:${key}`,
              ),
            ),
          }))
        } catch {
          sections = null
        }

        return requireAgentElement(
          agentNode,
          baseId,
          "root",
        )
      },
      kind: isMultiple
        ? "multiplePicker"
        : "visibilityGroup",
      ...(label === undefined ? {} : { label }),
      ownership: "component",
      read: () => {
        const names = new Map(
          requireAgentPart(sections).map(
            ({ key, name }) => [key, name.text],
          ),
        )

        // In the cores' order, which is mount order, as the kinds
        // table says: not the order `items` lists them now, which a
        // keyed reorder changes without a remount.
        const open = [
          ...readExpandedKeys(isMultiple, group, picker),
        ].flatMap((key) => {
          const name = names.get(key)

          return name === undefined ? [] : [name]
        })

        return isMultiple ? open : (open[0] ?? null)
      },
    }
  })

  // A name needs a role to hang on: a named group of disclosure
  // sections. Not a `<fieldset>`, which is a form-control grouping
  // with `<legend>` semantics. Without a label the box stays a plain
  // `div`, as it always was.
  const namedGroup =
    label === undefined
      ? {}
      : ({ "aria-label": label, role: "group" } as const)

  return (
    <div
      {...namedGroup}
      className={toClassName(
        "flex flex-col divide-y divide-border-subtle overflow-hidden rounded-md border border-border-subtle",
        className,
      )}
      ref={
        agentNode &&
        trackAgentElement(agentNode, baseId, "root")
      }
    >
      {items.map((item, index) => (
        <AccordionSection
          headingLevel={headingLevel}
          id={`${baseId}-trigger-${index}`}
          isExpanded={expanded.has(item.key)}
          item={item}
          key={item.key}
          // Outside a provider, a section is no place.
          {...(agentNode &&
            toSectionAgent(
              agentNode,
              baseId,
              item.key,
              () =>
                readExpandedKeys(isMultiple, group, picker),
            ))}
          onToggle={
            isMultiple ? picker.toggle : group.toggle
          }
          panelId={`${baseId}-panel-${index}`}
          register={
            isMultiple ? picker.register : group.register
          }
        />
      ))}
    </div>
  )
}
