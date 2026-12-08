// Every remote `uses:` in a shared workflow names a full commit SHA, with the
// tag it came from in a trailing comment:
//
//   - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7
//
// Why: a Forgejo caller runs these workflows on a Forgejo runner, which keeps
// a Git clone of every action. For a tag it fetches into that clone at the
// start of every job; a job cancelled during that fetch leaves a stale
// `shallow.lock`, and every later job on that runner that needs the action
// fails before its first step (forgejo/runner#1792). For a SHA already in the
// clone the runner skips the fetch. Decision:
// docs/decisions/2026-12-07-shared-workflows-pin-every-action-to-a-commit-sha.md
//
// The check parses the YAML, so it reads only real `uses` keys
// (jobs.<id>.uses, jobs.<id>.steps[].uses, runs.steps[].uses) in any YAML
// form, and never text inside a `run:` block. The tag comment must be a real
// YAML comment on the value's line, found through the parser's comment tokens,
// so a `#` inside a quoted value does not count.

import {
  isAlias,
  isMap,
  isScalar,
  isSeq,
  Parser,
  parseDocument,
  visit,
} from "yaml"

const SHA_PIN = /^[^@\s]+@[0-9a-f]{40}$/
const DOCKER_PIN = /^docker:\/\/\S+@sha256:[0-9a-f]{64}$/
// One word after the `#`: the tag. Prose is not a tag. Only ASCII space and
// tab pad it; any other character, such as a non-breaking space, belongs to
// the word, and isTagName judges it as Git would.
const TAG_COMMENT = /^#[ \t]*([^ \t]+)[ \t]*$/
// Only closing brackets, commas, and spaces may sit between a value and its
// tag comment, so one comment can never serve two pins on one line.
const VALUE_TO_COMMENT_GAP = /^[\s,\]}]*$/
const MERGE_TAG = "tag:yaml.org,2002:merge"

