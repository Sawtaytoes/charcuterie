/**
 * The engine, read half: `snapshot` and `query`.
 *
 * Neither can change a page. `snapshot` is synchronous; `query`
 * returns a Promise because, once `act` exists, the two run in one
 * queue in call order, and a later change from sync to async would
 * break every caller.
 *
 * All output goes through `projection.ts`. This module decides *which*
 * entries and choices to show; it never builds a string an agent reads
 * except through `describeEntry`, which itself reads only projected
 * fields.
 */

import { readAgentNodes } from "./createAgentRegistry.ts"
import type { ReadableEntry } from "./projection.ts"
import {
  getSharedLabels,
  getVisibleChoices,
  projectEntry,
  scrubOutput,
  selectReadableEntries,
} from "./projection.ts"
import type {
  AgentBridge,
  AgentBridgeOptions,
  AgentOutputEntry,
  AgentQuery,
  AgentQueryResult,
  AgentRegistry,
  AgentSnapshotEntry,
} from "./types.ts"
import {
  getHasEveryWord,
  getHasText,
  toPlainText,
} from "./words.ts"

/** Entries per snapshot or query; past it, a `more` entry. */
export const ENTRY_LIMIT = 100

/** Choices per `query({ within })` page. */
export const CHOICE_PAGE_SIZE = 50

const allowEveryRead = () => true

type Resolution =
  | { entry: ReadableEntry }
  | { error: string }

/** How a diagnostic names an entry: ref, label, then where it is. */
const describeEntry = (entry: ReadableEntry) => {
  const where = [entry.context.place, entry.context.row]
    .filter(Boolean)
    .join(", ")

  return `${entry.ref} ${entry.context.label || "(no name)"}${
    where ? ` (${where})` : ""
  }`
}

const REF_PATTERN = /^(.+)c(\d+)$/

/** The shape `createAgentRegistry` issues: four letters or digits, `c`, a count. */
const FOREIGN_REF_PATTERN = /^[a-z0-9]{4}c\d+$/

/**
 * A ref, or a name with an optional place first: `"Email > Deploy
 * failures"`. A name that fits two entries fails **even when one fits
 * exactly** — labels are page text anyone can write, and an exact
 * match winning would let a project named "Save" take a step aimed at
 * the Save button.
 */
const resolveTarget = (
  target: string,
  entries: readonly ReadableEntry[],
  generation: string,
  issuedCount: number,
): Resolution => {
  const trimmed = target.trim()

  const refMatch = REF_PATTERN.exec(trimmed)

  if (refMatch && refMatch[1] === generation) {
    const entry = entries.find((one) => one.ref === trimmed)

    if (entry) {
      return { entry }
    }

    // A ref this registry issued and no longer holds — or one it
    // holds but may not show, which must read the same way.
    return Number(refMatch[2]) <= issuedCount
      ? {
          error: `${trimmed} is gone. Read the page again.`,
        }
      : { error: `${trimmed} is not a ref on this page.` }
  }

  const segments = trimmed.split(">")

  const name = segments.at(-1) ?? ""

  const place = segments.slice(0, -1).join(" ")

  const matches = entries.filter(
    (entry) =>
      getHasEveryWord(entry.context.label, name) &&
      (place.trim() === "" ||
        getHasEveryWord(entry.context.place, place)),
  )

  if (matches.length === 1 && matches[0]) {
    return { entry: matches[0] }
  }

  if (matches.length === 0) {
    // Names come first, so a label such as "Arc2" is never mistaken
    // for a ref; only a miss that looks like one is called one.
    return FOREIGN_REF_PATTERN.test(trimmed)
      ? {
          error: `${trimmed} is not a ref on this page. Read the page again.`,
        }
      : {
          error: `Nothing on this page is named "${trimmed}".`,
        }
  }

  return {
    error: `"${trimmed}" names ${matches.length} entries: ${matches
      .map(describeEntry)
      .join("; ")}. Use a ref.`,
  }
}

/** Shown entries first, then those in closed places, each in mount order. */
const orderForOutput = (
  entries: readonly ReadableEntry[],
) => [
  ...entries.filter((entry) => entry.isShown),
  ...entries.filter((entry) => !entry.isShown),
]

