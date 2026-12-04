/**
 * The agent bridge's two story gates: an agent can read a control by
 * its name, and every name on a page is enough to reach its control.
 *
 * Dependency-free, like `expectAgentDrivable`: the bridge is taken
 * structurally, so a test passes `createAgentBridge(registry)` from
 * `@charcuterie/logic/agent` without this file importing the engine.
 * Plain `Error`s with messages built from the bridge's own output,
 * which the engine has already made safe.
 */

/** The fields of a bridge's snapshot entry these checks read. */
export type AgentReadableEntry = {
  actions?: readonly string[]
  choices?: readonly { label: string; value?: string }[]
  kind?: string
  label?: string
  place?: string
  ref: string
  row?: string
}

/** What these checks need from an agent bridge. */
export type AgentReadableBridge = {
  query: (query: {
    within: string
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

const escapeForPattern = (text: string) =>
  text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")

/**
 * The refs of every entry the bridge says a name fits: the one entry
 * it resolved, or each ref its "That name fits N entries" answer
 * lists. Refs are the engine's own text, so the answer always names
 * them, even when it leaves out page text.
 */
const readFits = (
  result: unknown,
  entries: readonly AgentReadableEntry[],
): readonly string[] => {
  if (Array.isArray(result)) {
    return result.flatMap((one: AgentReadableEntry) =>
      typeof one?.ref === "string" ? [one.ref] : [],
    )
  }

  const error = (result as { error?: unknown } | null)
    ?.error

  if (typeof error !== "string") {
    return []
  }

  return entries
    .filter((entry) =>
      new RegExp(
        `(?<![\\p{L}\\p{N}])${escapeForPattern(entry.ref)}(?![\\p{L}\\p{N}])`,
        "u",
      ).test(error),
    )
    .map((entry) => entry.ref)
}

/** Case, accents, and spacing aside, as the bridge compares names. */
const toPlainName = (text: string) =>
  text
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim()

/** What an author must fix in an entry's choices. */
const findChoiceFailures = (entry: AgentReadableEntry) => {
  const choices = entry.choices ?? []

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
  const entries = readEntries(bridge)

  const byRef = new Map(
    entries.map((entry) => [entry.ref, entry]),
  )

  const failures: string[] = []

  const choiceFailures: string[] = []

  for (const entry of entries) {
    choiceFailures.push(...findChoiceFailures(entry))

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
      entries,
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
