# @charcuterie/ci

## 0.3.4

### Patch Changes

- bdfde86: The shared Storybook capture now also waits for the pages inside an `<iframe>`. CastKit draws each view in one, at the real size of its panel. The capture looked only at the outer page, whose render was finished and whose `document.fonts` knows nothing about another document, so a busy runner could take the shot while the inner page still showed its fallback font; two calendar shots became a wrong baseline that way. Each inner page now has to finish its own story and then load its own fonts. An inner page that has not done so after 30 s is shot as it is, with a warning that names it. A lazy `<iframe>` that has not begun to load is not waited for.

## 0.3.3

### Patch Changes

- d67c105: `charcuterie-requirements` allows multiple `Examples` tables on a `Scenario Outline` now
  that QuickPickle 1.12 runs every table, and records every `Examples` table in
  `requirements.lock.json`.

## 0.3.2

### Patch Changes

- e0a4465: The shared Storybook capture now waits for a story's play function to end before it takes the shot. It reads Storybook's own record of the story's render and shoots once the phase is `finished` and no play is still running, so a re-render during the play (an args update) cannot end the wait early. Before, a play that waited for data a mock answers inside the page could be shot partway through, because the network wait cannot see an in-page mock and a busy runner outlasts the 400 ms settle; mux-magic's PathValueInput autocomplete story was shot with its list still reading "Loading..." that way. Waiting for `finished` includes Storybook's own `completing` step, so each shot takes about 100 ms longer, and up to 5 s longer while a script-started animation runs. A play still running after 30 s is shot as it is, with a warning that names the story and the phase it was in, and a story that shows Storybook's error display is named as well (a play that throws under Storybook 10's default `throwPlayFunctionExceptions: false` shows none, so it is still shot without a warning); in CI both are `::warning::` annotations. Charcuterie's own docs capture waits the same way. It needs Storybook 10.

## 0.3.1

### Patch Changes

- db9d97a: `drainShots` takes an optional `isRunStoppingError(error)`. A capture error it accepts stops the run, like a page that cannot open, instead of failing one shot. By default, the other workers finish the shot they are on and claim no more, each worker attempts to close its page (waiting at most 10 s), and the run rejects with that error. Every other capture error is still one failed shot. It also takes an optional `onStop(error)`, called once the moment the run stops. A caller can use it to cancel shots still in flight, for example by closing the browser, when one of them may never settle. A shot cancelled that way is recorded as failed, and the run still rejects with the stopping error. Charcuterie's docs capture does this. Charcuterie's own docs capture now drains its shots through `drainShots`, so it opens a fresh page every 25 shots (`VRT_SHOTS_PER_PAGE`) and replaces a crashed page, and a screenshot over the budget still stops its run.
- b080bad: Pin every action in the shared workflows to a full commit SHA, with its tag in a trailing comment, so a Forgejo runner never fetches a tag at job start. A test now fails on an unpinned `uses:` in any `shared-*.yml`.
- 1cc8fe7: The shared Storybook capture now closes each worker's page and opens a fresh one every 25 shots, so a reused Chromium renderer no longer grows for the whole run (on one 922-shot Storybook at four pages, the peak fell from 5.8 GB to 2.9 GB). It also replaces a page that crashed, so one crash fails one shot instead of the rest of that worker's queue. Shot order, names, and failure reporting are unchanged. Set the count with `--shots-per-page`, `VRT_SHOTS_PER_PAGE`, or the shared workflow's `storybookShotsPerPage` input; `0` turns the scheduled replacement off, and a crashed page is still replaced. A page that cannot be opened now stops the other workers after their current shot, and the run fails only once every page is closed; a failure to close the browser no longer hides the error or leaves the static servers running. A live page not confirmed closed within 10 s, or a page that does not open within 30 s, stops the run while shots are still waiting, so pages cannot pile up and a stuck browser cannot hold the job to its timeout.
- 5e29616: The shared VRT workflow no longer puts the private report host on a GitHub pull request or commit status. A new `reportLink` input (`auto`, `report`, or `run`; default `auto`) decides what the comment and the status link. On GitHub every value links the CI run and the comment names the snapshot key, because every fleet repository there is public; on Forgejo, `auto` and `report` keep the report link. An unknown value fails the job before the capture. The job also masks the report and S3 host names in its log in every spelling it may print, and the store-facing steps redact them in any letter case.

## 0.3.0

### Minor Changes

- 5184a63: `charcuterie-requirements` now hashes whole files, found through esbuild's import graph,
  instead of resolving imports by hand and hashing single declarations. The lock moves to
  version 2: files every scenario loads are listed once under `shared`, and each
  requirement lists only the files its step files add. Adding a component no longer marks
  existing requirements as changed. The `packages` config field is gone, because workspace
  packages are followed through `node_modules`. The `quickpickle` hook ban and the glob,
  JSX pragma, and `import()` rules now apply to every loaded file. `which` prints the
  helpers a definition calls and the files its step file loads. A version 1 lock on the base
  branch is still read by `diff`. Run `charcuterie-requirements lock` once to upgrade.

### Patch Changes

- c3f3266: `charcuterie-requirements` skips files git ignores, such as a workspace package's `dist`
  build, so a checkout that ran `pnpm build` no longer reports a stale lock. It rejects
  `new Worker()` without an inline `new URL(…, import.meta.url)` script, unless `Worker` is
  a `?worker` import, and treats a CSS `url()` as an asset whatever its query.
- 2d36814: The requirements checker reports a `package.json` that is valid JSON but not an object, such as `null`, as `malformed-json` instead of crashing. It reports malformed JSON that any `export *` names, even when the name is found first. A local `export { type name }`, or an `export { name }` of an interface or a type alias, no longer hides the runtime value that an `export *` in the same file supplies. The lock missed that value's code before.
- 862735f: `shared-docs-only-changes.yml` and `shared-docs-lint.yml` take an optional `runsOn` input, a JSON list of runner labels. The default stays `["ubuntu-latest"]`, so current callers are unchanged. A repo with its own runner lane can now keep these jobs off the shared runner.
- 32cdc4f: The VRT baseline preflight no longer fails when another branch is stacked on a pull request's branch. The Git plugin then picks the commit where the stacked branch forks off. That commit is on the pull request but not on the base branch. The selector now ignores it and uses the pull request's base, as it does when the plugin finds no branch point.

## 0.2.0

### Minor Changes

- 1711ab0: Add `charcuterie-requirements`, a static checker for Gherkin requirements. It replaces `gherkin-lint`. It parses features with the same parser QuickPickle uses and reads step definitions from TypeScript source without running them. It fails on undefined, ambiguous, unused, and mis-keyworded steps, unused helpers, runner tags such as `@skip` and `@fails`, missing or reused requirement IDs, and a second `Examples` table. Its `requirements.lock.json` records the code behind every requirement, so a weakened assertion is reported as a requirement change. `which` traces a feature line to its definition and every file it reaches.

### Patch Changes

- 3e8238d: The requirements checker now follows a named re-export ahead of an `export *`, ignores
  `export declare`, reports a re-export chain deeper than eight files, rejects a directory
  import whose directory has a `package.json`, and requires each step definition's code to be
  an inline function.
- 41d5384: The requirements checker now hashes a JSON file whose top-level key an `export *` supplies, and falls back to any other non-code file an `export *` names when nothing else supplies the name.
- 1bee054: The requirements checker reports malformed JSON, a workspace `package.json` included, as `malformed-json` instead of crashing. It reads JSON files that start with a byte-order mark, as Vite does. A re-export chain past eight hops that ends in a CSS `export *` now fails as `reexport-too-deep`.

## 0.1.12

### Patch Changes

- 66f9993: Treat the decision topic index as an index, so editing it does not fail decision-record lint.

## 0.1.11

### Patch Changes

- 3c520c6: Bound the shared VRT workflow's tool cache. The job's last step removes Playwright browsers that no installed package needs, and renews the pnpm store once it is 7 days old or over 4 GiB. Playwright's own browser cleanup is turned off for the job, because it ran after `git clean` and deleted the repo's browser, so a capture that installs its own browser downloaded it again on every run.

## 0.1.10

### Patch Changes

- 7df6ba9: Resolve the shared Python and C++ lint's changed files from the original pull-request or push event, so a Forgejo pull request lints its own files instead of nothing, and diff from the merge base so files the base branch added later are not linted.

## 0.1.9

### Patch Changes

- 61a9428: The standalone VRT tools now install glob 14.0.4 and minimatch 11.0.5, which fix GHSA-3g3m-2fjr-6pw4 and GHSA-g3hv-75wg-m249. reg-suit's rimraf previously pulled in glob 10.5.0 and minimatch 9.0.9.

## 0.1.8

### Patch Changes

- 33891c2: Check the pinned pnpm version from the shared VRT tools' directory instead of the caller's checkout. pnpm 12 refuses to run in a project whose `packageManager` names another manager, so every Yarn caller's `vrt` job failed with `ERR_PNPM_OTHER_PM_EXPECTED` before it installed anything.

## 0.1.7

### Patch Changes

- 2d07d8e: Leave a first run's null baseline key out of the reg-suit config. reg-suit's placeholder expansion throws on a `null`, so every new repository's first `vrt` job failed with "Cannot convert undefined or null to object" before comparing anything.

## 0.1.6

### Patch Changes

- 31fb0ef: Keep VRT baselines on the branch a change lands on — a pull request's base branch, else the pushed branch, else the default — so pull requests into a long-lived non-default branch reach the comparison again, and read a first-parent history over 25,600 commits without `spawnSync git ENOBUFS`.

## 0.1.5

### Patch Changes

- 9a916ba: Select a reviewed default-branch predecessor when the Git plugin chooses a merged feature parent, while preserving older default-branch bases and rejecting feature snapshots as baselines.

## 0.1.4

### Patch Changes

- 4630c1e: Compare visual snapshots against the nearest complete published ancestor of the reviewed Git baseline, including across documentation-only merges. Stop before capture on storage or metadata errors instead of silently losing comparison coverage.

## 0.1.3

### Patch Changes

- 1028c86: Resolve reusable-workflow diffs from the original pull-request or push event so documentation changes avoid duplicate full-suite work and lint the complete changed decision range.

## 0.1.2

### Patch Changes

- 060ab4e: Allow only pnpm's global bootstrap scripts and prefer its native executable over legacy Corepack shims in CI and fleet Docker base images.

## 0.1.1

### Patch Changes

- 4320ddd: Install shared visual-regression tools with a frozen pnpm lockfile and retain automatic
  pnpm, Yarn and npm setup for caller repositories during migration.

  Cancel superseded pull-request verification and shared visual-regression runs while
  retaining main/manual publications. Queue the library's main baselines and Docker
  image publications sequentially without replacing pending runs.

## 0.1.0

### Minor Changes

- 80d07dd: Add `@charcuterie/ci` with `charcuterie-docs-lint`, a linter for decision records.

  Every repo keeps a decision paper trail in the shape `AGENTS.md` describes, and it drifted
  because it was followed by hand: measured across agentic's 262 records, 35 header-field
  problems, 19 missing sections, 3 missing titles, and two records never added to the index
  at all — which makes them invisible, because the index is what gets read.

  It lints CHANGED records by default rather than the whole tree. About a fifth of existing
  records predate the header convention, and a gate that failed on them would either be
  switched off or force a rewrite of settled history. `--all` measures the backlog; it does
  not gate.
