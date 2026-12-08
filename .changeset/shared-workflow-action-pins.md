---
"@charcuterie/ci": patch
---

Pin every action in the shared workflows to a full commit SHA, with its tag in a trailing comment, so a Forgejo runner never fetches a tag at job start. A test now fails on an unpinned `uses:` in any `shared-*.yml`.
