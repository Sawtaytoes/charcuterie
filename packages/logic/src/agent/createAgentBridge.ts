/**
 * The engine, read half: `snapshot` and `query`.
 *
 * Neither can change a page. `snapshot` is synchronous; `query`
 * returns a Promise because, once `act` exists, the two run in one
 * queue in call order, and a later change from sync to async would
 * break every caller.
 *
 * This module never calls a descriptor and never sees raw page text.
 * It decides *which* entries and choices to show, from the safe view
 * `projection.ts` builds, so a query can only find what a snapshot
 * would show, and a diagnostic can only name what a snapshot would
 * name. Every page string in that view is already scrubbed, so this
 * module adds only its own strings, and nothing rewrites them.
 */

import { installComposedTree } from "./composedTree.ts"
import {
  GENERATION_LENGTH,
  readAgentNodes,
  readAgentVersion,
} from "./createAgentRegistry.ts"
import { installAgentNames } from "./names.ts"
import type {
  ReadableEntry,
  TextGuard,
} from "./projection.ts"
import {
  createProjectionState,
  getSharedLabels,
  getVisibleChoices,
  projectEntry,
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

type Resolution =
  | { entry: ReadableEntry }
  | { error: string; refs?: readonly string[] }

/** Where a diagnostic says an entry sits: its place, then its row. */
const getWhere = (entry: ReadableEntry) =>
  [entry.context.place, entry.context.row]
    .filter(Boolean)
    .join(", ")

/**
 * The page's own text in one entry's description: its name and where
 * it sits, joined as the message joins them. The ref, `(no name)`, and
 * the text between entries are the engine's, so they are left out: a
 * secret that happens to spell a ref must not change the answer.
 */
const getDescribedText = (entry: ReadableEntry) => {
  const where = getWhere(entry)

  return [entry.context.label, where ? `(${where})` : ""]
    .filter(Boolean)
    .join(" ")
}

/** Any registry's ref, from any page load. */
const ISSUED_REF_PATTERN = new RegExp(
  `^[a-z0-9]{${GENERATION_LENGTH}}c[0-9]+$`,
)

/**
 * The ref syntax is reserved: a target shaped like a ref is only ever
 * a ref, so a stale one can never fall through to a label spelled the
 * same way.
 */
const getIsRefShaped = (
  target: string,
  generation: string,
) =>
  ISSUED_REF_PATTERN.test(target) ||
  (target.startsWith(`${generation}c`) &&
    /^[0-9]+$/.test(target.slice(generation.length + 1)))

/** Every ref the agent cannot use. It names nothing, the agent's text included. */
export const UNKNOWN_REF_ERROR =
  "That ref is not on this page. Read the page again."

/** A `query` started inside another read. See `selectReadableEntries`. */
export const NESTED_READ_ERROR =
  "A read cannot start inside another read."

/** A `query` whose page changed during the read, twice in a row. */
export const PAGE_CHANGED_ERROR =
  "The page changed during the read. Read it again."

/** Every name that fits nothing the agent may read. */
export const UNKNOWN_NAME_ERROR =
  "Nothing on this page has that name."

/**
 * A ref, or a name with an optional place first: `"Email > Deploy
 * failures"`. A name that fits two entries fails **even when one fits
 * exactly** — labels are page text anyone can write, and an exact
 * match winning would let a project named "Save" take a step aimed at
 * the Save button.
 *
 * Every ref the agent cannot use — released, hidden, denied, from
 * another page load, or never issued — gets the same answer, so the
 * answer says nothing about what exists.
 *
 * **No diagnostic quotes the agent's own text.** The scrubber would
 * redact a quoted secret, and a reply that differs when a guess is
 * right is an oracle: an agent could test a password by asking for
 * a name.
 */
const resolveTarget = (
  target: string,
  entries: readonly ReadableEntry[],
  generation: string,
  guard: TextGuard,
): Resolution => {
  const trimmed = target.trim()

  if (getIsRefShaped(trimmed, generation)) {
    const entry = entries.find((one) => one.ref === trimmed)

    return entry ? { entry } : { error: UNKNOWN_REF_ERROR }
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
    return { error: UNKNOWN_NAME_ERROR }
  }

  // Each label, place, and row is safe alone; a description joins
  // them, and the message joins the descriptions, so each description
  // and the whole message are checked. The engine's own text is left
  // out of both checks. If one hits, the answer names refs only,
  // which are the engine's own text.
  const opening = `That name fits ${matches.length} entries: `

  const closing = ". Use a ref."

  // The message as pieces, each the engine's or the page's, so the
  // check knows where the engine's own text sits.
  const pieces = [
    { isEngine: true, text: opening },
    ...matches.flatMap((entry, index) => {
      const where = getWhere(entry)

      return [
        ...(index > 0
          ? [{ isEngine: false, text: "; " }]
          : []),
        { isEngine: true, text: entry.ref },
        { isEngine: false, text: " " },
        entry.context.label
          ? { isEngine: false, text: entry.context.label }
          : { isEngine: true, text: "(no name)" },
        ...(where
          ? [{ isEngine: false, text: ` (${where})` }]
          : []),
      ]
    }),
    { isEngine: true, text: closing },
  ]

  const message = pieces.map(({ text }) => text).join("")

  // One span for each run of engine pieces: a match across the opening
  // and the first ref lies wholly inside the engine's own text.
  const engineSpans: [number, number][] = []

  let offset = 0

  for (const { isEngine, text } of pieces) {
    const last = engineSpans.at(-1)

    if (isEngine && last?.[1] === offset) {
      last[1] = offset + text.length
    } else if (isEngine) {
      engineSpans.push([offset, offset + text.length])
    }

    offset += text.length
  }

  const isWithheld =
    matches.some((entry) =>
      guard.isUnsafe(getDescribedText(entry)),
    ) || guard.isUnsafe(message, engineSpans)

  const refs = matches.map((entry) => entry.ref)

  return {
    error: isWithheld
      ? `${opening}${refs.join("; ")}${closing}`
      : message,
    refs,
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
  { canRead }: AgentBridgeOptions = {},
): AgentBridge => {
  // Every read needs a bridge, so names, and marks along the composed
  // tree, are read wherever a read runs.
  installAgentNames()

  installComposedTree()

  const state = createProjectionState()

  /**
   * One read, checked against the registry's version and the page: a
   * callback that commits a change partway through a read, or that
   * changes the DOM at all, such as marking an element secret, can pair
   * what the read saw before it with what it reads after, so a read
   * that spans a change is thrown away whole. It runs once more, and
   * fails closed with the reason, a fixed diagnostic, if the page
   * changed again.
   */
  const readEntries = () => {
    for (let pass = 0; pass < 2; pass += 1) {
      const version = readAgentVersion(registry)

      const { generation, nodes } = readAgentNodes(registry)

      const read = selectReadableEntries(
        nodes,
        canRead,
        state,
      )

      if (!read) {
        return NESTED_READ_ERROR
      }

      if (
        !read.hasPageChanged &&
        readAgentVersion(registry) === version
      ) {
        // Only a read that is kept adds to the secret history.
        read.commit()

        return { ...read, generation }
      }
    }

    return PAGE_CHANGED_ERROR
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
    const read = readEntries()

    // A refused or changed read lists nothing; `query` says why.
    if (typeof read === "string") {
      return []
    }

    const { entries } = read

    const sharedLabels = getSharedLabels(entries)

    return capEntries(
      orderForOutput(entries).map((entry) =>
        project(entry, sharedLabels),
      ),
    )
  }

  const queryWithin = (
    { from = 0, text }: AgentQuery,
    resolution: Resolution,
  ): AgentQueryResult => {
    if ("error" in resolution) {
      return resolution
    }

    const { entry } = resolution

    const choices = getVisibleChoices(entry).filter(
      (choice) =>
        text === undefined ||
        getHasText(choice.label, text) ||
        // A withheld value is a placeholder, not the choice's text.
        (!choice.isValueWithheld &&
          getHasText(choice.value, text)),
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
        error:
          '"from" must be a whole number of 0 or more.',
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

    const read = readEntries()

    if (typeof read === "string") {
      return { error: read }
    }

    const { entries, generation, guard } = read

    if (within !== undefined) {
      return queryWithin(
        request,
        resolveTarget(within, entries, generation, guard),
      )
    }

    const sharedLabels = getSharedLabels(entries)

    const found = orderForOutput(entries).flatMap(
      (entry): AgentSnapshotEntry[] => {
        if (
          (kind !== undefined && entry.kind !== kind) ||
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

    return capEntries(found)
  }

  return { query, snapshot }
}
