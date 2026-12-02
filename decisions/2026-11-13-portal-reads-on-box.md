---
title: "Read lane: portal reads run on the box, never cold"
status: current
date: 2026-11-13
area: Runtime
replaces: []
replaced_by: []
covers: [apps/worker/src/rt.ts, packages/portal-routes/src/index.ts]
verified: 7afacfa8b
sources: [designs/2026-11-09-own-runtime.md]
---
## Problem

Lambda cold starts (p50 3.9 s) made the portal's p90 3.5 s.

## Options

- A1: a box read lane by route list (picked).
- A2: whole consoles on the box: writes beside Postgres.
- A3: the caller names the lane: any bearer could load the box.

## Choice

A third box dispatcher, 8 slots, takes rows whose `service/handler` is a portal read (`@wren/portal-routes`, shared with the portal Worker). Writes and loops stay on Lambda.

## When to switch

Box CPU or memory tight beside Postgres: move reads back and cut cold starts instead.
