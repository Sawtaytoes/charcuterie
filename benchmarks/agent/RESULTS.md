# Playwright MCP baseline

Measured on 2026-12-03 in three serial headless trials.

Claude Code 2.1.332, `claude-sonnet-4-6` (medium effort), Playwright MCP 0.0.86,
Playwright 1.66.0-alpha-2026-11-18, Chromium 156.0.8078.108, and Node.js 26.13.1.
The viewport was 1280 × 900. The container required the Chromium sandbox opt-out
for this loopback fixture.

| Tool set | Calls | Output characters | Wall time | Input tokens | Output tokens | Total tokens | Estimated cost | Correct |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Playwright MCP | 30 | 29,066 | 69.23 s | 398,325 | 2,681 | 401,006 | $0.2448 | 3/3 |

Claude Code reported 31 tool errors across the three measured trials.
The third trial accounted for 23 of those errors and took 162.71 seconds. It still
recorded one correct save.
Playwright MCP used explicit inline snapshots. During setup, the default action
snapshots arrived as file links and the pilot trials reached the turn limit
before saving. The benchmark disables those automatic file links.

The table reports medians and the number of correct saves. See
[results.json](results.json) for each trial's measurements and
[README.md](README.md) for the reproduction command and metric definitions.
