# Agent benchmark

Measure what it costs an agent to finish one project settings task on Charcuterie.
The fixture uses the library's public components, including tabs, repeated member
rows, a confirmation dialog, and a closed notification section. The design follows
the [UI SDK agent benchmark](https://github.com/vercel-labs/ui/tree/main/benchmarks/agent).
See [the browser baseline](RESULTS.md).

## Run it

Use the repository's Node.js and pnpm versions, an installed Chromium, and a signed-in
Claude Code CLI. Run these commands from the repository root.

```sh
pnpm install --frozen-lockfile
pnpm build
CHROMIUM="$(command -v chromium)" pnpm --filter @charcuterie/agent-benchmark bench \
  --agent claude --tools playwright --runs 3 --out results.json
```

Set `CHROMIUM` to the browser's absolute executable path if it has a different name.
Use the version recorded in the baseline for comparable results. The runner pins the
Sonnet model and uses a 1280 × 900 headless browser. It runs trials in series, starting
an isolated browser profile, an empty agent working directory, and a fresh loopback
Vite server for each trial. The browser tool set allows navigation, snapshots, clicks,
typing, and key presses. It uses explicit inline snapshots for page text. With no `--out`, the runner writes `results.json` to a
temporary directory and prints its path.

For a local container that cannot launch Chromium with its sandbox, set
`BENCHMARK_CHROMIUM_NO_SANDBOX=1` for the loopback fixture. The report records
whether the Chromium sandbox was enabled.

To try the screen by hand after building the library, run
`pnpm --filter @charcuterie/agent-benchmark dev` and open the printed loopback URL.
Run the checker unit test with `pnpm --filter @charcuterie/agent-benchmark test:checker`.
CI runs this command without launching the fixture, an agent, or a browser for the benchmark.

## Metrics

- **Tool calls** count Claude Code's tool-use requests, including navigation and failed calls.
- **Tool output characters** count the UTF-16 code units of text in tool results, including errors.
- **Wall time** spans Claude Code's launch through process exit. Vite startup is outside that window.
- **Input tokens** include cache reads and cache writes. **Total tokens** include input and output.
- **Cost** is Claude Code's reported USD estimate. Subscription charges may differ.
- **Correctness** requires exactly one recorded save that matches the full expected state.
  Member order and unchanged fields are part of that state.
- **Status** records agent process failures and timeouts separately from correctness. Metrics
  missing from Claude Code's final result are `null`. A median is `null` when any trial
  lacks that metric.

The runner reports each trial, the medians, and the number of correct trials. The
JSON contains metrics and versions. It excludes transcripts, credentials, and local paths.

## Add a tool set

Register another `ToolSet` in [toolSets.ts](harness/toolSets.ts). Implement
`versions()` with public version identifiers and `configure(url)` with the MCP
server definitions and exact Claude tool names to allow. The bridge adapter can
expose `snapshot`, `query`, and `act` through its own MCP server. Its actions
should go through the same fixture controls and Save action so the saved state
remains comparable. The runner passes the same URL format, task text, and system
prompt to every tool set and scores the save independently of the tool responses.

To compare an agent CLI, implement the `Agent` interface in
[claude.ts](harness/claude.ts), then register it in [run.ts](harness/run.ts).
Keep the prompt, trial isolation, scoring, and measurement definitions fixed when
comparing tools.
