---
title: "RUM-style latency: p50/p90/p99 per route from real calls"
status: current
date: 2026-11-13
area: UI
replaces: []
replaced_by: []
covers: [packages/core/src/console/speed.ts, packages/runtime/src/pg/schema.ts]
verified: 7afacfa8b
sources: [designs/2026-11-13-portal-speed.md]
---
## Problem

Find slow portal routes from the numbers people feel.

## Options

- A: a speed page from real traffic (picked): prod volumes, no load sent.
- B: load tests in CI on a synthetic database: noisy runners, unreal volumes, 158 routes need inputs.
- C: a synthetic probe against prod: load for data real calls already give.

## Choice

`rt_admin.call_speed` reads `rt.invocations` (created, started, completed): per route, calls and p50/p90/p99, split into queue wait and run time. Quiet routes show few calls.

## When to switch

Not recorded.
