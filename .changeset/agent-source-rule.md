---
"@charcuterie/agent-benchmark": patch
---

`size/measure.ts` takes `--without-seam`, which builds each screen with the agent bridge's seam
replaced by a module that does nothing, so the difference from a plain build is what the seam
costs a page that renders no provider.
