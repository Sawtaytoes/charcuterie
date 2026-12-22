# @charcuterie/server

## 0.11.0

### Minor Changes

- 388bf9e: `startSelfUpdate` from `@charcuterie/server/electron` can now update an app whose releases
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

## 0.10.0

### Minor Changes

- e20ea5e: Add `@charcuterie/server/electron` with `startSelfUpdate`: an Electron desktop app installed by its Squirrel `Setup.exe` updates itself from its own GitHub releases. It reads the release list anonymously, downloads and hash-checks the release's `RELEASES` and full package, and points Electron's built-in `autoUpdater` at the local folder, so no update service sits in between and Squirrel sends nothing of its own.

## 0.9.0

### Minor Changes

- 2cc835d: Add `@charcuterie/server/paths`, a framework-free entry with `getIsShellPath`, `getIsServerPath`, and the cache-policy helpers. `getIsShellPath({ pathname, serverPathPrefixes, immutablePathPrefixes })` is the rule `createStaticHandler` applies to a GET or HEAD miss, so a plain `node:http` server can share the SPA fallback without loading Hono. `createStaticHandler` now uses it, with no change in behavior. The main entry also exports `getIsShellPath`.

### Patch Changes

- 65e2665: A miss under `immutablePathPrefixes` never gets the SPA shell, with or without `serverPathPrefixes`. Before, without `serverPathPrefixes`, an extensionless miss such as `/assets/gone` or `/manage/assets/` got the shell, and because the cache bucket follows the request path, that HTML went out `public, max-age=31536000, immutable`. It is now a 404 that falls through to the app, like a missing hashed file. `getIsShellPath` applies the same rule.

## 0.8.0

### Minor Changes

- 4f403b8: `createMqttService` sets `<base>/status` back after a reconnect. The broker replaced the
  retained status with the last will, `{ online: false }`, when the connection dropped, and
  nothing published it again, so Home Assistant showed the app offline until it restarted. On
  every reconnect the service now republishes the last retained status the app published, or
  `{ online: true }`. A status published while the client was disconnected is kept and
  published on the reconnect. The new `reconnectPeriodMs` option sets the wait between
  attempts (default 5000).
- 4f403b8: `@charcuterie/server` no longer names Vite as a dependency of any kind. `vite` was an
  optional peer for the `/vite` entry point, and pnpm links an optional peer to the
  workspace's own Vite and records it in the lockfile, so a `pnpm install --prod` of an app's
  server installed Vite, Rolldown, and their native binaries, about 20 to 30 MB the server
  never loads. `precompressAssets()` now returns its own `PrecompressAssetsPlugin` type, which
  the app's `vite.config.ts` still checks against Vite's `Plugin`. The import path and the
  plugin are unchanged, so an app's dev server and build need no change. After the upgrade, an
  app can delete any Dockerfile step that removed Vite from the runtime image by hand.
- 4f403b8: `createStaticHandler` serves only `GET` and `HEAD`. Any other method falls through to the
  app, so a `POST` to a real file or a client route reaches the app's own route, 404, or 405
  instead of a `200` with the file or the shell. `@hono/node-server` 1.x answered every method
  with the file. `createDeploymentHandler` does the same for its two endpoints.

  The handler now sets `Cache-Control` only on the response it serves. Before, a miss carried
  the header into the app's next handler, so the app's 404 for a missing `/assets/*.js` went
  out as `public, max-age=31536000, immutable`. A miss now leaves the app's own headers alone.

## 0.7.1

### Patch Changes

- 6d07213: A HEAD request to the deployment SSE endpoint now gets the stream's headers and no body, and starts no heartbeat. Before, Hono ran the GET handler for HEAD and discarded the stream unread, so each HEAD request left a 15-second timer running for the life of the process. The heartbeat also stops if the stream closes without a cancel.

## 0.7.0

### Minor Changes

- 7e51085: Add `serverPathPrefixes` to `createStaticHandler`. When it is set, the SPA fallback serves the shell for every GET or HEAD miss outside those prefixes and outside `immutablePathPrefixes`, even a path with an extension, so a client route such as `/docs/README.md` survives a reload. A miss under a server prefix falls through to the app's 404, and a missing hashed asset stays a 404. This replaces the second, hand-written shell handler in Folio, Foyer, and Plinth. `getIsServerPath` exports the same segment-boundary test.

## 0.6.0

### Minor Changes

- 638c4a6: Add `createWriteGuard` and `createBodyLimit`. The guard refuses cross-site writes: it checks `Host` against an allowlist (an empty list refuses writes), requires a same-origin `Origin` and `Sec-Fetch-Site` on writes, and refuses `text/plain` and other non-JSON bodies unless the app's client header is present. `createBodyLimit` wraps `hono/body-limit` with a JSON `413`, so a route never reads more than its limit.

## 0.5.1

### Patch Changes

- 6b52de5: Let static handlers initialise before their Vite output exists. Deployment marker routes now fall through until `index.html` is available.

