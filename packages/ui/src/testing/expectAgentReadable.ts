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

/**
 * Every entry an agent can see is reached by its name, with its place
 * first when it has one, through the bridge's own matching: whole
 * words, ignoring case and accents, so `"Tip"` fits `"Custom tip"`
 * too. An entry with no name, or whose name with its place also fits
 * another entry, needs a ref, and fails the check. Two entries in
 * different rows may share a name: a step names the row.
 */
export const expectAgentNamesUnique = async (
  bridge: AgentReadableBridge,
): Promise<void> => {
  const entries = readEntries(bridge)

  const failures: string[] = []

  for (const entry of entries) {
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

    if (
      readOne(await bridge.query({ within: target }))
        ?.ref === entry.ref
    ) {
      continue
    }

    // `query` cannot name a row; a step can. Naming this entry's row
    // leaves only the entries in it, so it is enough when no other
    // entry in the row has the same name.
    const isToldApartByRow =
      entry.row !== undefined &&
      entries.every(
        (other) =>
          other === entry ||
          other.row !== entry.row ||
          other.label !== entry.label,
      )

    if (!isToldApartByRow) {
      failures.push(
        `${describeEntry(entry)} is not the only fit for "${target}"`,
      )
    }
  }

  if (failures.length > 0) {
    throw new Error(
      `An agent could reach these entries only by ref: ${failures.join("; ")}. Give each control a name that no other control's name contains, or a place that tells them apart.`,
    )
  }
}