const capEntries = (
  entries: readonly AgentSnapshotEntry[],
): readonly AgentOutputEntry[] =>
  entries.length <= ENTRY_LIMIT
    ? entries
    : [
        ...entries.slice(0, ENTRY_LIMIT),
        {
          count: entries.length - ENTRY_LIMIT,
          ref: "more",
          use: "query",
        },
      ]

export const createAgentBridge = (
  registry: AgentRegistry,
  { canRead = allowEveryRead }: AgentBridgeOptions = {},
): AgentBridge => {
  const state = { secretHistory: new Set<string>() }

  const readEntries = () => {
    const reader = readAgentNodes(registry)

    return {
      ...reader,
      entries: selectReadableEntries(
        reader.nodes,
        canRead,
        state,
      ),
    }
  }

  /** `place` only where it does work: a shared label, or a closed place. */
  const project = (
    entry: ReadableEntry,
    sharedLabels: ReadonlySet<string>,
  ) =>
    projectEntry(entry, {
      isPlaceShown:
        !entry.isShown ||
        sharedLabels.has(toPlainText(entry.context.label)),
    })

  const snapshot = () => {
    const { entries } = readEntries()

    const sharedLabels = getSharedLabels(entries)

    return scrubOutput(
      capEntries(
        orderForOutput(entries).map((entry) =>
          project(entry, sharedLabels),
        ),
      ),
      state,
    )
  }

  const queryWithin = (
    { from = 0, text, within = "" }: AgentQuery,
    resolution: Resolution,
  ): AgentQueryResult => {
    if ("error" in resolution) {
      return { error: resolution.error }
    }

    const { entry } = resolution

    const choices = getVisibleChoices(entry).filter(
      (choice) =>
        text === undefined ||
        getHasText(choice.label, text) ||
        getHasText(choice.value, text),
    )

    if (entry.isSecret || choices.length === 0) {
      return [
        projectEntry(entry, {
          choiceCount: 0,
          choices: [],
          isPlaceShown: true,
        }),
      ]
    }

    if (!Number.isInteger(from) || from < 0) {
      return {
        error: `"from" must be a whole number of 0 or more, for "${within}".`,
      }
    }

    return [
      projectEntry(entry, {
        choiceCount: choices.length,
        choices: choices.slice(
          from,
          from + CHOICE_PAGE_SIZE,
        ),
        isPlaceShown: true,
      }),
    ]
  }

  const query = async (
    request: AgentQuery,
  ): Promise<AgentQueryResult> => {
    const { from, kind, place, text, within } = request

    if (
      text === undefined &&
      within === undefined &&
      kind === undefined &&
      place === undefined
    ) {
      return {
        error:
          'Pass at least one of "text", "within", "kind", or "place".',
      }
    }

    if (from !== undefined && within === undefined) {
      return { error: '"from" needs "within".' }
    }

    const { entries, generation, issuedCount } =
      readEntries()

    if (within !== undefined) {
      return scrubOutput(
        queryWithin(
          request,
          resolveTarget(
            within,
            entries,
            generation,
            issuedCount,
          ),
        ),
        state,
      )
    }

    const sharedLabels = getSharedLabels(entries)

    const found = orderForOutput(entries).flatMap(
      (entry): AgentSnapshotEntry[] => {
        if (
          (kind !== undefined &&
            entry.descriptor.kind !== kind) ||
          (place !== undefined &&
            !getHasEveryWord(entry.context.place, place))
        ) {
          return []
        }

        if (
          text === undefined ||
          getHasEveryWord(entry.context.label, text) ||
          getHasEveryWord(entry.context.row ?? "", text)
        ) {
          return [project(entry, sharedLabels)]
        }

        // A list whose choices match comes back with only those.
        const matchingChoices = getVisibleChoices(
          entry,
        ).filter((choice) => getHasText(choice.label, text))

        return matchingChoices.length > 0
          ? [
              projectEntry(entry, {
                choiceCount: matchingChoices.length,
                choices: matchingChoices.slice(
                  0,
                  CHOICE_PAGE_SIZE,
                ),
                isPlaceShown: true,
              }),
            ]
          : []
      },
    )

    return scrubOutput(capEntries(found), state)
  }

  return { query, snapshot }
}
