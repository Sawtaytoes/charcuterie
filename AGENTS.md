# AGENTS.md

## Prefer MCP, APIs, and CLIs over computer use

For service access and routine reads or writes, prefer an available MCP tool, a
supported HTTP API, or the service's CLI over browser or desktop interaction.
Check the project's runbooks, existing tools, and documented endpoints first.
The presence of browser tools is not a reason to choose computer use. A missing
MCP tool or browser login does not prove that an API or CLI is unavailable.

Use computer interaction when the task needs a visual check, a browser test, a
UI-only operation, or authentication that the available programmatic routes
cannot perform. Keep that interaction narrow, then return to MCP/API/CLI calls
for the rest. If no documented route exists, check the app's existing HTTP
requests before assuming repeated clicks are necessary; do not bypass access
controls. State the specific limitation when computer use is required.

This preference does not grant new access, widen credentials or permissions,
replace a more specific service route, or remove required visual verification.

Operational notes for AI agents in **Charcuterie** — the fleet's shared infrastructure:
design tokens, state logic, UI components, and the build/test/lint/Docker tooling every app
inherits.

Two jobs bring you here and they read different things:

- **Building an app *with* Charcuterie** → read
  **[Building an app with Charcuterie](packages/docs/src/BuildingAnApp.mdx)** *before you
  write the first component*. It is the component-choice table (which of `Button` /
  `IconButton` / `TextLink` / `ButtonLink` / `Listbox` / `Combobox` / `Field` / `Shell` /
  `AdaptiveGrid` you want), the wiring, and the opt-in lint rules. Same file renders in
  Storybook as **Guides → Building an app**.
- **Changing Charcuterie itself** → this file, then [`README.md`](README.md), then
  [`docs/decisions/`](docs/decisions/README.md).

An app repo that consumes this library should route its UI work here; the paste-in block for
its own `AGENTS.md` is at the end of the guide.

## Before you change anything

**[`docs/decisions/`](docs/decisions/README.md) is binding.** Fifty-odd records, and several
of them are the *opposite* of a reasonable instinct — a menu takes no `label`, `Select` owns
no state, an accordion panel is a `group` and not a landmark, `1440x900` takes more columns
than `1920x1080`. Scan every title in the index before proposing a change; a settled decision
outranks your default. When the owner settles something new, write a new dated file —
**never edit a past decision to change its meaning**, supersede it and cross-link both ways.

**`Select` is deprecated — do not add one, here or in an app.** A picker is `Picker` (the
assembled `Listbox`, and a drop-in for `Select`: `label`, `options`, `value`, `onChange`),
`Listbox` when the trigger is not a button, or `Combobox` when the list wants typing. The
native `<select>`'s popup is painted by the OS and no token reaches inside it. The four
platform cases the 08-10 record allowed — wheel picker, autofill, `:invalid`, no-JS form post
— **have never applied to an app in this fleet**, and that exception is closed: a native
`Select` is now a new decision record, not a call-site judgement
([decision](docs/decisions/2026-08-20-native-select-is-deprecated-and-the-platform-hatch-is-closed.md)).
It stays exported for the fleet's 32 existing call sites and goes in the next `ui` major.

**Do not "fix" the three things most likely to get "fixed" by mistake.** Each looks like a bug:

- **`colour` in TypeScript, `--color-*` in CSS.** Tailwind v4's `@theme` generates utilities
  only from the `--color-*` namespace
  ([decision](docs/decisions/2026-07-29-colour-in-typescript-color-in-css.md)).
- **Light mode is not pure white.** `surface.base` is a near-white, so `raised` has
  somewhere to go.
- **The logic hooks are uncontrolled.** `isVisible`, `selectedValue`, and friends are
  initial values, read once; syncing a prop back into a core recreates the echo loop
  ([decision](docs/decisions/2026-07-29-logic-hooks-are-uncontrolled.md)).

**Read the package README you are about to touch** — `packages/ui/README.md` has the
component checklist, `packages/eslint-config/README.md` the rule table,
`docs/how-we-do-storybook.md` the docs-site model.

## The dependency direction

`tokens ← logic ← ui`. **Forbidden forever: `logic → ui`, `tokens → anything.`**
`@charcuterie/tokens` is zero-dependency and React-free because castkit renders it through
Satori with no React tree, and `@charcuterie/logic/preact` must never reach `react`.
`sourceRules.test.ts` asserts the whole graph, including that every specifier reached is a
declared dependency — so a wrong import fails `pnpm test`, not review.

`packages/ui/src/index.ts` is the **one sanctioned barrel**. Components import each other by
relative path (`../Spinner/Spinner.tsx`); a barrel the package's own internals go through
makes every component a dependency of every other one. A test enforces it.

