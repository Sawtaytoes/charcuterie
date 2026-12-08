---
"@charcuterie/ci": patch
---

`drainShots` takes an optional `isRunStoppingError(error)`. A capture error it accepts stops the run, like a page that cannot open, instead of failing one shot: the other workers finish the shot they are on, every page is closed, and the run rejects with that error. Every other capture error is still one failed shot. It also takes an optional `onStop(error)`, called once the moment the run stops, so a caller can end shots still in flight (for example by closing the browser) when one of them may never settle. Charcuterie's own docs capture now drains its shots through `drainShots`, so it opens a fresh page every 25 shots (`VRT_SHOTS_PER_PAGE`) and replaces a crashed page, and a screenshot over the budget still stops its run.
