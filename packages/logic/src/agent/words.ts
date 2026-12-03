/**
 * Name matching: whole words, ignoring case and accents.
 *
 * `"Name"` finds "Display name" but not "Username", and `"Région"`
 * matches `"region"`. Matching is by word set, not by position, so a
 * place path such as `"Notifications Email"` finds `"Email"` under
 * `"Notifications"` in either order.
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
 * that is exactly that text: word matching cannot see it, and a
 * looser match would catch every name with a dash. A blank phrase is
 * in nothing.
 */
export const getHasPhrase = (
  candidate: string,
  phrase: string,
) => {
  const phraseWords = toWords(phrase)

  if (phraseWords.length === 0) {
    const exact = phrase.trim()

    return exact !== "" && candidate.trim() === exact
  }

  const candidateWords = toWords(candidate)

  return candidateWords.some((_, start) =>
    phraseWords.every(
      (word, offset) =>
        candidateWords[start + offset] === word,
    ),
  )
}