## Commands, and which gates are load-bearing

```bash
pnpm install
pnpm build          # every package, topological
pnpm test           # vitest: node + ui-dom (chromium) + storybook (chromium)
pnpm typecheck
pnpm lint           # biome --write --unsafe, then eslint --fix; a warning fails both
pnpm lint:biome     # check mode, as CI runs it: biome check --error-on-warnings
pnpm lint:eslint    # check mode, as CI runs it: eslint . --max-warnings 0
pnpm check:contrast # WCAG 2.2 AA, with numbers

pnpm build:storybook && pnpm smoke:storybook
```

`check:contrast` audits **interactive** states, not just resting ones — every gated pair has
its hover twin at the same threshold. It did not until 2026-08-10, and for the library's
whole life before that it printed *"All variants clear WCAG 2.2 AA"* while every accent
button in the fleet failed AA **while hovered**
([decision](docs/decisions/2026-08-10-interactive-states-are-audited-not-just-resting-states.md)).
A gate that cannot see a state reports its absence as a pass.

**`pnpm storybook` and `pnpm build:storybook` run `pnpm build` first, and that is not
ceremony — do not strip it.** `packages/docs` resolves `@charcuterie/*` through `exports` to
`dist`, exactly as a consumer does, so a stale `dist` renders a token that silently does not
exist and a `logic` fix that has no effect. M4 lost an afternoon to a three-commit-old
`dist`; freshness is now its own red test
([decision](docs/decisions/2026-07-30-storybook-reads-the-built-dist.md)).

**`smoke:storybook` is the only gate that navigates**, and it is the one that catches what
the others structurally cannot. `pnpm test` mounts each story in isolation, so it is blind to
**order** — which is how M3 shipped with all twelve docs pages broken and every gate green.
Anything touching MDX, sidebar ordering, or preview bootstrap is unverified until this passes.
It also does a second **cold** pass on a story-less docs page, because a missing
`data-scheme` is not "light mode", it is no theme at all.

`master` requires `lint` + `typecheck` + `test` + `storybook`, squash-only, linear history,
**no bypass actors** — a red check blocks the merge for the AI's token too
([decision](docs/decisions/2026-08-05-master-requires-all-four-ci-checks-no-bypass.md)).
Every user-visible change carries a changeset.

⚠️ **The `chore(release): version packages` pull request reports NO CHECKS until somebody
approves its run.** The changesets bot pushes `changeset-release/master`, and this repo
holds a workflow run from a bot actor at `action_required` — so `gh pr checks` says *"no
checks reported"* and `commits/<sha>/check-runs` returns `0`. That reads exactly like a
**broken detector**, which the fleet rule says must block a merge, and it is not one: the
run exists and has simply never started. Find it and approve it, then merge on green:

```sh
sha=$(gh api repos/Sawtaytoes/charcuterie/pulls/<n> -q .head.sha)
run=$(gh api "repos/Sawtaytoes/charcuterie/actions/runs?branch=changeset-release/master" \
  -q ".workflow_runs[] | select(.head_sha==\"$sha\") | .id" | head -1)
gh api -X POST "repos/Sawtaytoes/charcuterie/actions/runs/$run/approve"
```

Waiting longer does not help — measured 2026-09-18 on `#272`, which sat at zero check runs
for 21 minutes and ran to green in 7 as soon as it was approved. **Merging the release
pull request is what ships the library**; a merged feature pull request publishes nothing.

**After CI, only the release merge itself publishes, from a run on that commit.**
`npm-package-deploy.yml` builds its run's own commit, because npm's provenance names that
commit and nothing can change it. It publishes when that commit is the one CI tested, and
a version only from the commit that set it. When another merge lands while a commit's CI
runs, that commit's deploy cannot publish it: a commit that sets no version passes with a
notice, and a release merge fails red and publishes nothing. The later commit's deploy
skips the unreleased version, so its code never ships under the earlier changelog. A
deploy that failed for another reason (an npm error, say) is retried by re-running that
deploy run, which keeps its commit. To publish a release merge that lost the race:

```sh
sha=<the release merge's full 40-character SHA>
gh api repos/Sawtaytoes/charcuterie/git/refs -f ref="refs/heads/npm-deploy/$sha" -f sha="$sha"
gh workflow run npm-package-deploy.yml --repo Sawtaytoes/charcuterie --ref "npm-deploy/$sha" -f sha="$sha"
# after the run finishes:
gh api -X DELETE "repos/Sawtaytoes/charcuterie/git/refs/heads/npm-deploy/$sha"
```

