# A peer dependent is released only when the new version leaves its peer range

- **Status:** Accepted
- **Date:** 2026-12-01
- **Type:** Release convention
- **Supersedes:** —
- **Superseded by:** —

## Decision

`.changeset/config.json` sets Changesets' `onlyUpdatePeerDependentsWhenOutOfRange` option
(under `___experimentalUnsafeOptions_WILL_CHANGE_IN_PATCH`) to `true`.

A package that lists another Charcuterie package as a peer dependency, such as
`@charcuterie/email-viewer` with `@charcuterie/ui`, is released only when the new version of
that peer falls outside its peer range. Then it gets a major release, as before. A release
that the range already allows, such as `@charcuterie/ui` 4.29.0 for `>=4.28.4`, releases
nothing else and leaves the range as it is.

## Context

Changesets' default gives every peer dependent a major release whenever a peer gets a minor
or major release, even when the peer range still allows the new version. The first release
after `@charcuterie/email-viewer` was added, a `@charcuterie/ui` minor release for
`CatalogPicker`, would have released `@charcuterie/email-viewer` as 1.0.0, with no change in
it except its peer range. Each later `@charcuterie/ui` minor release would have added
another major release.

## Why

- A major version should mean a breaking change in the package itself. Here it meant
  nothing.
- The peer range is the contract. A version the range allows needs no new release of the
  dependent.
- When the range does break, the major release still happens.

## Evidence

- `changeset status --verbose` on `master` at `b1cdf81` with the option: only
  `@charcuterie/ui` 4.29.0. The release pull request #451, made without it, also released
  `@charcuterie/email-viewer` 1.0.0 and changed its peer range to `>=4.29.0`.
- The option is read by `@changesets/assemble-release-plan`, which the pinned
  `@changesets/cli` `^2.31.1` uses. Its name says it can change in a patch release, so a
  Changesets upgrade must check that it still works.
