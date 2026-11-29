---
"@charcuterie/server": minor
---

Add `@charcuterie/server/electron` with `startSelfUpdate`: an Electron desktop app installed by its Squirrel `Setup.exe` updates itself from its own GitHub releases. It reads the release list anonymously, downloads and hash-checks the release's `RELEASES` and full package, and points Electron's built-in `autoUpdater` at the local folder, so no update service sits in between and Squirrel sends nothing of its own.
