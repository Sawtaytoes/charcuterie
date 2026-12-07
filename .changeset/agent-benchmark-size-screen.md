---
"@charcuterie/agent-benchmark": patch
---

Adds `size/controls.html`, a screen with one of every control phase 5b of the agent bridge
registers and no provider, and `pnpm size`, which builds it and the settings screen with Vite in
production mode and prints their JavaScript, uncompressed and gzipped at level 9. `--source`
builds the library from its source, for a size taken after editing one component.
