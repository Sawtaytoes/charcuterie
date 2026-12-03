# Charcuterie VRT bounds screenshots and comparison time

- **Status:** Accepted
- **Date:** 2026-12-03
- **Type:** CI
- **Supersedes:** —
- **Superseded by:** —

## Decision

Charcuterie's Storybook VRT allows up to 10 million pixels per screenshot and
25 minutes for the compare-and-publish step. Capture checks the intended rectangle
before asking Chromium for a screenshot and checks the PNG header before saving.
Compare verifies current PNGs again before starting any pixel workers.

Use the `vrt:viewport` story tag when the story deliberately makes the document
the scroll region. The multi-panel VirtualizedGrid stories give each long example
a bounded scroll region so a root capture shows every panel.

If a downloaded baseline exceeds the budget, record its pair as changed and link
both images in the report. The ordinary comparator handles the remaining images.
The first successful push to `master` after merge publishes the bounded actual
images as the next baseline. Pull request and push verdicts keep following the
[existing VRT policy](2026-08-20-vrt-gates-the-pull-request-not-the-push-to-master.md).

## Context

On PR #460, two compare runs stalled after downloading 1,078 images and writing
about 32 diffs. The waits lasted 79 minutes and 65 minutes before cancellation.
The largest VirtualizedGrid capture was 1,248 × 111,141. The full-story root
included the spacer representing the list's unmounted rows. Byte-identical
images passed without decoding, so an edit to the rendered text exposed the cost.

## Why

The largest capture outside the affected VirtualizedGrid stories measured
1,248 × 2,222 (2.77 million pixels). A 10-million-pixel cap leaves 3.6 times
that area for future stories and limits one decoded RGBA raster to 40 MB. The timeout allows over twice the usual
11-minute full job duration while limiting the time a hung comparison can occupy
the runner.

## Evidence

The local compare test checks that an oversized baseline is classified as changed
and that the bounded capture is present in the published snapshot. The test
supplies a PNG header without a pixel payload, so the oversized baseline must
bypass decoding.

A local PNG-header scan of 1,078 captures found eight images above the budget
and two more from VirtualizedGrid's Responsive story at 8.17 million pixels.
The largest affected capture went from 1,248 × 111,141 to 1,248 × 1,295.
The updated capture produced all 14 VirtualizedGrid images across both schemes.
