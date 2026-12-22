# Desktop apps update themselves through the shared `@charcuterie/server/electron` subpath

- **Status:** Accepted
- **Date:** 2026-11-28
- **Type:** Shared code
- **Supersedes:** —
- **Superseded by:** [A desktop app with private releases updates from its own HTTPS release feed](2026-12-22-a-desktop-app-with-private-releases-updates-from-its-own-https-release-feed.md), in part: point 3, for an app that names a release feed instead of a GitHub repository

## Decision

1. **One self-update module serves every Electron app in the fleet.** It is
   `startSelfUpdate`, exported from the new subpath `@charcuterie/server/electron`.
   CastKit's desktop app and Image Viewer both call it from their main process. Neither
   app carries its own copy.
2. **It lives in `@charcuterie/server`, as a subpath, not in a new package.** An Electron
   main process is a Node process, and the package is the fleet's Node kit. The
   `hono` and `@hono/node-server` peers stay required: making them optional would let an
   npm server consumer upgrade and then fail to load the root entry point. A desktop app
   gets them listed in its lockfile, and none of Hono reaches its bundle.
3. **It uses Electron's own `autoUpdater` and GitHub, with nothing in between.** The app
   hands in Electron's `app` and `autoUpdater`, so the package has no Electron
   dependency and adds no updater library. A check is an anonymous
   `GET https://api.github.com/repos/<owner>/<repo>/releases`, up to three pages, because
   the list is in creation order and a backport can come before a higher version. No update service such as
   `update.electronjs.org` sees the request.
4. **The module downloads the release's files; Squirrel installs from a local folder.**
   The module fetches `RELEASES` and the full package with plain requests, checks the
   package's size and SHA-1 against `RELEASES`, and points Squirrel at the folder. Given a
   web feed, Squirrel would add the app's package id, installed version, and processor
   architecture to its `RELEASES` request; GitHub does not need them, so they are not
   sent.
5. **A release counts only when its tag has the app's prefix, it is stable, and it
   carries `RELEASES` and a `*-full.nupkg`.** CastKit tags `desktop-v<version>` and Image
   Viewer tags `v<version>`. Drafts, prereleases, and `-beta` versions are skipped. A
   release whose files turn out to be wrong is skipped for the session, and the
   next-newest one is tried at once.
6. **Windows installs made by `Setup.exe` update themselves; nothing else does.** macOS
   needs an Apple Developer ID signature, which the apps do not have. Electron has no
   Linux updater; the `.deb` and `.rpm` are updated by hand or by the package manager.
   The Windows `.zip` has no `Update.exe`, so Squirrel cannot update it. In each of these
   cases the module fetches nothing and reports why.
7. **The app chooses when the new version starts.** By default the update runs from the
   next start. An app that runs for days passes `getIsReadyToRestart`, and the module
   restarts into the update the first time that returns true. A failed restart is tried
   again ten minutes later.

## Context

On 2026-11-28 the owner asked: *"Does CastKit not auto-update? I'd like it and
Image-Viewer to auto-update themselves when a new release comes out. ... The same code
would be shared in both."* Neither app had an updater. Both build a Squirrel.Windows
installer with Electron Forge and publish it as a GitHub release. Image Viewer's release
already uploaded the `RELEASES` file and the `.nupkg` that Squirrel reads. CastKit's
release did not.

## Why

- **Electron's built-in updater is the smallest choice.** It is part of Electron, which
  both apps already ship, and it is the Squirrel.Windows client that both Forge
  installers already contain. `electron-updater` (electron-builder) would add a
  dependency and expects its own `latest.yml` metadata, which neither release has.
  `update-electron-app` sends every check through `update.electronjs.org`, a third party.
  That conflicts with the rule that software sends nothing it does not need.
- **The tag prefix is required, not optional.** CastKit's repository also holds the
  server. GitHub's "latest release" is one release per repository, so a feed URL of
  `releases/latest/download` would break the first time the repository published any
  other kind of release.
- **`@charcuterie/server` over a new package.** A new npm package needs the owner for its
  first publish
  ([guardrail 1](2026-08-11-unify-app-shared-logic-into-charcuterie.md)). The fit is
  honest: the subpath is Node code, shares no code with the Hono half, and imports
  nothing the Hono half needs.
