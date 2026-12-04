/**
 * Name matching: whole words, ignoring case and accents.
 *
 * `"Name"` finds "Display name" but not "Username", and `"Région"`
 * matches `"region"`. Matching is by word set, not by position, so a
 * place path such as `"Notifications Email"` finds `"Email"` under
 * `"Notifications"` in either order.
 */

/**
 * Text as the bridge compares it: accents removed, `ß` as `ss`, and
 * case folded. `@charcuterie/logic/agent` exports it as
 * `toAgentPlainText`, so a check outside the engine compares names as
 * the bridge does.
 */
export const toPlainText = (text: string) =>
  text
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .replace(/ß/g, "ss")
    .toLowerCase()

export const toWords = (text: string): readonly string[] =>
  toPlainText(text).match(/[\p{L}\p{N}]+/gu) ?? []

/** Every word of `query` is a whole word of `candidate`. */
export const getHasEveryWord = (
  candidate: string,
  query: string,
) => {
  const queryWords = toWords(query)

  if (queryWords.length === 0) {
    return false
  }

  const candidateWords = new Set(toWords(candidate))

  return queryWords.every((word) =>
    candidateWords.has(word),
  )
}

/** Case- and accent-insensitive substring, for choice text. */
export const getHasText = (
  candidate: string,
  query: string,
) =>
  toPlainText(candidate).includes(toPlainText(query).trim())

/**
 * `phrase`'s words appear in `candidate`, in order and next to each
 * other: `"Staff only"` is in "Staff only notes", not in "Only staff".
 * A phrase with no words, such as `"???"`, matches only a candidate
 * that is exactly that text, compared in plain text, so a full-width
 * `！` is `!`: word matching cannot see it, and a
 * looser match would catch every name with a dash. A blank phrase is
 * in nothing.
 */
export const getHasPhrase = (
  candidate: string,
  phrase: string,
) => {
  const phraseWords = toWords(phrase)

  if (phraseWords.length === 0) {
    const exact = toPlainText(phrase).trim()

    return (
      exact !== "" &&
      toPlainText(candidate).trim() === exact
    )
  }

  const candidateWords = toWords(candidate)

  return candidateWords.some((_, start) =>
    phraseWords.every(
      (word, offset) =>
        candidateWords[start + offset] === word,
    ),
  )
}

type Span = readonly [start: number, end: number]

/** Each word of `text` in plain form, with where it sits in `text`. */
const toWordSpans = (text: string) =>
  [...text.matchAll(/[\p{L}\p{M}\p{N}]+/gu)].flatMap(
    (match) =>
      toWords(match[0]).map((word) => ({
        end: match.index + match[0].length,
        start: match.index,
        word,
      })),
  )

/**
 * Where each match of `getHasPhrase` sits in `candidate`, as character
 * spans. If the words cannot be placed, which normalization can cause,
 * a match spans the whole candidate, so no part of it is exempt.
 */
export const getPhraseSpans = (
  candidate: string,
  phrase: string,
): readonly Span[] => {
  const phraseWords = toWords(phrase)

  if (phraseWords.length === 0) {
    return getHasPhrase(candidate, phrase)
      ? [[0, candidate.length]]
      : []
  }

  const spans = toWordSpans(candidate)

  if (
    spans.map(({ word }) => word).join(" ") !==
    toWords(candidate).join(" ")
  ) {
    return getHasPhrase(candidate, phrase)
      ? [[0, candidate.length]]
      : []
  }

  return spans.flatMap((first, start) => {
    const last = spans[start + phraseWords.length - 1]

    return last &&
      phraseWords.every(
        (word, offset) =>
          spans[start + offset]?.word === word,
      )
      ? [[first.start, last.end] as const]
      : []
  })
}

/** Where each copy of `text` sits in `candidate`, overlaps included. */
export const getTextSpans = (
  candidate: string,
  text: string,
): readonly Span[] => {
  const spans: Span[] = []

  for (
    let start = candidate.indexOf(text);
    start !== -1;
    start = candidate.indexOf(text, start + 1)
  ) {
    spans.push([start, start + text.length])
  }

  return spans
}
