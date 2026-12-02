---
title: "Deploy handover: `rt.box_builds`, newest started build takes new rows"
status: current
date: 2026-11-09
area: Runtime
replaces: []
replaced_by: []
covers: [packages/runtime/src/pg/schema.ts, apps/worker/src/rt.ts]
verified: 7afacfa8b
sources: [designs/2026-11-09-own-runtime.md]
---
## Problem

A box slot must learn it was superseded without Restate's admin API.

## Options

- A: `rt.box_builds` row per build, polled every 10 s (picked).
- B: advisory lock: moves only when the old connection drops.
- C: deploy.sh tells the old slot: a dead CI run leaves two live slots.
- D: LISTEN/NOTIFY: lost across a reconnect.

## Choice

Each slot upserts its build and start time; the newest takes new rows; the old one finishes its own rows and stands down. A failed new build hands back when the live slot restarts.

## When to switch

Instant handover needed: add NOTIFY on top of the table.