The run checks that `sha` is its own commit and is on `master`, so a run started on
`master` after it moved refuses. It runs the copy of `npm-package-deploy.yml` at the release
merge, so a later fix to the workflow does not apply, and a release merge from before the
`sha` input existed cannot be published this way. Re-running all jobs of the release
merge's CI also works, but only while `master` is still at the release merge. Squash-merge (or
merge-commit) the Version Packages PR: a version publishes only from the commit that set
it, so a rebase merge that leaves the bump in an earlier commit is never published. Only a
green **push** to this repository's `master` deploys automatically; a fork's pull request
never does.

## House rules that bite

- **A story's `title` is its place in the sidebar: `Components/<Group>/<Name>`.** The six
  groups are `Actions`, `Controls`, `Overlays`, `Layout`, `Data`, `Feedback`; a helper that
  is not a composable component is `Utilities/<Name>`. Do not invent a seventh group or a
  new root without a decision record — and **do not file a deprecated component under a
  `Deprecated/` root**: it is a `tags: ["deprecated"]` badge drawn in place, so the warning
  reaches the person scanning `Controls` for a picker
  ([decision](docs/decisions/2026-08-21-a-deprecation-is-a-badge-in-place-and-the-sidebar-has-groups.md)).
- **Booleans start with `is` or `has`.** `isVisible`, `hasPiano` — never a bare adjective.
  Type-aware ESLint rule, and it has **no external-API carve-out**
  ([decision](docs/decisions/2026-07-29-is-has-rule-has-no-external-api-carve-out.md)).
- **`colour` in TypeScript, `--color-*` in CSS.** Not an inconsistency. Tailwind v4's
  `@theme` generates utilities from the `--color-*` namespace only, so renaming the CSS side
  produces a stylesheet with zero utilities and no error.
- **Logical properties only** — `ps-`/`pe-`, `ms-`/`me-`, `start-`/`end-`, `text-start`.
  Never `left`/`right` in a `className`. Lint-enforced, scoped to `className` literals and
  template chunks so `getBoundingClientRect().left` stays clean.
- **A flex row's text child says how it shrinks.** A flex item's automatic minimum
  resolves against its content's **min-content width**, so one unbreakable token — a URI,
  a host, a name — becomes the row's floor and pushes its sibling out. `min-w-0` alone is
  not enough; only `wrap-anywhere` shrinks the min-content size. `truncate` (with the
  full value in an `href` or `title`) and an explicit width are equally valid. And
  `shrink-0` beside `flex-wrap` is a contradiction — the item is pinned at max-content,
  so the wrap can never engage. Lint-enforced, opt-in, by
  `createFlexOverflowRules` in `@charcuterie/eslint-config`
  ([decision](docs/decisions/2026-08-11-a-flex-rows-text-child-must-declare-how-it-shrinks.md)).
- **No literal `<head>`/`<body>` in an `index.html` comment above the real tag.** Vite's
  injection regexes are comment-blind, so the first literal wins and the react-refresh
  preamble lands inside the comment: blank dev page, dead HMR, and **every CI job green**
  because production builds are unaffected. `@charcuterie/vite-config`'s base throws on
  it at dev-server start
  ([decision](docs/decisions/2026-08-11-index-html-comments-must-not-shadow-vites-injection-anchors.md)).
- **Class names are never interpolated.** `` `bg-intent-${intent}-solid` `` generates
  *nothing* and fails silently — that is why `intentStyles.ts` is 48 written-out literals,
  and `tailwindCandidates.test.ts` compiles every literal through the real Tailwind.
- **Ship no icons, and no symbol glyphs in a default.** `⚙`/`↶`/`▨` render as nothing where
  the font lacks them — this sandbox's chromium, the kiosk image, the ePaper build. A
  default is words. Apps bring their own icons (lucide, ISC, is the fleet recommendation)
  ([decision](docs/decisions/2026-07-29-ship-no-icons-and-no-symbol-glyphs.md)).
- **No hex, no `*-slate-*`, no `!important`** in `ui`/`tokens` — colours come from
  `intentStyles.ts`, sizes from `controlStyles.ts`. Tests check. `!important` is allowed only
  in the docs stylesheet, which overrides Storybook's injected emotion.
- **`data-testid` appears nowhere in `@charcuterie/ui`**, and a test enforces that. Every
  component test calls `expectAgentDrivable(canvas, { role, name })` — the same query an
  agent or Playwright will write. If a component cannot be found by role and name, that is
  the bug.

## Where a component's files live

