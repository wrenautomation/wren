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

- A: bounded waits plus one reviver every 10 min that classes each loop alive or dead from its state and open calls (picked).
- B: a heartbeat lease per loop; a missed beat restarts it: the standard, but each loop must beat, and a loop parked in a wait can keep beating.
- C: a supervisor that restarts a loop when it exits (OTP style): catches a crash, not a hang with no exit, which was this failure.

Backfilled 12-03 from the card's own constraints; the design docs kept no comparison.

## Choice

A pass waits on a publish at most 15 min, then moves on and checks the call next pass. `LoopRevive/all` every 10 min classes each running loop alive or dead from its state and open calls, and restarts dead ones.

## When to switch

Loops become schedules (`rt.schedules`): then the reviver has nothing to watch.
