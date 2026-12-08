# A public repository links the VRT run, not the private report

- **Status:** Accepted
- **Date:** 2026-12-07
- **Type:** CI · Privacy
- **Supersedes:** in part, [VRT gates the pull request, not the push to master](2026-08-20-vrt-gates-the-pull-request-not-the-push-to-master.md) (2026-08-20): its push-build status no longer carries "the same report link" on a public repository; it links the run. The gating rule is unchanged.
- **Superseded by:** —

## Decision

**On GitHub, the VRT commit status links the CI run, and the pull request comment links the
CI run and names the snapshot key. Neither links the reg-suit report.** The report host is
private, and every GitHub repository in the fleet is public, so its statuses and comments can
be read by anyone.

The shared workflow's `reportLink` input takes exactly `auto`, `report`, or `run`, and the
default is `auto`:

- **On GitHub, every value gives `run`.** The rule does not read the event payload's
  `repository.private`: a repository made public during a run would still carry `true` there,
  and no GitHub repository in the fleet is private.
- **On Forgejo, `auto` and `report` link the report.** Its pull requests are on the same
  private network as the report host. `run` links the run there too.
- `run` sets the status `target_url` to `<server>/<owner>/<repo>/actions/runs/<id>` (with the
  attempt for a re-run; Forgejo uses the run number). The comment says that the report is on
  the private report host and gives the snapshot key, so a reader on the private network can
  open it.

The rule lives in `resolveReportLinkMode` in `packages/ci/src/vrt/reportStatus.js`.
Charcuterie's own `vrt` job (`packages/docs/scripts/vrtReportStatus.mjs`) does not use the
shared workflow, but it imports the same rule. The workflow refuses an unknown `reportLink`
value before the capture, with the same exact values as the function.

**Both jobs also keep the private host names out of their logs**, with
`packages/ci/src/vrt/maskReportHost.js`:

- Before any step that talks to the store, it prints an `::add-mask::` for each spelling of
  the report URL's host, the public report host, and the S3 endpoint: as written, in lower
  case, and an IPv6 literal with and without its brackets. GitHub masks only a secret's exact
  value, case-sensitively.
- The baseline preflight and the reg-suit compare pipe their output (stdout and stderr)
  through `maskReportHost.js --redact`, which replaces each host in any letter case. An error
  from those steps can name a host in a case that no mask matches, such as a certificate's
  name in a TLS error. The compare's raw output still goes to the file that the reporter reads.

## Context

The shared comment linked `https://<repo>.reg-suit.<private domain>/<key>/index.html` on every
pull request, and the commit status used the same URL as its `target_url`. Five public GitHub
repositories call the shared workflow (castkit, image-viewer, mux-magic, queuepilot, and
rip-deck), and Charcuterie's own job did the same. So each VRT run published the private host
on a public page.

The public job logs that were checked did not show the host: GitHub masked the report host
secrets there (see Evidence). That held only because the secrets matched the printed form
exactly, so the jobs now mask the host spellings themselves.

## Why

- **The default must be safe without a caller change.** Each public caller imports the
  workflow by the moving tag `workflows-v1`. With `auto`, moving the tag fixes all of them
  at once, and a new public caller is safe from its first run.
- **A caller cannot turn the leak back on.** `report` on GitHub still gives `run`, so a
  copied caller block cannot publish the host.
- **The host, not the repository's visibility.** Every GitHub repository in the fleet is
  public, and the payload's privacy flag can be out of date by the time the reporter posts.
  The host is known for certain, so the rule needs no lookup that could fail or be stale.
- **Forgejo keeps the report link.** Its pull requests are on the same private network as the report host,
  and the link is how a reviewer opens the diff.

## Consequences

- A reviewer on a public pull request opens the report from the private network with the
  snapshot key that the comment names. The comment still gives the counts and the verdict.
- Editing an old comment does not remove the old link: GitHub keeps each earlier version in
  the comment's public edit history. Only deleting the comment, or deleting each revision in
  the web UI, removes it.
- Commit statuses cannot be edited or deleted. Old statuses keep their `target_url`.
- **Some re-runs of a run from before this change run old code.** GitHub re-runs a job at
  its original commit, so any re-run of Charcuterie's own pre-fix `vrt` job uses the old
  reporter and posts the report link again. For a shared caller, a full re-run resolves
  `workflows-v1` again and gets the fix; a re-run of only the failed or selected jobs keeps
  the old workflow file, although its tools checkout follows the moved tag. After the
  rollout, start a fresh run (a new push, or a new run of the workflow) instead of re-running
  an old one.
- This record changes what new runs post. Older pull request text and commit messages that
  name the private domain are a separate cleanup.

## Evidence

- Found by the independent review of a QueuePilot pull request (queuepilot #393, 2026-11-28).
- A search of the conversation comments on the five public callers and Charcuterie on 2026-12-07 found
  772 bot VRT comments that link the private report host: castkit 275, charcuterie 362
  (`<!-- vrt-charcuterie-report -->`), image-viewer 26, mux-magic 28, queuepilot 55, and
  rip-deck 26 (`<!-- shared-vrt-report:vrt -->`).
- The VRT comment on queuepilot #393 was edited by hand on 2026-12-02 to drop the link. Its
  GraphQL `userContentEdits` on 2026-12-07 still listed 42 revisions, and the 41 before the
  hand edit still contain the host.
- Public job logs from queuepilot, charcuterie, and castkit on 2026-12-07 do not contain the
  host; every report-host secret prints as `***`.
