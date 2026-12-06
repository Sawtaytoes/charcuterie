/**
 * The agent bridge's two story gates: an agent can read a control by
 * its name, and every name on a page is enough to reach its control.
 *
 * The bridge is taken structurally, so a test passes
 * `createAgentBridge(registry)` from `@charcuterie/logic/agent`. No
 * engine code runs here: whether two names are the same is asked of
 * the bridge, so these checks compare names exactly as it does. Plain
 * `Error`s with messages built from the bridge's own output, which
 * the engine has already made safe.
 */

import type { AgentKind } from "@charcuterie/logic/agent"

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
    text?: string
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

type Choice = { label: string; value?: string }

/**
 * Every choice of the entry `ref` that `text` fits, or every choice
 * when no `text` is given, read through the ref a page at a time. Each
 * page must answer for that entry, agree on the total, and add
 * choices until the total is reached. Unfiltered, the total must be
 * the count the snapshot gave. An error or a page that does
 * not fails: a check that saw only part of the choices would pass what
 * it did not see.
 */
const readChoicePages = async (
  bridge: AgentReadableBridge,
  entry: AgentReadableEntry,
  text?: string,
): Promise<readonly Choice[]> => {
  const choices: Choice[] = []

  let total: number | undefined

  const fail = (reason: string): never => {
    throw new Error(
      `expectAgentNamesUnique could not read ${describeEntry(entry)}'s choices${
        text === undefined ? "" : ` that "${text}" fits`
      }: ${reason}. It cannot check them all.`,
    )
  }

  do {
    const result = await bridge.query({
      from: choices.length,
      ...(text === undefined ? {} : { text }),
      within: entry.ref,
    })

    if (!Array.isArray(result)) {
      fail(
        `the bridge answered ${JSON.stringify(
          (result as { error?: unknown } | null)?.error ??
            null,
        )}`,
      )
    }

    const page = readOne(result)

    if (!page || page.ref !== entry.ref) {
      fail(`a page answered for ${page?.ref ?? "no entry"}`)
    }

    const pageTotal = page?.choiceCount ?? 0

    // Every choice, unfiltered, is what the snapshot counted: a first
    // page that counts fewer would hide the rest.
    if (
      total === undefined &&
      text === undefined &&
      entry.choiceCount !== undefined &&
      pageTotal !== entry.choiceCount
    ) {
      fail(
        `the snapshot counts ${entry.choiceCount} choices and the first page ${pageTotal}`,
      )
    }

    if (total !== undefined && pageTotal !== total) {
      fail(
        `the pages count ${total} and then ${pageTotal} choices`,
      )
    }

    total = pageTotal

    const found = page?.choices ?? []

    if (choices.length < total && found.length === 0) {
      fail(`read ${choices.length} of ${total} choices`)
    }

    choices.push(...found)
  } while (choices.length < (total ?? 0))

  if (choices.length !== total) {
    fail(`read ${choices.length} of ${total} choices`)
  }

  return choices
}

/**
 * Every choice of an entry. Past a few, an entry shows only how many
 * it has, so the choices are read through its ref.
 */
const readEveryChoice = (
  bridge: AgentReadableBridge,
  entry: AgentReadableEntry,
): Promise<readonly Choice[]> | readonly Choice[] =>
  entry.choiceCount === undefined
    ? (entry.choices ?? [])
    : readChoicePages(bridge, entry)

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

const toChoiceKey = ({ label, value }: Choice) =>
  JSON.stringify([label, value ?? null])

/**
 * What an author must fix in an entry's choices: a choice with no
 * name, and choices that share one. The bridge says which: two
 * choices share a name when each one's label, asked of the bridge as
 * text within the entry, fits the other. The bridge's text matching
 * finds a label inside a longer one too, so "Small" fits "Extra small",
 * but only the same name fits both ways.
 */
const findChoiceFailures = async (
  bridge: AgentReadableBridge,
  entry: AgentReadableEntry,
  choices: readonly Choice[],
) => {
  const failures: string[] = []

  if (
    choices.some((choice) => choice.label.trim() === "")
  ) {
    failures.push(
      `${describeEntry(entry)} has a choice with no name. Give each choice text a person can see; a choice whose text is all hidden is left out instead`,
    )
  }

  const named = choices.filter(
    (choice) => choice.label.trim() !== "",
  )

  const fits = await Promise.all(
    named.map(
      async (choice) =>
        new Set(
          (
            await readChoicePages(
              bridge,
              entry,
              choice.label,
            )
          ).map(toChoiceKey),
        ),
    ),
  )

  const reported = new Set<number>()

  named.forEach((choice, index) => {
    if (reported.has(index)) {
      return
    }

    const same = named.flatMap((other, otherIndex) =>
      otherIndex === index ||
      (fits[index]?.has(toChoiceKey(other)) &&
        fits[otherIndex]?.has(toChoiceKey(choice)))
        ? [otherIndex]
        : [],
    )

    if (same.length > 1) {
      for (const one of same) {
        reported.add(one)
      }

      failures.push(
        `${describeEntry(entry)} has ${same.length} choices with one name: ${same
          .map(
            (one) => `"${named[one]?.label.trim() ?? ""}"`,
          )
          .join(", ")}`,
      )
    }
  })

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
      ...(await findChoiceFailures(
        bridge,
        entry,
        await readEveryChoice(bridge, entry),
      )),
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
