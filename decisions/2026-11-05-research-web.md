---
title: "Research web on sigma.js and graphology, beside React Flow"
status: current
date: 2026-11-05
area: UI
replaces: []
replaced_by: []
covers: [packages/ui/src/graph/map-canvas.tsx, packages/ui/src/graph/index.tsx]
verified: 7afacfa8b
sources: [designs/2026-11-05-research-web.md]
---
## Problem

Every research run and source on one canvas; React Flow ran at 8 FPS at 5k nodes.

## Options

- A: sigma.js 4 + graphology: WebGL, labels, picking and camera built in (picked).
- B: cosmos.gl: 1M+ nodes, but a live layout moves nodes.
- C: deck.gl graph layers: community fork, layout is ours.
- D: React Flow only: dies at a few thousand nodes.

## Choice

Ranked: daily use, fixed positions, 100k nodes, demo look. `MapCanvas` loads lazily beside `GraphCanvas`, so the graph kit stays the one door. Layout: a radial tree per run, islands on a grid, shared hubs between.

## When to switch

A ledger past ~500k nodes: B.
