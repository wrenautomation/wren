---
title: "Own durable runtime: Postgres journal, dispatcher pushes turns to Lambda"
status: current
date: 2026-11-09
area: Runtime
replaces: [2026-10-05-restate-self-host]
replaced_by: []
covers: [packages/runtime/src/pg/executor.ts, packages/runtime/src/pg/dispatcher.ts, packages/runtime/src/pg/schema.ts]
verified: 7afacfa8b
sources: [designs/2026-11-09-own-runtime.md]
---
## Problem

One store for workflow state and data, compute inside the free Lambda tier, fewer servers, no handler rewrite.

## Options

- A: DBOS on the box: compute in a polling process, Lambda unused.
- B: own runtime: Postgres journal + dispatcher → Lambda, Restate's API kept (picked).
- C: pg-boss + own journal: needs the same dispatcher.
- D: stay on Restate, drop Redis: two stores remain.
- AWS Lambda durable functions: state in AWS, not self-hostable.

## Choice

`@wren/runtime` keeps Restate's SDK shape (`service`, `object`, `ctx.run`, awakeables), so the move was an import swap. Tables `rt.invocations`, `rt.journal`, `rt.state`. A turn [replays the journal](../how-it-works/durable-turns.md); a kind or name mismatch pauses the run. Writes flush in one fenced transaction per step. Claim `SKIP LOCKED` with a [lease and a fence](../how-it-works/leases-and-fencing.md); one exclusive run per object key. Restate's [retry defaults](../how-it-works/retries-and-dead-letters.md). Three [lanes](../how-it-works/dispatcher-lanes.md) claim turns. Proved by a conformance suite run on both runtimes, crash points at every boundary, a determinism lint. Restate and Redis gone 11-09.

## When to switch

Run volume past what one Postgres claims (low millions a day), or a need for multi-region: look at a hosted engine or a Postgres cluster.
