---
"@charcuterie/server": minor
---

`startSelfUpdate` from `@charcuterie/server/electron` can now update an app whose releases
are private. Instead of `owner` and `repo`, pass `appName` and a `releaseFeed`:
`{ listUrl, downloadBaseUrl }`, two `https:` addresses on the app's own server. `listUrl`
answers with the whole release list in GitHub's JSON shape, in one request.
A release's files are fetched from `<downloadBaseUrl>/<tag>/<file>`. The app sends no
credential, and every existing check still applies: the tag prefix, stable releases only,
the required files, the package id, the size and SHA-1 check, the update lock, and the
local folder Squirrel reads. A redirect from the feed is refused. The new `ReleaseFeed`,
`SelfUpdateSource`, and `SelfUpdateCommonOptions` types are exported, and
`SelfUpdateOptions` is now a union of the two sources. A refused download now
reads "The server answered 404 ..." instead of "GitHub answered 404 ...".
