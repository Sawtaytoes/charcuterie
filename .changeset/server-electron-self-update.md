---
"@charcuterie/server": minor
---

Add `@charcuterie/server/electron` with `startSelfUpdate`: an Electron desktop app installed by its Squirrel `Setup.exe` updates itself from its own GitHub releases. It uses Electron's built-in `autoUpdater` and one anonymous GitHub API request per check, with no update service in between. `hono` and `@hono/node-server` are now optional peers, so a desktop app that imports only this subpath installs no Hono.
