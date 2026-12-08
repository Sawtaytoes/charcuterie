---
"@charcuterie/ci": patch
---

The shared VRT workflow no longer puts the private report host on a GitHub pull request or commit status. A new `reportLink` input (`auto`, `report`, or `run`; default `auto`) decides what the comment and the status link. On GitHub every value links the CI run and the comment names the snapshot key, because every fleet repository there is public; on Forgejo, `auto` and `report` keep the report link. An unknown value fails the job before the capture. The job also masks the report and S3 host names in its log in every spelling it may print, and the store-facing steps redact them in any letter case.
