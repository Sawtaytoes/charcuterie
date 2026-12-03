# The agent benchmark scores one complete project settings save

**Status:** Accepted
**Date:** 2026-12-03
**Type:** Testing
**Supersedes:** —
**Superseded by:** —

## Context

Charcuterie needs a browser-tool baseline before it can measure the effect of a
structured agent bridge. A project settings task exercises ordinary controls,
repeated rows, and a section the agent must open first.

## Decision

Use the same fixture, task, and checker across tool sets. A run is correct when
the page submits exactly one save and its entire settings object matches the
expected state. The checker includes unchanged members and notification settings.
The runner records tool calls, returned text, wall time, tokens, and cost as
separate measurements.

Keep the benchmark in a private workspace package. Run the checker unit test in
CI and run agent trials on demand.

## Why

A full-state check catches changes to the wrong member or notification channel.
One fixture and one task make it possible to measure the cost of changing the
tool set while keeping the user workflow the same.

## Evidence

- [Benchmark instructions](../../benchmarks/agent/README.md)
- [UI SDK agent benchmark](https://github.com/vercel-labs/ui/tree/main/benchmarks/agent)
