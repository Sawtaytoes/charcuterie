---
"@charcuterie/vitest-config": minor
---

`createViewportInstances()` takes an optional `screenshotsDirectory`, and `createVitestConfig()` takes it as a second argument: `createVitestConfig(overrides, { screenshotsDirectory })`. It must be an absolute path, and a relative one throws. Each browser window then saves its failure screenshots in its own `<screenshotsDirectory>/<instance name>/`. Through the factory, the option also reaches an `instances` list the app passes itself, and an instance that already names a `screenshotDirectory` keeps it. On Vitest 4, the four windows otherwise share one failure-screenshot path. A test that fails in several windows then keeps only the last picture, and the run can hang forever while Vitest copies that file into `.vitest-attachments/` (libuv/libuv#5429). Without the option, nothing changes.
