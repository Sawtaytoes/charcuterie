# Monitors are drawn where they stand and named by place

Status: Accepted
Date: 2026-12-30
Type: API
Supersedes: None
Superseded by: None

## Decision

1. **`DisplayMap` in `@charcuterie/ui` draws a computer's monitors where they stand.** With
   `onChoose` it is a `role="radiogroup"` with roving focus in reading order. Without it, it is a
   list that nobody can press.
2. **Each monitor is named by its place**: "Left", "Center", "Top", "Bottom right". The primary
   monitor sets the main row. Every name is unique in its arrangement. In one row, a name follows
   the order in the row, not the side of the primary monitor: with the primary at the far left of
   four, the one beside it is "Left".
3. **The names come from `nameDisplayPositions` in `@charcuterie/logic/core`**, which has no React,
   so a native menu, a server, or a log line says the same words as the map.
4. **The place is drawn first.** The model and the state are drawn when the monitor has room. All
   three are always in the accessible name and the tooltip, even for a monitor too small for words.
5. **Positions are physical.** The map uses `left` and `top`, and "left" means the person's left in
   a right-to-left interface too.

## Context

Two desktop apps listed monitors by model name or by a number of their own. Two monitors of the
same model had the same name, and the numbers did not match the ones that Windows shows.

## Why

- A person already knows where each monitor is. A model name or a number has to be looked up.
- The operating system gives an app every monitor's rectangle, so the picture needs no setup.
- One naming function keeps the map and an app's menus in agreement.

## Evidence

Owner, 2026-12-30:

> I think we can be better about naming displays. I don't know which is which. Saying "right" and
> "left" would be good based on the placement.

> Even this view would be better because it represents what I see.

- Code: `packages/logic/src/core/nameDisplayPositions.ts` and `packages/ui/src/DisplayMap/`, with
  their tests.
