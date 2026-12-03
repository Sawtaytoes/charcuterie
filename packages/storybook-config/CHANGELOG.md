# @charcuterie/storybook-config

## 0.4.5

### Patch Changes

- Updated dependencies [93f636d]
  - @charcuterie/tokens@1.11.0

## 0.4.4

### Patch Changes

- Updated dependencies [465a6e3]
  - @charcuterie/tokens@1.10.3

## 0.4.3

### Patch Changes

- Updated dependencies [e5af779]
  - @charcuterie/tokens@1.10.2

## 0.4.2

### Patch Changes

- Updated dependencies [7f7b8c6]
  - @charcuterie/tokens@1.10.1

## 0.4.1

### Patch Changes

- Updated dependencies [47121f2]
  - @charcuterie/tokens@1.10.0

## 0.4.0

### Minor Changes

- 3275adf: Two story parameters, so a Storybook can hide the addon panel and let one story ask for it
  back.

  `hiddenPanelOptions` (`{ showPanel: false }`) is spread into a preview's `options`, beside
  `storySort`. `playgroundParameters` (`{ options: { showPanel: true } }`) goes on the one
  story per component whose `args` drive a single instance. Charcuterie's own docs site is the
  first consumer, and its `Default` stories are now named `Playground`.

  A specimen board — `AllVariants`, `AllStates`, `Responsive` — renders its own matrix from a
  `render` function, so a control moves at most one cell of it and usually nothing at all. The
  panel was a third of the canvas height spent on inputs that do not drive the picture.

  Both constants live at `@charcuterie/storybook-config/story-parameters`, a new subpath with
  **no imports at all**, and are re-exported from `/preview`. A `*.stories.tsx` must import the
  leaf: a unit test composes that file through `composeStories`, and `/preview` pulls
  `@storybook/addon-docs/blocks` for its React-Aria focus preload.

  ⚠️ `showPanel` is re-applied on every story change, because the value lands in each story's
  merged parameters. Opening the panel by hand on a board holds only until the next story. It
  is a default, not a preference the manager remembers.

  Nothing changes for a consumer that does not spread `hiddenPanelOptions`.

## 0.3.3

### Patch Changes

- Updated dependencies [c689ba5]
  - @charcuterie/tokens@1.9.0

## 0.3.2

### Patch Changes

- Updated dependencies [0057edc]
  - @charcuterie/tokens@1.8.0

## 0.3.1

### Patch Changes

- Updated dependencies [fa4bfd8]
  - @charcuterie/tokens@1.7.0

## 0.3.0

### Minor Changes

- 2c9483d: New `@charcuterie/storybook-config/manager` export: `charcuterieManagerConfig`, which draws a
  `deprecated` badge in the sidebar next to any component whose story meta carries
  `tags: ["deprecated"]`.

  ```ts
  // .storybook/manager.ts
  import { addons } from "storybook/manager-api";
  import { charcuterieManagerConfig } from "@charcuterie/storybook-config/manager";

  addons.setConfig(charcuterieManagerConfig);
  ```

  A badge in place rather than a `Deprecated/` folder: somebody scanning `Controls` for a
  picker never opens `Deprecated/`, so a section hides the warning from the one reader who
  needs it. The manager composes a component entry's tags as the **intersection** of its
  children's, so the tag on a meta marks the component node itself and never leaks up to its
  group.

  `renderSidebarLabel` uses `createElement` rather than JSX on purpose — the manager bundle
  maps `react` to its own global but **not `react/jsx-runtime`**, so a `.tsx` compiled with the
  automatic runtime pulls a second React into the manager and the sidebar dies with React error
  #31.

## 0.2.3

### Patch Changes

- Updated dependencies [3487599]
  - @charcuterie/tokens@1.6.0

## 0.2.2

### Patch Changes

- Updated dependencies [5435f30]
  - @charcuterie/tokens@1.5.0

## 0.2.1

### Patch Changes

- Updated dependencies [d99efca]
  - @charcuterie/tokens@1.4.0

## 0.2.0

### Minor Changes

- e3a7ebe: Add `@charcuterie/storybook-config/testing` — `FREEZE_MOTION_CSS` and `freezeMotion(document)`,
  the motion/caret/scroll freeze that keeps an automated look at a story deterministic.

  It ships as its own subpath rather than from the Node-half barrel so the string never
  reaches a browser bundle: the built Storybook a developer opens contains neither the rule
  nor the injector, because **motion is part of the design and freezing it in the dev server
  would hide the thing being reviewed**.

  Consumed by both of this repo's automated suites — the VRT capture (which already had a
  local copy of the rule, now deduplicated) and the `ui-dom` Vitest project (which had
  nothing). See
  `docs/decisions/2026-08-10-automated-suites-freeze-motion-fonts-and-post-mount-effects.md`.

## 0.1.4

### Patch Changes

- Updated dependencies [a41e5ae]
  - @charcuterie/tokens@1.3.0

## 0.1.3

### Patch Changes

- Updated dependencies [a4c9286]
  - @charcuterie/tokens@1.2.0

## 0.1.2

### Patch Changes

- Updated dependencies [fe06d02]
  - @charcuterie/tokens@1.1.3

## 0.1.1

### Patch Changes

- Updated dependencies [7ed1bda]
  - @charcuterie/tokens@1.1.2

## 0.1.0

### Minor Changes

- Initial release. Extracts the fleet's shared Storybook setup —
  theme-axis toolbars (scheme · variant · density), the first-paint
  seed, the a11y + controls defaults, the GFM docs addon, and the
  Tailwind `viteFinal` — out of the four hand-copied `.storybook/`
  directories it had spread to (`packages/docs`, gallery-downloader,
  rip-deck, and mux-magic's addon-themes variant) into one package.
