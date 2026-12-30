---
"@charcuterie/model-viewer": patch
---

Stage previews under a persistent root (`/config/model-viewer` or `/data/plain/model-viewer` when writable, falling back to tmpdir) and register each `devshare` route with `--cwd`, `--health /`, and the worker restart command so `dev-proxy` persists previews across container restarts and revives them on first view.
