---
title: "Pull workers: the desk long-polls the door to claim calls"
status: current
date: 2026-11-09
area: Runtime
replaces: []
replaced_by: []
covers: [packages/runtime/src/pg/pull.ts, packages/runtime/src/pg/door.ts]
verified: 7afacfa8b
sources: [designs/2026-11-09-own-runtime.md]
---
## Problem

Restate pushed desk calls to the Mac through a tunnel; the Restate server had to go.

## Options

- A: desk is a pg worker: npm package + a Postgres role on the Mac.
- B: remote turn protocol: the most new code.
- C: claim, renew, finish over the door; handler runs as a plain function (picked).
- D: keep Restate for the desk: the Restate server and the desk tunnel stay.

## Choice

`POST /rt/register|claim|renew|finish`; claim [long-polls](../how-it-works/dispatcher-lanes.md) 25 s on `NOTIFY rt_wake`. No per-step journal on the desk: a rerun starts the handler again; the send journal keeps writes once. Calls wait in Postgres while the Mac sleeps. No inbound port, no new package or credential.

## When to switch

A pulled worker needs per-step replay: then B.
