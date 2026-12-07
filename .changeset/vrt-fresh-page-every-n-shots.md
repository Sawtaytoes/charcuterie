---
"@charcuterie/ci": patch
---

The shared Storybook capture now closes each worker's page and opens a fresh one every 50 shots, so a reused Chromium renderer can no longer grow until a large Storybook runs out of memory. It also replaces a page that crashed, so one crash fails one shot instead of the rest of that worker's queue. Shot order, names, and failure reporting are unchanged. Set the count with `--shots-per-page`, `VRT_SHOTS_PER_PAGE`, or the shared workflow's `storybookShotsPerPage` input; `0` keeps one page for the whole run.
