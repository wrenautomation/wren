---
title: "Central job queue: `rt.invocations` is the queue, schedules and pauses on it"
status: current
date: 2026-11-27
area: Runtime
replaces: []
replaced_by: []
covers: [packages/runtime/src/pg/schedules.ts, packages/runtime/src/pg/pauses.ts, packages/runtime/src/cli/jobs.ts]
verified: 7afacfa8b
sources: [designs/2026-11-27-central-queue.md]
---
## Problem

Six control planes (rt, unit holds, profile reserves, launchd, toggle.sh, SQLite runner); stopping one job took 4 tools.

## Options

- A: central orchestrator on rt (picked).
- E: one CLI, an adapter per plane: launchd stays a scheduler.
- B: broker as the queue: two stores, needs an outbox.
- C: Hatchet: rewrite ~850 `ctx.run` sites, Lambda unused.

## Choice

One table is the truth; workers claim only through it (fenced UPDATE). `rt.schedules` + a scheduler on the box (30 s, croner; one pass at a time across nodes by a `pg_try_advisory_xact_lock` mutex). `rt.pauses` acts per layer: a loop pass returns early, a unit hold skips a part, the door refuses a held desk call at claim. `wren jobs list|pause|resume|trace`.

## When to switch

Scheduler load past one node: add a leader lock and more nodes; the claim already scales with `SKIP LOCKED`.
