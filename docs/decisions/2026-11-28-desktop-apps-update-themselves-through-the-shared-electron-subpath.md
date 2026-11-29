# Desktop apps update themselves through the shared `@charcuterie/server/electron` subpath

- **Status:** Accepted
- **Date:** 2026-11-28
- **Type:** Shared code
- **Supersedes:** —
- **Superseded by:** —

## Decision

1. **One self-update module serves every Electron app in the fleet.** It is
   `startSelfUpdate`, exported from the new subpath `@charcuterie/server/electron`.
   CastKit's desktop app and Image Viewer both call it from their main process. Neither
   app carries its own copy.
2. **It lives in `@charcuterie/server`, as a subpath, not in a new package.** An Electron
   main process is a Node process, and the package is the fleet's Node kit. The
   package's `hono` and `@hono/node-server` peers become optional, like `mqtt` already
   was, so a desktop app that imports only `./electron` installs no Hono.
3. **It uses Electron's own `autoUpdater` and GitHub, with nothing in between.** The app
   hands in Electron's `app` and `autoUpdater`, so the package has no Electron
   dependency and adds no updater library. A check is one anonymous
   `GET https://api.github.com/repos/<owner>/<repo>/releases`. When a release is newer,
   the module points Squirrel at that release's own download folder on `github.com`.
   No update service such as `update.electronjs.org` sees the request.
4. **A release counts only when its tag has the app's prefix, it is stable, and it
   carries Squirrel's `RELEASES` file.** CastKit tags `desktop-v<version>` and Image
   Viewer tags `v<version>`. Drafts, prereleases, and `-beta` versions are skipped.
5. **Windows installs made by `Setup.exe` update themselves; nothing else does.** macOS
   needs an Apple Developer ID signature, which the apps do not have. Electron has no
   Linux updater; the `.deb` and `.rpm` are updated by hand or by the package manager.
   The Windows `.zip` has no `Update.exe`, so Squirrel cannot update it. In each of these
   cases the module fetches nothing and reports why.
6. **The app chooses when the new version starts.** By default the update runs from the
   next start. An app that runs for days passes `getIsReadyToRestart`, and the module
   restarts into the update the first time that returns true.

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
- `packages/server/src/electron/*.test.ts` cover the schedule, the release choice, the
  request headers, failure and retry, the restart policy, and the four platforms that do
  nothing.
