---
title: "Adapter per root, run where its data lives; cross-host routes hand off"
status: current
date: 2026-11-12
area: UI
replaces: []
replaced_by: []
covers: [packages/core/src/paths.ts, apps/cli/src/paths.ts]
verified: 7afacfa8b
sources: [designs/2026-11-12-explorer.md]
---
## Problem

Weaver's data is on the Mac; Canon and Vireo are on the server; folders mix both.

## Options

- A: all adapters on the server: cannot reach `weaver serve`.
- B: all in the portal: the CLI needs a copy.
- C: a tree API per product: three APIs that drift.
- D: one module per adapter, run where its data is (picked).

## Choice

Canon and Vireo run on the server (`paths/*`, `wren:team`); Weaver runs in the browser and the CLI against `weaver serve`. A route that crosses hosts walks until a step's home is far, then sends that home plus the rest as one call (`across`, `rooted`). Agents read the same tree: `wren paths ls|tree|cat|find` (JSON), or `wren paths export` to folders for `rg` (no symlinks).

## When to switch

Not recorded.
