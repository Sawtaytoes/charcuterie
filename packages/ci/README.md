# `@charcuterie/ci`

CI checks shared across the fleet, and the home for **lint configuration that no repo can
install**.

Four things live here:

1. `charcuterie-docs-lint` — a linter for decision records, so `docs/decisions/` follows the
   same template in every repo.
2. `configs/ruff.toml` and `configs/clang-format.yml` — the fleet's shared Python and C++
   configuration, read by `shared-native-lint.yml`.
3. `charcuterie-requirements` — the static checker for Gherkin requirements. See
   [Gherkin requirements](#gherkin-requirements--charcuterie-requirements) below.
4. `src/vrt/` — the visual-regression tools `shared-vrt.yml` runs: a Storybook capture, the
   reg-suit config writer, and the status reporter. See
   [Visual regression](#visual-regression--shared-vrtyml) below.

## Why the Python and C++ configs are HERE and not in their own packages

Every JavaScript config in this repo is a package a consumer installs:
`@charcuterie/eslint-config`, `@charcuterie/biome-config`, `@charcuterie/tsconfig`. That
works because the consumer is a Node project with a `package.json`.

**Python and C++ have no such path.** `castkit`'s `device-client/` is plain Python on a
Raspberry Pi with no `package.json` anywhere near it, and its ESPHome components are C++
compiled by `esphome`. Neither can `pnpm add` anything. A config for them has to arrive by
**checkout**, which is exactly how `docsLint.js` already arrives — so `ci` is the package
that already solves this problem, and a second unpublished package would only add a name.

Two consequences worth stating, because they are the traps:

- **A repo does not copy these files.** A copy drifts, which is the whole reason the ESLint
  and Biome configs are adopted rather than composed. A genuine repo-local need is a
  `[tool.ruff]` table in that repo's own `pyproject.toml` holding only the delta.
- **`clang-format.yml` is deliberately not named `.clang-format`.** `clang-format` walks up
  from each input file looking for a `.clang-format`, so a real one here would silently
  capture any C++ that ever appeared beside it. The workflow passes it with
  `--style=file:<path>`, which takes any name.

## Why

Every repo keeps a decision paper trail, and the shape is written down in `AGENTS.md`:
one decision per file named `YYYY-MM-DD-<kebab-slug>.md`, an ADR-lite header, then
`## Decision` / `## Context` / `## Why` / `## Evidence`.

It was followed by hand, so it drifted. Measured across agentic's 262 records on
2026-09-08: **35 header-field problems, 19 missing sections, 3 missing titles**, and two
records that had never been added to the index at all — which makes them invisible, since
the index is what gets read. Both were hard constraints.

## It is NOT published to npm, on purpose

Every other `@charcuterie/*` package is published by `npm-package-deploy.yml` over OIDC
trusted publishing. That works only for a package npm already knows about: you cannot
configure a trusted publisher for a name that does not exist yet, so a **first** publish
means a hand-published automation token plus a web-UI step
(`packages/server/SEEDING.md`). Forget the web-UI step and the release job fails for the
whole fleet at the next version bump.

`shared-docs-lint.yml` sidesteps all of it by checking this repo out and running
`src/cli/docsLint.js` directly. The linter needs nothing but Node's standard library, so
there is no install, no lockfile and no build. It also removes a version-skew axis: the
ref in the caller's `uses:` and the linter it runs are the same commit.

So `ci` is deliberately absent from the deploy loop's package list. If a consumer outside
CI ever wants it on npm, follow `packages/server/SEEDING.md` and add `ci` to that list —
last, because it will be unseeded.

## Usage

```sh
charcuterie-docs-lint                    # only records changed vs origin/HEAD (CI default)
charcuterie-docs-lint --base main        # changed vs an explicit ref
charcuterie-docs-lint --all              # every record — a migration aid, not a gate
charcuterie-docs-lint path/to/record.md  # exactly these files
```

In CI it is not installed at all. `shared-docs-lint.yml` checks this repo out and runs the
file, because the package is not published (see above):

```yaml
- run: node .charcuterie-lint/packages/ci/src/cli/docsLint.js --base "${{ github.event.pull_request.base.sha }}"
```

### Which runner the docs workflows use

`shared-docs-only-changes.yml` (job `detect`) and `shared-docs-lint.yml` (job
`decisionRecords`) run on `ubuntu-latest` unless the caller passes `runsOn`, a JSON list of
runner labels. A repo that has its own runner lane passes that lane, so its short docs jobs
do not land on the shared runner:

```yaml
changes:
  uses: sawtaytoes/charcuterie/.github/workflows/shared-docs-only-changes.yml@workflows-v1
  with:
    runsOn: '["pulsen-boot"]'
docs:
  uses: sawtaytoes/charcuterie/.github/workflows/shared-docs-lint.yml@workflows-v1
  with:
    charcuterieRepository: sawtaytoes/charcuterie
    runsOn: '["pulsen-boot"]'
```

The lane must have Git and Node, because both jobs run shell and `actions/checkout`.

## ⚠️ Lint changed files, not the whole tree

That is why the no-argument mode is the changed-files mode. Roughly a fifth of existing
records predate the header convention. A gate that failed on them would either be switched
off or force a rewrite of settled history — and a decision record is explicitly **not**
supposed to be edited after the fact; it is superseded instead.

`--all` exists to measure the backlog, not to gate on it.

## Rules

| Rule | What it catches |
| --- | --- |
| `file-name` | Not `YYYY-MM-DD-<kebab-slug>.md`. The date is how the index sorts; the slug is what gets grepped. |
| `title` | No `# ` title on the first line. It is what the index links to. |
| `header-field` | A missing `Status` / `Date` / `Type` / `Supersedes` / `Superseded by`. |
| `date-mismatch` | The header date disagrees with the file name. |
| `section` | A missing `## Decision` / `## Context` / `## Why` / `## Evidence`. |
| `not-indexed` | The record is absent from `docs/decisions/README.md`. |

Both header styles are accepted — `- **Status:** Accepted` and the early bare
`Status: Accepted` — because the point is that the field is findable, not that it is bold.

## Gherkin requirements — `charcuterie-requirements`

A checker for a directory of QuickPickle `.feature` files and the TypeScript that binds
their steps. It reads both without running them: features through `@cucumber/gherkin`,
the parser QuickPickle uses, and steps through the TypeScript parser. It needs no browser
and finishes in about a second.

```sh
charcuterie-requirements check --root packages/docs/requirements
charcuterie-requirements which button.feature:41 --root …   # definition, the helpers it calls, the files it loads
charcuterie-requirements lock --root …                      # after an intended change
charcuterie-requirements lock --retire REQ-UI-5 --reason "…" --root …
charcuterie-requirements diff --base origin/master --summary --root …
```

The root must hold `requirements.config.json`; the checker refuses to run without one. It
sets `idPrefix`, the source and helper globs, `stepModule`, `stepFiles` (which must equal
the `import.meta.glob` in `entry`), `runtime` (files every scenario passes through, hashed
whole; a literal path may point outside the root), `subjects` (the code under test, never
hashed; `!` excludes), `allowedTags`, and `command` (how messages name the CLI). It also
holds the generated `requirements.lock.json`. The lock lists each requirement's steps,
tags, and every file they load, found through esbuild's import graph, so a weakened
helper is reported as a changed requirement. Files every scenario loads are listed once,
under `shared`. `diff` exits non-zero when a requirement or a retirement entry from the base
commit is gone, or a retired ID returns. It reads the base lock through the base commit's own config and
rejects a lock in the wrong shape. The lock is a static tripwire, not a proof: it hashes
files without running them. Steps must be literal
Cucumber expressions registered through the repo's own `stepModule` wrapper, because a
pattern built at runtime cannot be traced. The full rule list and the reasons are in
Charcuterie's [`docs/gherkin-requirements.md`](../../docs/gherkin-requirements.md).

**The fleet does not use `gherkin-lint`.** Version 4.2.4, released in December 2023, uses
the Gherkin 9 parser, and 23 of its 31 rules skip scenarios inside a `Rule` block,
including `required-tags`.

## Python and C++ — `shared-native-lint.yml`

Until 2026-09-14 no linter in the fleet read a `.py` or a `.cpp`. ESLint and Biome cover
every `.ts`/`.tsx`, `charcuterie-docs-lint` covers `docs/decisions/`, and those two
languages had nothing.

A repo imports the workflow:

```yaml
# GitHub
nativeLint:
  uses: Sawtaytoes/charcuterie/.github/workflows/shared-native-lint.yml@workflows-v1

# Forgejo — the mirror, twice, for the same reason as the docs lint
nativeLint:
  uses: sawtaytoes/charcuterie/.github/workflows/shared-native-lint.yml@workflows-v1
  with:
    charcuterieRepository: sawtaytoes/charcuterie
    pythonExclude: >-
      device-client/esphome/components/it8951e
      device-client/esphome/components/m5paper
    cppExclude: >-
      device-client/esphome/components/it8951e
      device-client/esphome/components/m5paper
```

| Job | Runs |
| --- | --- |
| `pythonLint` | `ruff check` and `ruff format --check` over the changed `.py`/`.pyi`. |
| `cppLint` | `clang-format --dry-run -Werror` over the changed `.c`/`.cpp`/`.h`/`.hpp`. |

Either job is a no-op when the diff touches none of its files, so a TypeScript-only pull
request costs a checkout and nothing else.

### ⚠️ It reads the diff, not the tree

Same rule as the docs lint, with more force. `agentic` holds 765 `.py` files and
`external/` holds 7780, none of them ever linted. A gate that failed on all of them at once
would be switched off inside a week. A pull request is answerable for the files it touched.

It fails safe by linting **nothing** when it cannot work out a base commit.

### ⚠️ Vendored code must be excluded — and it is not only C++

`castkit`'s `it8951e/` and `m5paper/` components are copied from `ilia-ae/m5paper_esphome`
and patched, and its `PATCHES.md` states every patch as a diff against that upstream.
Running a formatter over them would rewrite every line, destroy that diff, and turn the next
upstream pull into a conflict in every file.

**An ESPHome component is C++ AND Python.** Those two directories hold `display.py` and
`__init__.py` beside the `.cpp` and `.h`, so a consumer usually passes the same prefixes to
`pythonExclude` and `cppExclude` both. This was found by running the gate for real: the
first ruff pass over castkit reformatted both vendored Python files and the diff had to be
reverted.

Only `castkit_display/` is ours — 260 lines. The C++ gate has very little to do today. It
exists so that the next component lands formatted instead of being reformatted later.

### Known gap

Neither tool enforces the `is`/`has` boolean prefix. ESLint does it on the JavaScript side
through `@typescript-eslint/naming-convention`; ruff has no equivalent rule and clang-format
only formats. The rule still binds — it is just not machine-checked in these two languages.

## Visual regression — `shared-vrt.yml`

Every owned app's visual regression runs through one reusable workflow
([decision](../../docs/decisions/2026-09-25-shared-visual-regression-lives-in-charcuterie-and-is-imported-by-tag.md)).
The repo produces PNG shots into ONE directory, `$VRT_ACTUAL_DIR` (default `.vrt-actual`);
reg-suit compares it against the baseline in the repo's own bucket, publishes the report,
and the verdict comes back as a commit status plus one pull-request comment.

```yaml
# GitHub
vrt:
  needs: [changes]
  if: needs.changes.outputs.isDocsOnly != 'true'
  permissions: { contents: read, statuses: write, pull-requests: write }
  uses: Sawtaytoes/charcuterie/.github/workflows/shared-vrt.yml@workflows-v1
  with:
    buildCommand: pnpm build-storybook
    storybookStaticDirs: storybook-static
  secrets: inherit

# Forgejo — the mirror twice, and the runner label is plain `vrt`
vrt:
  needs: [changes]
  if: needs.changes.outputs.isDocsOnly != 'true'
  uses: sawtaytoes/charcuterie/.github/workflows/shared-vrt.yml@workflows-v1
  with:
    charcuterieRepository: sawtaytoes/charcuterie
    runsOn: '["vrt"]'
    buildCommand: pnpm build-storybook
    storybookStaticDirs: storybook-static
  secrets: inherit
```

### Inputs

| Input | Default | Is |
| --- | --- | --- |
| `runsOn` | `'["self-hosted","vrt"]'` | JSON list of runner labels. Forgejo: `'["vrt"]'`. |
| `setupCommand` | `auto` | Detects pnpm, Yarn or npm from the repo manifest/lockfile and installs frozen dependencies. A caller may override the command. |
| `buildCommand` | — | Builds what the capture needs, e.g. the Storybook(s). |
| `storybookStaticDirs` | — | Built Storybooks, one per line, `prefix=path`. The prefix is a subfolder of the shots. One Storybook may be a bare `path`, which writes at the top level. |
| `storybookSchemeGlobal` | — | The Storybook global selecting a color scheme (Charcuterie: `scheme`). Empty shoots one pass with no suffix. |
| `storybookSchemes` | — | Values of that global, e.g. `dark,light`. |
| `storybookSchemeAttribute` | — | An `<html>` attribute the preview sets once the scheme lands (Charcuterie: `data-scheme`); waited for. |
| `storybookViewport` | `1280x800` | Page size. |
| `storybookConcurrency` | `4` | Parallel pages. |
| `storybookShotsPerPage` | `25` | Shots a page takes before it is closed and a fresh one opened. Chromium in a container cannot see the memory limit, so a reused renderer keeps growing: on mux-magic's 922 shots at four pages, the peak was 5.83 GB with one page all run and 2.91 GB at `25`, in the same time. Pass it as a string, for example `"0"`, which turns off the scheduled replacement only: a crashed page is still replaced. The numbers are one Storybook's; a heavier one may want a lower value. |
| `storybookInclude` / `storybookExclude` | — | Story-id substrings or `*` globs. |
| `captureCommand` | — | The repo's own capture. Gets `VRT_ACTUAL_DIR` (absolute) and writes PNGs there. |
| `actualDir` | `.vrt-actual` | Where the shots go, relative to the repo root. |
| `thresholdRate` | `0.02` | Share of a shot's pixels, 0 to 1, that may differ before it counts as changed. The default absorbs browser rendering jitter. A capture that is byte-identical from run to run should pass `0`: one theme color changed in a game menu moved 0.1% and 0.4% of the pixels of two shots, and both passed at `0.02`. |
| `statusContext` | `vrt` | Commit-status context of the verdict. |
| `reportLink` | `auto` | What the comment and the commit status link. `report` links the reg-suit report, whose host is private. `run` links the CI run and names the snapshot key. On GitHub every value gives `run`, because every fleet repository there is public. On Forgejo, `auto` and `report` link the report ([decision](../../docs/decisions/2026-12-07-a-public-repository-links-the-vrt-run-not-the-private-report.md)). |
| `timeoutMinutes` | `60` | Job timeout. |
| `charcuterieRepository` | `Sawtaytoes/charcuterie` | Where the tools come from. **A Forgejo caller sets `sawtaytoes/charcuterie`.** |
| `charcuterieRef` | `workflows-v1` | Keep it equal to the ref in `uses:`. |

Secrets, passed with `secrets: inherit`: `GARAGE_S3_ACCESS_KEY`, `GARAGE_S3_SECRET_KEY`,
`VRT_S3_BUCKET`, `VRT_S3_ENDPOINT`, `VRT_S3_REGION`, `VRT_S3_PUBLIC_URL`,
`VRT_REPORT_BASE_URL`, and the optional `VRT_STATUS_TOKEN`. The automatic job token already
posts the status and the comment on GitHub and on Forgejo 16, so `VRT_STATUS_TOKEN` is only
an override.

A repo commits **no** `.regconfig.json` and installs **none** of the VRT tools. It should
ignore `.vrt-actual`, `.reg` and `.regconfig.json`.

### Shot names

`<story id>__<scheme>.png`, or `<story id>.png` with no scheme global, inside `<prefix>/`
when the Storybook has one. With no prefix this is byte-for-byte the naming of
`packages/docs/scripts/vrtCapture.mjs`. A `captureCommand` chooses its own names; keep them
stable, since a renamed file is a deleted shot plus a new one.

### When the shot is taken

The capture shoots a story once its root has children, its play function is over, its fonts
have loaded, the network is idle, and 400 ms have passed. "Over" is read from Storybook's own
record of the story, `__STORYBOOK_PREVIEW__.currentRender`: its `phase` is `finished`, and no
play is still running (`disableKeyListeners` is false, or a play that rethrew left Storybook's
error display up). The second check matters when a story's args change during its play:
Storybook then re-renders without the play, and that render reaches `finished` while the play
still runs. Without this wait, a play that waits for data a mock answers inside the page was
shot partway through: the network wait cannot see an in-page mock, and a busy runner outlasts
the 400 ms.

- `finished` comes after Storybook's own `completing` step, so every shot waits at least about
  100 ms more than before, and up to 5 s while a script-started animation (`element.animate`)
  runs; the freeze CSS stops only CSS animations and transitions.
- A play still running after 30 s is shot as it is, with a warning that names the story and the
  phase it was in. A story that shows Storybook's error display is named too. In CI both are
  `::warning::` annotations. A play that throws under Storybook 10's default
  (`throwPlayFunctionExceptions: false`) is only logged by Storybook; it shows no error display,
  so the capture shoots its last state without a warning, as it did before.
- It needs Storybook 10. A Storybook that never reports `finished` waits out the 30 s on every
  shot (`src/vrt/storyRenderPhase.js`).

The capture waits for a page inside the story, too. A story that draws in an `<iframe>`
(CastKit shows each view at the real size of its panel that way) has another document in there,
with its own story and its own fonts, and the outer page knows about neither. The capture waits
until the inner story is over, and then for its fonts.

- An inner page that is not ready after 30 s is shot as it is, with a warning that names it. A
  lazy `<iframe>` that has not begun to load is not waited for.

### Running it locally

Newer revisions of a pull request cancel superseded shared VRT runs. Main and
manual runs remain independent; keep each caller's main-baseline serialization
policy. Caller concurrency groups must use a different prefix from
`charcuterie-shared-vrt-` so the called workflow cannot cancel its parent.

From the consumer repo, with a checkout of Charcuterie at `$CHARCUTERIE`:

```sh
pnpm --dir "$CHARCUTERIE/packages/ci/src/vrt" install --frozen-lockfile --store-dir "$HOME/.cache/pnpm/store"
pnpm build-storybook
node "$CHARCUTERIE/packages/ci/src/vrt/storybookCapture.js" storybook-static --clean
ls .vrt-actual
```

The capture needs the Chromium revision of its pinned Playwright. When
`PLAYWRIGHT_BROWSERS_PATH` does not hold it, install it somewhere you own:
`PLAYWRIGHT_BROWSERS_PATH=/tmp/pw-browsers-<repo> node "$CHARCUTERIE/packages/ci/src/vrt/node_modules/playwright/cli.js" install chromium`.

### Published baseline selection

Before installing, building or capturing the caller, the shared workflow checks
the authenticated snapshot store. Charcuterie's native VRT job uses the same
selector after installing its existing docs dependencies and before building or
capturing Storybook; it needs no second standalone tools install. The pinned Git
plugin still selects the Git base and actual key. When a clone containing only
default-branch refs gives the plugin no branch intersection, the selector uses the
reviewed PR base, default-branch push predecessor, or default-branch parent. A
nonnull original base on the default branch’s first-parent history is preserved,
including an older release base. After a normal merge, the plugin can instead
select the merged feature parent. That original key must first be an ancestor of
both the default branch and the actual commit; otherwise preflight fails. For
that merged side-branch key only, selection derives a reviewed predecessor from
the event or Git history and revalidates its first-parent membership and ancestry.
The feature snapshot itself is never eligible.
A stacked branch is the one other exception. When another branch forks from one
of the change's own unmerged commits, the plugin intersects at that commit. It
precedes the actual commit but is not on the default branch. The selector treats
it as no intersection and derives the reviewed predecessor the same way. Before
this, one pushed stacked branch failed every preflight of the pull request below
it. A plugin base that does not precede the actual commit still fails.
If that base has no complete published snapshot (for example,
after a documentation-only merge), the selector walks its first-parent ancestors
and uses the nearest complete one. Every candidate must lie on the default
branch's first-parent history; snapshots from other feature branches are never
eligible. The current snapshot key is unchanged, including PR merge checkouts.

"Default branch" above means the **reviewed branch**: the branch the change
lands on. That is the pull request's base branch, then the branch a push
updated, and only otherwise the repository's default branch. A repository whose
pull requests target a long-lived branch other than its default keeps its
baselines on that branch: an engine fork that opens every pull request against
one of two integration branches, with a default branch that is a stale ancestor
of both, had every one of its bases rejected by a default-only check. A caller that
runs on pushes to every branch (image-viewer) gets that branch's own first-parent
history on a push; its pull request checks still use the base branch.

⚠️ The selector reads the whole first-parent history, 41 bytes a commit. Its
`git` calls carry a 1 GiB output buffer, because Node's 1 MiB default ends near
25,600 commits and a long-lived engine fork has over 31,000 (`spawnSync git ENOBUFS`).

A snapshot needs `index.html`, valid `out.json`, and the exact set of actual PNGs
named by the report. A paginated prefix listing checks the inventory without a
request per image. HTML alone is insufficient because the publisher uploads in
parallel chunks. Missing objects or incomplete inventories allow trying an older
eligible ancestor; invalid metadata, authentication errors and network failures
stop the job before capture. The preflight supplies a local key-generator bridge
to the unchanged reg-suit CLI; errors cannot be converted into an empty baseline.

A genuinely empty per-repository bucket explicitly enters initial-baseline mode,
matching the existing first-run policy. A nonempty bucket with no complete reviewed
ancestor fails with bootstrap guidance, even if it contains a first PR's snapshot.
For a new repository, publish its initial default-branch baseline into an empty
dedicated bucket before opening the first visual PR. Feature snapshots do not
become accepted baselines automatically. Existing repositories need no new inputs.

### Traps

- ⚠️ **The fork guard reads the event payload.** Inside a called workflow Forgejo reports
  `github.event_name` as `workflow_call`, so a guard on `pull_request` never fires there.
  Every GitHub repo in the fleet is public and this runner is on the LAN.
- ⚠️ **The inner job is `visualRegression`**, never `vrt` or `lint`: Forgejo posts the inner
  job name as a context too.
- ⚠️ **An empty shots directory fails the job.** reg-suit would report every baseline as
  deleted and stay green.
- The tools are moved to `$RUNNER_TEMP` before the repo's own commands run, so a test
  runner's default glob never finds Charcuterie's tests.
- reg-suit resolves its plugins from the repo root; the compare step points `NODE_PATH` at
  the tools' `node_modules` so it finds them there.
- ⚠️ **Chromium's shared memory belongs in `/dev/shm`, not on the runner's disk.** Playwright
  launches Chromium with `--disable-dev-shm-usage`, because Docker's `/dev/shm` is 64 MiB.
  Chromium then keeps its shared memory in deleted files under `/tmp`, and every frame and
  every loaded resource passes through them. On the self-hosted runners `/tmp` is the
  container's overlay on a ZFS pool. `sharedMemory.js` drops the flag when `/dev/shm` has at
  least 512 MiB free, and both captures (`storybookCapture.js` and the docs site's
  `vrtCapture.mjs`) print which one they used. A runner needs a `/dev/shm` with at least
  512 MiB free for this; the GitHub runner apps have 2 GiB. Shared memory in RAM cannot be written
  out under memory pressure, so the runner also needs memory headroom: this repo's own
  capture runs four pages at once, and it reached its runner's 8 GiB limit in both launch
  modes on 2026-11-13. With the old launch it survived by writing pages to the pool and
  timing out shots; with `/dev/shm` it was OOM-killed. That runner now has 12 GiB. Since 2026-12-07 the docs capture drains its shots through `shotPool.js` too, and opens a fresh page every 25 shots: on that runner, 1078 shots at four pages, the capture's peak cgroup memory fell from 6.06 GiB (one page per worker) to 2.38 GiB, in the same time (8m56s and 9m10s), with reg-suit 0 changed both times. That fits in 8 GiB with room to spare, so the runner could go back to 8 GiB. Pixels do not change, because shared memory
  carries the same buffers either way. A repo's own `captureCommand` launches its own browser
  and gets this only when it asks: import `$VRT_TOOLS/sharedMemory.js` (the step runs with
  `VRT_TOOLS` set), call `chooseSharedMemory(await readAvailableSharedMemory())`, print its
  `message`, and pass its `ignoreDefaultArgs` to `chromium.launch` (or to
  `@vitest/browser-playwright`'s `launchOptions`). image-viewer, CastKit, and rip-deck do this;
  queuepilot keeps a typed copy of the same rule.
  Measured on 2026-11-13 with the mux-magic Storybook, 160 shots in the runner image: the
  old launch dirtied 2.2 GB of pool pages, and the new one 3 MB. The shots matched as
  closely as two runs of the old launch match each other.
- **Caches live in the runner's tool cache** (`$RUNNER_TOOL_CACHE`, else `~/.cache`): the
  pnpm store for the tools and the repo, and any browser the image does not have. On the
  self-hosted GitHub runners that is `_work/_tool`, on the same volume as the workspace. The
  checkout's `git clean -ffdx` removes `node_modules` on every run. With the store on another
  filesystem, pnpm copied every package back in (515 MB for mux-magic); on the same one, it
  links them (hard links or clones) instead of copying. The browser download also survives a container rebuild there.
  A caller's own `setupCommand` should pass `--store-dir "$VRT_PNPM_STORE_DIR"` for the same reason.
- **The tool cache is bounded by the job's last step** (`pruneToolCache.js`), which runs while
  this job's `node_modules` still exist. Every job, a browser directory that no live Playwright
  link in `.links/` names is removed. The pnpm store is removed whole once it is
  `VRT_PNPM_STORE_MAX_DAYS` old (default 7, counted from the first job that saw it, in
  `.vrt-pnpm-store-since`) or larger than `VRT_PNPM_STORE_MAX_GIB` (default 4); the next job
  downloads what it needs. The store is renewed only when the cache root is
  `$RUNNER_TOOL_CACHE`, never in the `$HOME/.cache` fallback, which can be a person's own store.
  Nothing in the job runs after the step. It runs only when the steps before it succeeded, so
  a failed job (a picture change included) leaves the cache for the next job. A failure only
  warns.
- ⚠️ **`pnpm store prune` is not usable here.** On 2026-11-13 pnpm 12.9.1 removed 428 of 428
  packages from a store that a rip-deck install had just filled, run from the workspace root and
  from outside it, so a daily prune would have emptied the store every day. The store is renewed
  by age instead.
- ⚠️ **Playwright's own browser cleanup ran at the wrong time.** Every `playwright install`
  removes the browsers no installed package still needs. In this workflow the tools' install
  runs after the checkout's `git clean` has removed the repo's `node_modules`, so it removed the
  repo's own browser, and a capture that installs its own Playwright's browser downloaded it
  again on every run (rip-deck's `chromium_headless_shell-1234`, measured on 2026-11-13). The
  workflow sets `PLAYWRIGHT_SKIP_BROWSER_GC=1` for the whole job and leaves the cleanup to the
  prune step.
