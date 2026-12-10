---
title: "Remote turn: the box loads and finishes, Lambda runs only code"
status: current
date: 2026-11-09
area: Runtime
replaces: []
replaced_by: []
covers: [packages/runtime/src/pg/wire.ts, packages/runtime/src/pg/executor.ts]
verified: 7afacfa8b
sources: [designs/2026-11-09-own-runtime.md]
---
## Problem

Lambda's own Postgres trips through PgBouncer added ~30 ms to every turn.

## Options

- A: box loads the row, sends it in the invoke, writes the outcome (picked).
- B: Lambda in the VPC: NAT ~$32/month.
- C: load as one SQL function: keeps half the gap.
- D: accept +30 ms: every portal call slower than today.

## Choice

Codec `wire.ts`. The box loads the [turn](../how-it-works/durable-turns.md) and writes its outcome. Lambda goes to Postgres only for `ctx.run` results and lease renewals. A payload over 5 MB, or an old build, falls back to the Lambda-side load.

## When to switch

Lambda moves into the VPC for another reason: then B is free.
