---
"@charcuterie/vitest-config": minor
---

`charcuterie-check-optimize-deps` reads a cache in another layout, such as the one Storybook's `storybookTest()` owns, with `--metadata-file <path>`. A list module can export `pluginOptimizeDepsInclude`, the entries a plugin adds to the same `include`, and they count as declared, so the comparison stays exact. `checkOptimizeDepsParity` takes the same as `metadataFile` and `pluginInclude`.
