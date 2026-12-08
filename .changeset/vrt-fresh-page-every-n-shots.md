---
"@charcuterie/ci": patch
---

The shared Storybook capture now closes each worker's page and opens a fresh one every 25 shots, so a reused Chromium renderer no longer grows for the whole run (on one 922-shot Storybook at four pages, the peak fell from 5.8 GB to 2.9 GB). It also replaces a page that crashed, so one crash fails one shot instead of the rest of that worker's queue. Shot order, names, and failure reporting are unchanged. Set the count with `--shots-per-page`, `VRT_SHOTS_PER_PAGE`, or the shared workflow's `storybookShotsPerPage` input; `0` turns the scheduled replacement off, and a crashed page is still replaced. A page that cannot be opened now stops the other workers after their current shot, and the run fails only once every page is closed; a failure to close the browser no longer hides the error or leaves the static servers running. A live page that will not close within 10 s stops the run, so pages cannot pile up.
