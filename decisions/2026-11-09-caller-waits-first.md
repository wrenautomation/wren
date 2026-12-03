---
title: "Lambda lane priority: rows a caller waits on take all slots"
status: current
date: 2026-11-09
area: Runtime
replaces: []
replaced_by: []
covers: [packages/runtime/src/pg/store.ts, apps/worker/src/rt.ts]
verified: 7afacfa8b
sources: [designs/2026-11-09-own-runtime.md]
---
## Problem

Portal calls shared 6 Lambda slots with loop bursts: 41 to 208 throttles a day.

## Options

- A: one wider lane: a burst still queues portal calls.
- B: two fixed lanes: idle slots wasted.
- C: `caller_waits` column; [bulkhead lane](../how-it-works/dispatcher-lanes.md): waited rows up to 5, the rest up to 3 (picked).
- D: consoles on the box: against "use free Lambda".

## Choice

A door call and its children are `caller_waits`; sends and delayed calls are not. Two dispatchers share one slot counter (width 5). Backpressure: a throttled invoke requeues in 2 s with no failure counted.

## When to switch

Portal P99 under load still bad: raise the width or move more reads to the box.
