/**
 * The agent bridge's two story gates: an agent can read a control by
 * its name, and every name on a page is enough to reach its control.
 *
 * The bridge is taken structurally, so a test passes
 * `createAgentBridge(registry)` from `@charcuterie/logic/agent`. The
 * one thing taken from the engine is how it compares names,
 * `toAgentPlainText`, so these checks fold text exactly as the bridge
 * does. Plain `Error`s with messages built from the bridge's own
 * output, which the engine has already made safe.
 */

import type { AgentKind } from "@charcuterie/logic/agent"
import { toAgentPlainText } from "@charcuterie/logic/agent"

/** The fields of a bridge's snapshot entry these checks read. */
export type AgentReadableEntry = {
  actions?: readonly string[]
  /** The whole number of choices, when the entry shows only some. */
  choiceCount?: number
  choices?: readonly { label: string; value?: string }[]
  /** On the snapshot's `more` marker: how many entries it left out. */
  count?: number
  kind?: string
  label?: string
  place?: string
  ref: string
  row?: string
}

/** What these checks need from an agent bridge. */
export type AgentReadableBridge = {
  query: (query: {
    from?: number
    kind?: AgentKind
    within?: string
  }) => Promise<unknown> | unknown
  snapshot: () => readonly AgentReadableEntry[]
}

export type AgentReadableTarget = {
  /** Every verb the entry must offer, and no other. */
  actions?: readonly string[]
  kind: string
  /** The entry's whole label, as the snapshot shows it. */
  label: string
}

/** The snapshot without its "more" marker. */
const readEntries = (bridge: AgentReadableBridge) =>
  bridge.snapshot().filter((entry) => entry.ref !== "more")

const describeEntry = (entry: AgentReadableEntry) =>
  [
    `${entry.ref} ${entry.kind ?? "?"} "${entry.label ?? ""}"`,
    entry.place ? ` in "${entry.place}"` : "",
    entry.row ? ` in row "${entry.row}"` : "",
  ].join("")

/**
 * Exactly one entry in the bridge's snapshot has this label, it is of
 * this kind, and, when given, it offers exactly these actions. Returns
 * the entry.
 */
export const expectAgentReadable = (
  bridge: AgentReadableBridge,
  { actions, kind, label }: AgentReadableTarget,
): AgentReadableEntry => {
  const entries = readEntries(bridge)

  const matches = entries.filter(
    (entry) => entry.label === label,
  )

  const [entry] = matches

  if (matches.length === 0 || !entry) {
    throw new Error(
      `No agent entry is named "${label}". The page has: ${
        entries.map(describeEntry).join("; ") ||
        "no entries"
      }. A control registers only under AgentRegistryProvider, and a hidden or read-denied one is left out.`,
    )
  }

  if (matches.length > 1) {
    throw new Error(
      `${matches.length} agent entries are named "${label}": ${matches
        .map(describeEntry)
        .join(
          "; ",
        )}. An agent could reach them only by ref.`,
    )
  }

  if (entry.kind !== kind) {
    throw new Error(
      `The agent entry "${label}" is a ${entry.kind ?? "?"}, not a ${kind}.`,
    )
  }

  if (actions !== undefined) {
    const offered = [...(entry.actions ?? [])].sort()

    const expected = [...actions].sort()

    if (offered.join() !== expected.join()) {
      throw new Error(
        `The agent entry "${label}" offers [${offered.join(", ")}], not [${expected.join(", ")}].`,
      )
    }
  }

  return entry
}

const readOne = (result: unknown) =>
  Array.isArray(result) && result.length === 1
    ? (result[0] as AgentReadableEntry | undefined)
    : undefined

/** Every kind, so a capped snapshot can be read whole, kind by kind. */
const AGENT_KINDS = Object.keys({
  button: true,
  checkbox: true,
  link: true,
  multiplePicker: true,
  number: true,
  option: true,
  singlePicker: true,
  status: true,
  text: true,
  visibility: true,
  visibilityGroup: true,
} satisfies Record<AgentKind, true>) as AgentKind[]

/**
 * Every entry an agent can see. A snapshot shows a limited number, and
 * its `more` marker counts the rest, so a capped page is read kind by
 * kind. A kind with more entries than one answer shows, or a count
 * that does not add up, fails: a check that saw only part of the page
 * would pass what it did not see.
 */
const readEveryEntry = async (
  bridge: AgentReadableBridge,
): Promise<readonly AgentReadableEntry[]> => {
  const snapshot = bridge.snapshot()

  const shown = snapshot.filter(
    (entry) => entry.ref !== "more",
  )

  const more = snapshot.find(
    (entry) => entry.ref === "more",
  )

  if (!more) {
    return shown
  }

  const total = shown.length + (more.count ?? 0)

  const byRef = new Map<string, AgentReadableEntry>()

  for (const kind of AGENT_KINDS) {
    const result = await bridge.query({ kind })

    if (!Array.isArray(result)) {
      throw new Error(
        `expectAgentNamesUnique could not read the page's ${kind} entries: ${String((result as { error?: unknown } | null)?.error)}`,
      )
    }

    const entries = result as readonly AgentReadableEntry[]

    if (entries.some((entry) => entry.ref === "more")) {
      throw new Error(
        `The page has more ${kind} entries than one answer shows, so expectAgentNamesUnique cannot see them all. Check a smaller page.`,
      )
    }

    for (const entry of entries) {
      byRef.set(entry.ref, entry)
    }
  }

  if (byRef.size !== total) {
    throw new Error(
      `expectAgentNamesUnique read ${byRef.size} of the page's ${total} entries, so it cannot check them all. Check a smaller page.`,
    )
  }

  return [...byRef.values()]
}