## 0.5.0

### Minor Changes

- 5c044d2: Detect replaced static-SPA deployments with no-cache build markers and an SSE reconnect signal. `useDeploymentUpdate` exposes a safe user-controlled reload action.

## 0.4.0

### Minor Changes

- 1ebe28f: Add `@charcuterie/server/http` — outbound HTTP cache policy and a politeness throttle,
  over a read/write pair the caller supplies.

  Five owned apps fetch third-party HTTP and cache the responses, and no two of them share a
  substrate. So the library takes the **policy** and never the store: `createHttpCache` reads
  and writes through two functions the app provides, which may be synchronous.

  - `resolveCacheDecision` — a pure function. `"use"` (no request, the only outcome that
    saves a rate-limit budget), `"revalidate"`, or `"fetch"`.
  - Lifetime is `"immutable" | "none" | number`, set per call site.
  - `createThrottle` — `minIntervalMs`, `maxConcurrent`, `maxPerWindow` + `windowMs`, and a
    provider-wide `cooldownMs`. `run` queues for a slot; `tryRun` returns `null` instead, for
    a caller on a poll loop. A slot is claimed before the task starts, so concurrent callers
    are spaced like sequential ones.
  - Conditional revalidation, negative caching (`missLifetime`), stale-while-revalidate,
    single flight, and store errors that degrade to a miss rather than throwing.

  ⚠️ A 304 saves the transfer and **not** the budget. Measured against the live GitHub API:
  `x-ratelimit-remaining` falls on every conditional request. GitHub's documented exemption
  is for the _primary_ limit, and the unauthenticated per-address limit is not that limit.

## 0.3.0

### Minor Changes

- 439b0f8: Add `@charcuterie/server/mqtt` — Node cmd/resp over the house broker.

  `createMqttService({ base, host })` subscribes `<base>/cmd/+` and replies on
  `<base>/resp/<action>`. Command and response publishes are never retained; a
  second command for an action that is already running is rejected with
  `{ ok: false, reason: "already-running" }`. `mqtt` is an optional peer, so a
  static-only app never resolves it.

  Not a new package (those need a manual first publish) and not
  `@charcuterie/streams` (browser, push-only).

## 0.2.0

### Minor Changes

- 6d299c7: Add `rewriteRequestPath` to `createStaticHandler`, for a mount whose URL prefix is not a
  real directory under `rootDir`.

  `board-games` serves `/images/*` out of `$BOARD_GAMES_IMAGES`, which is nowhere near its
  web root, so the prefix has to come off before the lookup:

  ```ts
  app.use(
    "/images/*",
    createStaticHandler({
      immutablePathPrefixes: ["/images/"],
      rewriteRequestPath: (path) => path.replace(/^\/images/, ""),
      rootDir: imagesDirectory(),
    })
  );
  ```

  The cache bucket is still decided on the **request** path rather than the rewritten one,
  so `immutablePathPrefixes` keeps naming URLs as a caller sees them — rewriting is about
  where bytes live on disk, caching is about what the browser was promised. The SPA fallback
  is deliberately not rewritten: `serveStatic` ignores `rewriteRequestPath` whenever `path`
  is set, so the shell always resolves against `rootDir` and a rewrite cannot misdirect it.

  Came out of the consumer rather than the plan — the migration doctrine working as
  intended.

## 0.1.0

### Minor Changes

- fab6756: Add `@charcuterie/server` — the fleet's Hono static-asset handler, plus the Vite plugin
  that feeds it.

  An audit of the six apps serving a Vite SPA from Hono found that **none of them compressed
  anything**, and that four hand-rolled the same twenty lines with four different sets of
  omissions. Mux-Magic was the worst case: a 1.02 MB bundle (290 kB gzipped) served
  uncompressed under `Cache-Control: no-cache, no-store, must-revalidate` — on a
  content-hashed filename, so every reload re-downloaded 1.2 MB that could have been 318 kB
  and could have been cached for a year.

  - `createStaticHandler({ rootDir })` — negotiated `.br`/`.zst`/`.gz`, `immutable` for
    `/assets/*` and `no-cache` for everything else, `ETag`/304 on the revalidating bucket
    only, streaming, `Range`, MIME, traversal defence, and a missing `.js` that 404s instead
    of returning the SPA shell.
  - `precompressAssets()` from `@charcuterie/server/vite` — writes the compressed siblings at
    build time at Brotli quality 11, since the bytes are identical for every visitor and
    change only when the build does.

  Adopting the two halves in either order is safe: with no siblings on disk the handler
  serves the originals.

  Found while writing this, and worth knowing wherever `serveStatic` is used directly:
  **`serveStatic`'s `onFound` cannot set response headers.** It runs after the Response is
  built, so its headers are silently dropped — which is why `board-games`' `immutable` on
  `/images/*` has never reached a browser. Verified against `@hono/node-server` 2.1.0. Set
  headers in a middleware before `serveStatic` instead, which is what `createStaticHandler`
  does.
