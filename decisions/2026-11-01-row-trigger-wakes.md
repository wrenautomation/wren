---
title: "Postgres row triggers wake loops; one loop object per workspace"
status: current
date: 2026-11-01
area: Runtime
replaces: []
replaced_by: []
covers: [apps/worker/src/wake.ts]
verified: 7afacfa8b
sources: [designs/2026-11-01-loop-calls.md, designs/2026-10-11-push-not-poll.md]
---
## Problem

23k Lambda calls a day, mostly empty passes; per-workspace loops cost ~900 calls a day per client.

## Options

- A: one object per workspace, slower nets (picked).
- B: one loop walks every workspace: one slow client holds the rest.
- C: nets wake only changed workspaces: date rules change with no row.

## Choice

Row triggers with `WHEN OLD IS DISTINCT FROM NEW` NOTIFY; the box wakes the owner's loop. Reconciliation polls run slow (Segments 60 min) as the net. Demo workspaces skip the nets. A pass reads the clock inside its run: 2 calls, not 3.

## When to switch

Client count makes per-workspace passes costly again: C.
