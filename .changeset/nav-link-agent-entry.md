---
"@charcuterie/ui": minor
---

Each of `Nav`'s destinations registers a `link` entry with the agent bridge, `NavLink`, named by
its label, whose value is its `href`. `Nav` mounts a destination once, in the bar or in the
folded panel, so it is one entry in every layout. Outside a provider, nothing changes.
