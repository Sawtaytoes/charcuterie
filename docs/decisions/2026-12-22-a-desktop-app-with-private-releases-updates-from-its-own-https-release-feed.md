# A desktop app with private releases updates from its own HTTPS release feed

- **Status:** Accepted
- **Date:** 2026-12-22
- **Type:** Shared code
- **Supersedes:** [Desktop apps update themselves through the shared `@charcuterie/server/electron` subpath](2026-11-28-desktop-apps-update-themselves-through-the-shared-electron-subpath.md), in part: point 3, "It uses Electron's own `autoUpdater` and GitHub, with nothing in between"
- **Superseded by:** —

## Decision

1. **`startSelfUpdate` reads its releases from GitHub or from a release feed.** An app
   names either `owner` and `repo`, as before, or `appName` and a `releaseFeed`:
   `{ listUrl, downloadBaseUrl }`. Not both; the options' type allows only one, and the
   function throws when it gets both.
2. **A release feed serves the list in GitHub's shape, in one answer.** `listUrl` answers
   with a JSON array of `{ tag_name, draft, prerelease, assets: [{ name }] }`, the shape
   that GitHub, Forgejo, and Gitea all send, so the same `parseGitHubReleases` reads it.
   It is one request with `accept: application/json` and no other header. It is not paged.
3. **A release's files are at `<downloadBaseUrl>/<encoded tag>/<file>`.** One trailing `/`
   on `downloadBaseUrl` is ignored.
4. **Both addresses are `https:`, and carry no credential.** An address that does not
   parse, is not `https:`, holds a user name or password, or has a `#fragment` throws at
   start, and so does a `downloadBaseUrl` with a `?query`, which would swallow the tag and
   file name. The error names the option, not the address, in case the address holds a
   password. The app sends no token, cookie, or header beyond the list's `accept`. A
   redirect from the feed is refused, not followed, because it could leave `https:`.
5. **`appName` does for a feed what `repo` does for GitHub.** It names the update lock's
   pipe and the default download folder, `<temp>/<appName>-self-update`, and it must match
   the same name pattern. A GitHub app keeps using `repo`.
6. **Every other rule is unchanged, and shared.** The tag prefix, stable releases only,
   the required `RELEASES` and `*-full.nupkg`, the Squirrel package id, the size and SHA-1
   check, skipping a broken release, the lock, the first-run wait, and the local folder
   Squirrel reads all run through the same code for both sources. Only the list request
   and the download address differ. The GitHub requests are exactly what they were, and still
   follow redirects, because GitHub sends release files from another host.

The rest of the 2026-11-28 record stands, including its point 3 for an app whose releases
are on GitHub.

## Context

The 2026-11-28 record served two apps whose releases are public on GitHub. A private app
whose releases are not on GitHub keeps them on a self-hosted forge, where a private
release's files need authentication to download. That app could not use
`startSelfUpdate` at all.

## Why

- **A desktop app must not carry a forge token.** A token in an installed app can be read
  by anyone who has the app, and it would open more than the release files. So the app's
  own HTTPS server serves the list and the files without one, and the forge's credential
  stays on that server.
- **GitHub's shape, not a new format.** Forgejo and Gitea already answer their release
  list in GitHub's shape, so a server can pass its forge's list on unchanged, and the
  module's one parser, with its checks of every field, reads both sources.
- **One request, not pages.** The app's own server can send the whole list, so the
  page walk that GitHub needs (and its three-page budget) has no purpose there.
- **The feed keeps every safety property.** The download still has to match the size and
  SHA-1 in `RELEASES`, a release still has to carry the right files and package id, and
  Squirrel still reads only a local folder, so it never learns the server's address.
- **`https:` only, and no credential in the address.** The SHA-1 check trusts
  `RELEASES`, which comes from the same server, so the transport must be authenticated.
  A password in the address would be a credential the app carries, which point 4 of the
  decision rules out.

## Evidence

- `packages/server/src/electron/startSelfUpdate.test.ts`, "from a release feed": the list
  is asked for once, with only `accept: application/json`, and without page parameters,
  even when it holds 40 releases; the files come from `downloadBaseUrl` with the tag
  encoded (`desktop%2Fv1.1.0`) and no headers; a 503 or a body that is not a list leaves
  the updater idle and names the release feed in the log; the lock and the download
  folder are named after `appName`; an `http:` address, a password, a `#fragment`, a
  `?query` on `downloadBaseUrl`, an address that does not parse, a bad `appName`, and a
  GitHub repository given with a feed all throw, and so do a bare trailing `?` or `#`,
  and an `appName` without a feed. A 302 from the feed, for the list or a file, is a
  refused answer.
- Every GitHub test from the 2026-11-28 record passes unchanged, including the exact list
  URL, its headers, and the download URLs.