// The rules `git check-ref-format` applies to a tag name: no `..`, `@{`,
// control characters, space, or `~^:?*[\`; no empty, dot-led,
// or `.lock` path component; no trailing `.` or `/`.
const INVALID_REF_TEXT = /\.\.|@\{|[~^:?*[\\]/
// A control character (U+0000 to U+001F), space, or DEL.
const isControlOrSpace = (character) => {
  const code = character.codePointAt(0)

  return code <= 0x20 || code === 0x7f
}
export const isTagName = (name) =>
  !INVALID_REF_TEXT.test(name) &&
  ![...name].some(isControlOrSpace) &&
  !name.endsWith(".") &&
  name
    .split("/")
    .every(
      (part) =>
        part !== "" &&
        !part.startsWith(".") &&
        !part.endsWith(".lock"),
    )

/**
 * Why a `uses` value is refused, or `null` when it is accepted.
 * `hasTagComment` says whether a one-word YAML comment directly follows the
 * value on the value's own line.
 */
export const unpinnedReason = (value, hasTagComment) => {
  if (typeof value !== "string" || !value.trim()) {
    return "names no action"
  }

  const name = value.trim()

  if (name.startsWith("./")) return null

  if (name.startsWith("docker://")) {
    return DOCKER_PIN.test(name)
      ? null
      : `names a Docker image without a sha256 digest: ${name}`
  }

  if (!SHA_PIN.test(name)) {
    return `names an action by a tag or branch, not a full commit SHA: ${name}`
  }

  return hasTagComment
    ? null
    : `is pinned but has no trailing '# <tag>' comment: ${name}`
}

const lineOf = (text, offset) =>
  text.slice(0, offset).split("\n").length

const stepUses = (steps) =>
  isSeq(steps)
    ? steps.items
        .filter(isMap)
        .map((step) => step.get("uses", true))
        .filter((node) => node !== undefined)
    : []

const usesNodes = (root) => {
  if (!isMap(root)) return []

  const jobs = root.get("jobs", true)
  const jobUses = isMap(jobs)
    ? jobs.items
        .map(({ value }) => value)
        .filter(isMap)
        .flatMap((job) => [
          job.get("uses", true),
          ...stepUses(job.get("steps", true)),
        ])
        .filter((node) => node !== undefined)
    : []

  const runs = root.get("runs", true)

  return [
    ...jobUses,
    ...(isMap(runs)
      ? stepUses(runs.get("steps", true))
      : []),
  ]
}

// The offsets of every comment that is one valid tag name, from the parser's concrete syntax
// tree. A `#` inside a quoted scalar is not a comment token.
const commentOffsets = (text) => {
  const offsets = []

  const walk = (node) => {
    if (Array.isArray(node)) {
      node.forEach(walk)
      return
    }

    if (node === null || typeof node !== "object") return

    if (
      node.type === "comment" &&
      typeof node.offset === "number"
    ) {
      const tag = TAG_COMMENT.exec(node.source)?.[1]

      if (tag !== undefined && isTagName(tag)) {
        offsets.push(node.offset)
      }
      return
    }

    Object.values(node).forEach(walk)
  }

  for (const token of new Parser().parse(text)) {
    walk(token)
  }

  return offsets
}

// A `uses` inside a merged mapping (`<<: *step`) or behind an alias
// (`- *checkout`) is not a direct key, so the check fails closed on every
// merge key and every alias instead of resolving them. A merge key is a
// plain `<<` or any key tagged `!!merge`; a quoted, untagged "<<" is an
// ordinary key.
const structuralProblems = (document) => {
  const problems = []

  visit(document, {
    Alias: (_, alias) => {
      problems.push({
        offset: alias.range[0],
        reason: `uses a YAML alias (*${alias.source}), which can hide a \`uses\`; write the value out`,
      })
    },
    Pair: (_, pair) => {
      const isMergeKey =
        isScalar(pair.key) &&
        (pair.key.tag === MERGE_TAG ||
          (pair.key.value === "<<" &&
            pair.key.type === "PLAIN"))

      if (isMergeKey) {
        problems.push({
          offset: pair.key.range[0],
          reason:
            "uses a YAML merge key (<<), which can hide a `uses`; write the keys out",
        })
      }
    },
  })

  return problems
}

/** Problems in one workflow file, as `name:line: reason` strings. */
export const findUnpinnedUses = (name, source) => {
  // YAML allows CRLF and a lone CR as line breaks. The parser keeps a lone CR
  // inside a comment token at the end of the file, so both passes read LF.
  const text = source.replaceAll(/\r\n?/g, "\n")
  const document = parseDocument(text)

  if (document.errors.length > 0) {
    return [
      `${name}: is not valid YAML: ${document.errors[0].message.replaceAll("\n", " ")}`,
    ]
  }

  const comments = commentOffsets(text)

  const usesProblems = usesNodes(document.contents)
    .filter((node) => !isAlias(node))
    .flatMap((node) => {
      const [start, valueEnd] = node.range ?? [0, 0]
      const isOneLine = !text
        .slice(start, valueEnd)
        .includes("\n")
      const lineEnd = text.indexOf("\n", valueEnd)
      const hasTagComment =
        isOneLine &&
        comments.some(
          (offset) =>
            offset >= valueEnd &&
            (lineEnd === -1 || offset < lineEnd) &&
            VALUE_TO_COMMENT_GAP.test(
              text.slice(valueEnd, offset),
            ),
        )
      const reason = unpinnedReason(
        isScalar(node) ? node.value : undefined,
        hasTagComment,
      )

      return reason ? [{ offset: start, reason }] : []
    })

  return [...structuralProblems(document), ...usesProblems]
    .sort((left, right) => left.offset - right.offset)
    .map(
      ({ offset, reason }) =>
        `${name}:${lineOf(text, offset)}: ${reason}`,
    )
}
