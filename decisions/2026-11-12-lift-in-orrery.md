---
title: "Pure fold functions: Orrery lifts edges to the nearest open box"
status: current
date: 2026-11-12
area: UI
replaces: []
replaced_by: []
covers: [packages/ui/src/explorer-map.tsx, packages/ui/src/metro/fold.ts]
verified: 7afacfa8b
sources: [designs/2026-11-12-explorer.md]
---
## Problem

A link into a closed box must draw to that box, in the metro map, Explorer and later maps.

## Options

- A: pure functions beside the tree: `lift`, `bundle` (picked).
- B: a graph object through every step: `nest` cannot route between containers.
- C: lift stays in wren: one copy per map.
- D: no lift, lay out every hidden item: seconds per fold on Canon.

## Choice

`FoldEdge {id, from, to, rel?}`; `lift(edges, open, parentOf)` gives each edge its shown ends; `bundle` merges lines with the same ends. Runs where the adapter runs, so the server sends lines, not raw edges. Payload grows with what shows.

## When to switch

Not recorded.
