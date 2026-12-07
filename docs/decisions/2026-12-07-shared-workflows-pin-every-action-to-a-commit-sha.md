# Shared workflows pin every action to a commit SHA

- **Status:** Accepted
- **Date:** 2026-12-07
- **Type:** CI
- **Supersedes:** —
- **Superseded by:** —

## Decision

Every remote `uses:` in a shared workflow (`.github/workflows/shared-*.yml`) names a full
40-character commit SHA, with the tag it came from in a trailing comment:

```yaml
- uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7
```

An action in the same repository (`./...`) needs no pin. A Docker action needs a `sha256`
digest. `packages/ci/src/actionPins.test.js` enforces the form in `pnpm test`. It parses
the YAML, so a flow mapping or a quoted key cannot hide a `uses`, and text in a `run:` block
is never read as an action. A tag, a branch, a short SHA, a SHA with no tag comment, a YAML
alias, or a merge key fails the test. The tag comment must be a YAML comment holding one
valid Git tag name, directly after the value on its line. A `#` inside a quoted value,
prose, or one comment shared by two pins does not count.

The first pins are the commits the tags named on 2026-12-07. Each one is the same commit on
github.com and on data.forgejo.org, and every tag is lightweight:

| Action | Tag | Commit |
| --- | --- | --- |
| `actions/checkout` | v6 | `d23441a48e516b6c34aea4fa41551a30e30af803` |
| `actions/checkout` | v7 | `3d3c42e5aac5ba805825da76410c181273ba90b1` |
| `actions/setup-node` | v6 | `249970729cb0ef3589644e2896645e5dc5ba9c38` |
| `actions/setup-python` | v6 | `ece7cb06caefa5fff74198d8649806c4678c61a1` |

Callers still import the shared workflows by the moving tag `workflows-v1`
([decision](2026-09-25-shared-visual-regression-lives-in-charcuterie-and-is-imported-by-tag.md)).
The pins reach callers when `workflows-v1` moves to a commit that contains them.

Charcuterie's own workflows (`ci.yml`, `docker-base-image.yml`, `npm-package-deploy.yml`,
and `version-packages.yml`) are not covered. They run only on github.com, where this
failure does not occur, and no caller runs them.

## Context

Forgejo callers run these shared workflows on Forgejo runners. On 2026-11-24 a cancelled job
in one calling repository left a stale Git lock in a runner's action cache, and 17 later runs
failed before their first step. That repository pinned its own actions to commit SHAs the
same day, and its record named the actions inside these shared workflows as the remaining
exposure.

## Why

The Forgejo runner keeps a Git clone of every action in its cache. For a tag it fetches into
that clone at the start of every job. When Forgejo cancels a job during that fetch, the
runner kills Git with `SIGKILL`, Git leaves its `shallow.lock`, and every later job on that
runner that needs the action fails
([forgejo/runner#1792](https://code.forgejo.org/forgejo/runner/issues/1792)). For a full
commit SHA that is already in the clone, the runner does not fetch at all.

A pin also means that a moved tag upstream cannot change what every caller in the fleet runs
without a review here.

The check is a Vitest test in `@charcuterie/ci` rather than a separate workflow, because
`test` is already a required check on `master` and the package already tests the shared
workflow files.

## Evidence

- `git ls-remote https://github.com/actions/<name> refs/tags/<tag> 'refs/tags/<tag>^{}'`
  and the same command against `https://data.forgejo.org/actions/<name>`, run on
  2026-12-07, returned the commits in the table for all four tags, with no `^{}` line. `gh api
  repos/actions/<name>/git/commits/<sha>` resolved each SHA to a commit.
- Forgejo resolves `actions/*` against data.forgejo.org: the cache folder of the 2026-11-24
  lock was the SHA-256 of `https://data.forgejo.org/actions/upload-artifact`.

## Updating a pin

1. Find the commit of the new tag on both hosts:
   `git ls-remote https://github.com/actions/checkout refs/tags/v7 'refs/tags/v7^{}'` and
   `git ls-remote https://data.forgejo.org/actions/checkout refs/tags/v7 'refs/tags/v7^{}'`.
   Name both patterns: an exact pattern does not return the peeled line. For an annotated
   tag, use the line that ends in `^{}`; that is the commit. If the hosts disagree, stop: a shared workflow
   serves both.
2. Replace the SHA and the comment in every shared workflow that uses the action.
3. Merge, then move `workflows-v1` so callers get the change.
