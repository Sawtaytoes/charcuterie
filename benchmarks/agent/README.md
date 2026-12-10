# Agent benchmark

Measure what it costs an agent to finish one project settings task on Charcuterie.
The fixture uses the library's public components, including tabs, repeated member
rows, a confirmation dialog, and a closed notification section. The design follows
the [UI SDK agent benchmark](https://github.com/vercel-labs/ui/tree/main/benchmarks/agent).
See [the browser baseline](RESULTS.md) and [the fixture after saving](../../docs/images/agent-benchmark-notifications-after-save.png).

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
Sonnet model and uses a 1280 x 900 headless browser. It runs trials in series, starting
an isolated browser profile, an empty agent working directory, and a fresh loopback
Vite server for each trial. The browser tool set allows navigation, snapshots, clicks,
typing, and key presses. This arm deliberately passes `--snapshot-mode none`. The
Playwright MCP default is `full`. In pilot runs with Claude Code 2.1.332, action
snapshots appeared as links to files. The chosen mode keeps page text in explicit,
inline snapshot results so the agent can read it through the allowed tools.

The runner uses `--effort medium`, a 60-turn cap, a $1 estimated cost cap, and a 300 s
timeout per trial. The committed baseline used a 180 s timeout. With no `--out`,
the runner writes `results.json` to a temporary directory and prints its path.

For a local container that cannot launch Chromium with its sandbox, set
`BENCHMARK_CHROMIUM_NO_SANDBOX=1` for the loopback fixture. The report records
whether the Chromium sandbox was enabled.

To try the screen by hand after building the library, run
`pnpm --filter @charcuterie/agent-benchmark dev` and open the printed loopback URL.
Run the checker unit test with `pnpm --filter @charcuterie/agent-benchmark test:checker`.
CI runs this command without launching the fixture, an agent, or a browser for the benchmark.
The root `playwright` 1.63.0 pin keeps browser-mode Vitest on the stable Playwright release
instead of resolving the alpha version that Playwright MCP brings in.

## Measure the bundle size

`size/controls.html` renders one of each control the agent bridge registers, with no
provider. `size/pickers.html` renders a `Picker` and a `CatalogPicker`, with no provider. To
measure them and the settings screen, run these commands from the repository root:

```sh
pnpm build
pnpm --filter @charcuterie/agent-benchmark size
```

The command builds each screen with Vite in production mode and prints its JavaScript in
bytes, uncompressed and gzipped at level 9. To measure a change to one component without
rebuilding the library, add `--source` to that command. It builds the library from source,
so compare those figures only with other `--source` figures.

To measure what the agent bridge's seam costs a page that renders no provider, add
`--without-seam`. The build then resolves `@charcuterie/logic/agent/react` to
`size/noSeam.ts`, which does nothing, and prints `isWithoutSeam: true` beside each figure. The
difference from a plain build is the seam's code and the agent code that the bundler drops
with it. A component's descriptor builder stays, since the component still passes it.

```sh
node size/measure.ts --without-seam index.html size/controls.html size/pickers.html
```

Run it from `benchmarks/agent`, after `pnpm build`.

## Metrics

- **Tool calls** count Claude Code's tool-use requests, including navigation and failed calls.
- **Tool output characters** count the UTF-16 code units of text in tool results, including errors.
  `toolOutputChars` counts what the model received, which can be smaller when Claude Code
  replaces a large result with a file preview.
- **Wall time** spans Claude Code's launch through process exit. Vite startup is outside that window.
- **Input tokens** include uncached input, cache reads, and cache writes, which future reports also store separately.
  **Total tokens** include input and output. Future reports also record the model keys from Claude Code's `modelUsage`.
- **Cost** is Claude Code's reported USD estimate. Subscription charges may differ.
- **Correctness** requires a completed run with exactly one recorded save that matches the full expected state.
  Member order and unchanged fields are part of that state.
- **Status** records agent process failures and timeouts separately from correctness. Metrics
  missing from Claude Code's final result are `null`. A median is `null` when any completed trial
  lacks that metric.

The runner reports completed trials and failed trials separately. It calculates medians and
counts correct saves across completed trials. The JSON contains metrics and versions. It excludes transcripts, credentials, and local paths.

## Limits

The task names exact UI labels. This makes label-addressed tools easier to use than
they may be in real tasks. A future task can use less specific wording.

## Adding a tool set

Register another `ToolSet` in [toolSets.ts](harness/toolSets.ts). Implement
`versions()` with public version identifiers and `configure(url)` with the MCP
server definitions, exact Claude tool names to allow, and a `promptAddendum` for
instructions specific to those tools. The bridge adapter can
expose `snapshot`, `query`, and `act` through its own MCP server. Its actions
should go through the same fixture controls and Save action so the saved state
remains comparable. The runner shares the URL format, task text, and common system
instructions, and inserts each tool set's own addendum. Scoring uses the captured save.

Fixture options and a shared `vite.config.ts` for a second tool set belong to bridge phase 9.

To compare an agent CLI, implement the `Agent` interface in
[claude.ts](harness/claude.ts), then register it in [run.ts](harness/run.ts).
Keep the prompt, trial isolation, scoring, and measurement definitions fixed when
comparing tools.
