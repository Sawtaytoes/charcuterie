---
"@charcuterie/ci": patch
---

The shared VRT workflow no longer puts the private report host on a public repository's pull request or commit status. A new `reportLink` input (`auto`, `report`, or `run`; default `auto`) decides what the comment and the status link. With `auto`, a GitHub repository that its event payload does not mark private gets a link to the CI run and the snapshot key, and Forgejo and private GitHub repositories keep the report link. An unknown value fails the job's first step.