**Button, Dialog, and Field behavior is Gherkin.** Their scenarios live in
`packages/docs/requirements/button.feature`, `dialog.feature`, and `field.feature`. Generic
steps are in `steps/controls.steps.ts`, each component's fixtures are in
`steps/<component>.steps.ts`, and the helpers they call are in `helpers/`. Do not recreate
`Button.test.tsx`, and do not move a scenario's behavior back into `Dialog.test.tsx` or
`Field.test.tsx`, which keep only layout, paint, ids, and prop routing. **Read
[`docs/gherkin-requirements.md`](docs/gherkin-requirements.md) before you touch a
`.feature` file, a step, or a helper.** Three rules matter most:

- **Change the requirement first.** Never edit a scenario so that changed code passes.
  A requirement change is the owner's call: ask, then list it in the pull request.
- **`pnpm requirements:check` must pass.** It runs in seconds with no browser. It rejects
  undefined, ambiguous, and unused steps, runner tags such as `@skip` and `@fails`, and a
  stale `requirements.lock.json`. The lock records the steps, tags, and code behind every
  requirement, including the step wrapper and the Vitest configs, so a weakened helper
  fails the check even when no English changed. If you did not mean to change a
  requirement, revert; do not relock. After an intended change, run
  `pnpm requirements:lock` and copy the IDs it prints into the pull request.
- **To debug a failing step, run the `Trace:` command printed under the failure**, for
  example `pnpm requirements:which button.feature:41`. It names the definition, the
  helpers it calls, and the files its step file loads.

Requirement scenarios run once, in `wide`. A scenario tagged `@responsive` runs in all four
windows ([locked IDs](docs/decisions/2026-11-22-requirements-are-locked-by-id-and-checked-before-the-browser.md),
[one window](docs/decisions/2026-11-22-requirement-scenarios-run-in-one-window-unless-tagged-responsive.md)).
This is the scoped exception to the `.test.tsx` convention below
([Button](docs/decisions/2026-10-14-button-behavior-tests-are-gherkin-scenarios.md),
[Dialog and Field](docs/decisions/2026-11-23-dialog-and-field-behavior-tests-are-gherkin-scenarios.md),
[file-level lock](docs/decisions/2026-11-23-the-requirements-lock-hashes-files-from-the-bundler-graph.md)).

`packages/ui/src/<Name>/` holds `<Name>.tsx`, `<Name>.stories.tsx`, `<Name>.mdx`,
`<Name>.test.tsx` as siblings — matching mux-magic. Shared helpers sit at `src/` root with a
`.storyHelpers.tsx` / `.testHelpers.ts` suffix so they are never mistaken for a component.

**Stories carry no assertions.** A story is a demo; the DOM assertions live in
`<Name>.test.tsx`, which mounts the *composed story* through `run()` in the same chromium —
one rendering stack, and the subject of the test is the page a reader sees
([decision](docs/decisions/2026-07-30-stories-are-demos-tests-are-tests.md)). A story with a
`play` that asserts is the thing this rule exists to delete.

An `.mdx` `<Canvas of={…} />` resolves at **runtime**, so a renamed story breaks only the
rendered page — `mdxReferences.test.ts` catches it in under a second, `smoke:storybook`
catches it in CI, and nothing else catches it at all. Sidebar order follows the `stories`
array in `packages/docs/.storybook/main.ts` (`.mdx` before `.stories.tsx`, deliberately);
there is **no `storySort`**, so ordering cannot be fixed after the fact.

The full checklist for adding a component — the five stories, the container-query trap, the
first-paint-of-a-registering-kind trap — is in
[`packages/ui/README.md`](packages/ui/README.md#adding-a-component).

## Committing

Commit small, push often, one logical change per commit; never leave a dirty tree. Never
commit secrets. Conventional-commit subjects scoped by package (`feat(ui):`, `fix(tokens):`).

## Independent adversarial review

Before integrating any change in this repository, including an authorized direct push
to the default branch, obtain review from at least one other agent that did not author
the changes. This includes code, tests, dependencies,
configuration, CI, and documentation; scale review depth to the risk. For risky designs,
seek an early challenge as well as review of the final diff. Give the reviewer the
requirements, applicable instructions, base/head SHAs, full diff, and test evidence.
Ask it to find correctness defects, regressions, edge cases, security problems, and
missing verification; a no-findings result is valid. Reviewers inspect and report;
they do not edit, merge, or deploy.

Resolve findings with evidence, fix confirmed defects, and re-run affected checks.
Unresolved material concerns block integration. Re-review substantive changes after fixes
or rebases so the final head is covered. Record reviewer identity, reviewed SHAs,
findings (or none), resolutions, and verification on the PR; for a direct-push workflow,
use a tracked review note instead. Self-review and passing
CI do not replace independent review. If the reviewer is unavailable, retry or use
another authorized agent; report the gate instead of silently waiving it. Only an
explicit owner instruction can waive the review, with its scope recorded in the same
review evidence.
Existing required checks, merge rules, and deployment verification still apply.
