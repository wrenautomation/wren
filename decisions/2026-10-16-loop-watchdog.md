---
title: "Loop watchdog: bounded waits, one reviver restarts dead loop chains"
status: current
date: 2026-10-16
area: Runtime
replaces: []
replaced_by: []
covers: [packages/core/src/loop-watch.ts, packages/core/src/restate/loop.ts]
verified: 7afacfa8b
sources: [designs/2026-10-16-loop-watchdog.md]
---
## Problem

A loop waited forever on a paused child call, holding its key lock; nothing noticed for hours.

## Options

Not recorded.

## Choice

A pass waits on a publish at most 15 min, then moves on and checks the call next pass. `LoopRevive/all` every 10 min classes each running loop alive or dead from its state and open calls, and restarts dead ones.

## When to switch

Loops become schedules (`rt.schedules`): then the reviver has nothing to watch.