- **The local feed is the price of sending nothing extra.** Squirrel's query string is
  not needed to fetch a static file, and the fleet rule is that software sends nothing it
  does not need. Downloading the files ourselves also lets the module check the package
  before Squirrel sees it, and skip a broken release instead of retrying it forever.
- **The restart policy belongs to the app.** Image Viewer is opened and closed, so the
  next start comes soon. CastKit runs in the notification area for weeks, so it has to
  restart itself, but only when nobody is using the computer.

## Evidence

- Owner request, 2026-11-28, relayed from the daily chat-cleanup chat.
- `gh release view v2.16.0 -R Sawtaytoes/image-viewer` lists `RELEASES` and
  `image_viewer-2.16.0-full.nupkg`; `desktop-v0.4.1` in `Sawtaytoes/castkit` lists
  neither.
- `curl -L "https://github.com/Sawtaytoes/image-viewer/releases/download/v2.16.0/RELEASES?id=image_viewer&localVersion=2.15.2&arch=amd64"`
  returned 200 and the `RELEASES` line, so GitHub serves Squirrel's request with its
  query string.
- `packages/server/src/electron/*.test.ts` cover the schedule, the first-run wait, the
  release choice and pagination, the request URLs and headers, the downloaded feed and
  its hash check, skipping a broken release, failure and retry, the restart policy and
  its retry, listener cleanup on `stop`, and the four platforms that do nothing.
- Independent review (Codex, GPT-6.2 Sol) of `1ad299c` found the Squirrel query string,
  the optional-peer break, index-only releases, a stuck restart, pagination, and two
  lifecycle gaps. Each is resolved as above.
- The second round, of `b24973b`, found that an ineligible release on page one stopped the
  page walk, that a process ending mid-download left a package in the temporary folder,
  that two Image Viewer processes could each download a version one had installed, that
  any Squirrel package id was accepted, and that a throwing readiness test retried every
  minute. Now the walk stops only at the newest eligible release, folders older than a
  day are removed at start, a version already in an `app-<version>` folder is not
  downloaded again, an app can name its Squirrel package id, and a throwing test waits
  ten minutes. It also confirmed, from Electron 42 to 44 and Squirrel `2.0.1+eef37460ae`
  source, that Squirrel accepts a local folder feed and a `RELEASES` file without a
  byte-order mark.
- The third round, of `e443bf7`, found that a leftover `app-<version>` folder from a cut-off
  install read as installed, that a backport on page one could hide a higher version on
  page two, and that two processes could download at once. Now a version counts as
  installed only when Squirrel's `packages/RELEASES` lists it and its folder holds the
  executable, every page up to three is read, and one process at a time holds an update
  lock.
- The fourth round, of `a992b7f`, found that two processes taking over the same stale lock
  could both end up downloading, because the second removed the first one's new lock.
  Now the right to remove a stale lock is claimed with its own exclusive create, named
  after that exact lock, and the lock is removed only if it is still the one judged
  stale (`updateLock.ts`; a test runs eight contenders 25 times).
- The fifth round, of `443577e`, showed that no file lock is safe: a fresh lock can be read
  empty before its owner writes it, and cleaning up an abandoned takeover marker can
  delete a replacement. It also found that releasing the lock between a broken release
  and its fallback let the same check lose its own lock. The lock is now a Windows named
  pipe, which only one process can create and which the system removes when its process
  ends, so nothing is ever judged stale; and the lock is held across fallbacks.
- The sixth round, of `e150e00`, found that a check whose fallback release was already
  installed kept the lock until the app quit, and that the pipe name followed the `TEMP`
  folder, so two processes with different `TEMP` folders took different locks. Now every
  ending of a check except a Squirrel install in progress frees the lock, a failed Squirrel
  hand-off frees it too, and the pipe name is the hash of the install folder. The round
  also noted that other local accounts can open the pipe; that is accepted, because they
  can learn only that an update is running.
- The seventh round, of `a533165`, found that an app calling `stop` from Electron's
  `checking-for-update` event, which fires during the hand-off, freed the lock while
  Squirrel was still installing. Now the lock is held exactly while a Squirrel feed is
  active, whatever the public state says, and a failed hand-off after such a `stop`
  finishes the stop.
- The eighth round, of `1a4f80c`, found that Electron's Windows `checkForUpdates` is
  async. If a `checking-for-update` listener throws, its promise rejects, no Squirrel event
  follows, and the lock, feed folder, and listeners stayed until the app quit. Now a
  rejected hand-off ends the install the same way a Squirrel error does.
