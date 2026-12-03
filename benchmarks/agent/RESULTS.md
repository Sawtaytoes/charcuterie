# Playwright MCP baseline

Measured on 2026-12-03 in three serial headless trials.

Claude Code 2.1.332, `claude-sonnet-4-6` (medium effort), Playwright MCP 0.0.86,
Playwright 1.66.0-alpha-2026-11-18, Chromium 156.0.8078.108, and Node.js 26.13.1.
The viewport was 1280 x 900. The container required the Chromium sandbox opt-out
for this loopback fixture. The trials used a 180 s timeout, a 60-turn cap, and a $1
estimated cost cap. Future trials use a 300 s timeout.

| Tool set | Calls | Output characters | Wall time | Input tokens | Output tokens | Total tokens | Estimated cost | Correct |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Playwright MCP | 30 | 29,066 | 69.23 s | 398,325 | 2,681 | 401,006 | $0.2448 | 3/3 |

Claude Code reported 31 tool errors across the three measured trials.
The third trial accounted for 23 of those errors and took 162.71 seconds. It still
recorded one correct save. The original JSON stores aggregate error counts only,
so the number of denied calls to tools outside the allowlist is unknown. The
actual model keys from `modelUsage` and the input token breakdown were also unrecorded.
The JSON marks those fields as `null` while preserving the measured totals.

This arm deliberately used `--snapshot-mode none` and explicit inline snapshots.
The Playwright MCP default is `full`. In pilots with Claude Code 2.1.332, action
snapshots appeared as links to files and the agent reached the turn limit before
saving. Explicit inline snapshots gave the agent page text through the allowed
tools.

All three measured runs completed. The table reports medians and the number of
correct saves across completed runs. See
[results.json](results.json) for each trial's measurements and
[README.md](README.md) for the reproduction command and metric definitions.