/**
 * Every choice of an entry. Past a few, an entry shows only how many
 * it has, so the choices are read through its ref, a page at a time.
 */
const readEveryChoice = async (
  bridge: AgentReadableBridge,
  entry: AgentReadableEntry,
) => {
  if (entry.choiceCount === undefined) {
    return entry.choices ?? []
  }

  const choices: { label: string; value?: string }[] = []

  for (;;) {
    const page = readOne(
      await bridge.query({
        from: choices.length,
        within: entry.ref,
      }),
    )

    const found = page?.choices ?? []

    choices.push(...found)

    if (choices.length >= (page?.choiceCount ?? 0)) {
      return choices
    }

    if (found.length === 0) {
      throw new Error(
        `expectAgentNamesUnique read ${choices.length} of ${describeEntry(entry)}'s ${entry.choiceCount} choices, so it cannot check them all.`,
      )
    }
  }
}

/**
 * The refs of every entry the bridge says a name fits: the one entry
 * it resolved, or the `refs` of its answer when the name fits more.
 */
const readFits = (result: unknown): readonly string[] => {
  if (Array.isArray(result)) {
    return result.flatMap((one: AgentReadableEntry) =>
      typeof one?.ref === "string" ? [one.ref] : [],
    )
  }

  const refs = (result as { refs?: unknown } | null)?.refs

  return Array.isArray(refs)
    ? refs.filter(
        (ref): ref is string => typeof ref === "string",
      )
    : []
}

/** Spacing aside, as the bridge compares names. */
const toPlainName = (text: string) =>
  toAgentPlainText(text).replace(/\s+/g, " ").trim()

/** What an author must fix in an entry's choices. */
const findChoiceFailures = (
  entry: AgentReadableEntry,
  choices: readonly { label: string }[],
) => {
  const failures: string[] = []

  if (
    choices.some((choice) => choice.label.trim() === "")
  ) {
    failures.push(
      `${describeEntry(entry)} has a choice with no name. Give each choice text a person can see; a choice whose text is all hidden is left out instead`,
    )
  }

  const counts = new Map<string, number>()

  for (const choice of choices) {
    const name = toPlainName(choice.label)

    if (name !== "") {
      counts.set(name, (counts.get(name) ?? 0) + 1)
    }
  }

  for (const [name, count] of counts) {
    if (count > 1) {
      failures.push(
        `${describeEntry(entry)} has ${count} choices named "${name}"`,
      )
    }
  }

  return failures
}

/**
 * Every entry an agent can see is reached by its name, with its place
 * first when it has one, through the bridge's own matching: whole
 * words, ignoring case and accents, so `"Tip"` fits `"Custom tip"`
 * too. A step can also name a row, so of the entries the name fits,
 * only those in the entry's own row count. An entry with no name, or
 * whose name also fits another entry in its row, needs a ref, and
 * fails the check.
 *
 * Every choice an entry shows needs a name of its own, too: a choice
 * with no name, or two with the same name, cannot be chosen by name.
 */
export const expectAgentNamesUnique = async (
  bridge: AgentReadableBridge,
): Promise<void> => {
  const entries = await readEveryEntry(bridge)

  const byRef = new Map(
    entries.map((entry) => [entry.ref, entry]),
  )

  const failures: string[] = []

  const choiceFailures: string[] = []

  for (const entry of entries) {
    choiceFailures.push(
      ...findChoiceFailures(
        entry,
        await readEveryChoice(bridge, entry),
      ),
    )

    if (!entry.label) {
      failures.push(`${describeEntry(entry)} has no name`)

      continue
    }

    // A snapshot shows a place only where it is needed; one entry,
    // read by its ref, always shows it.
    const place = readOne(
      await bridge.query({ within: entry.ref }),
    )?.place

    const target = place
      ? `${place} > ${entry.label}`
      : entry.label

    const fits = readFits(
      await bridge.query({ within: target }),
    )

    // Naming the entry's row leaves only the entries in that row.
    const fitsInRow = fits.filter(
      (ref) =>
        entry.row === undefined ||
        byRef.get(ref)?.row === entry.row,
    )

    if (
      fitsInRow.length !== 1 ||
      fitsInRow[0] !== entry.ref
    ) {
      failures.push(
        fits.includes(entry.ref)
          ? `${describeEntry(entry)} is not the only fit for "${target}"`
          : `${describeEntry(entry)} is not reached by "${target}"`,
      )
    }
  }

  if (failures.length > 0) {
    throw new Error(
      `An agent could reach these entries only by ref: ${failures.join("; ")}. Give each control a name that no other control's name contains, or a place that tells them apart.`,
    )
  }

  if (choiceFailures.length > 0) {
    throw new Error(
      `An agent could not choose these by name: ${choiceFailures.join("; ")}.`,
    )
  }
}
