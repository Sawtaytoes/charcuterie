---
"@charcuterie/ci": patch
---

The shared VRT workflow no longer puts the private report host on a public repository's pull request or commit status. A new `reportLink` input (`auto`, `report`, or `run`; default `auto`) decides what the comment and the status link. A GitHub repository that its event payload does not mark private always gets a link to the CI run and the snapshot key, even when `report` is asked for. Forgejo and private GitHub repositories keep the report link with `auto`. An unknown value fails the job before the capture, and the job masks the bare host names of the report host and the S3 endpoint in its log.
