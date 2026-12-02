---
title: "Failed social acts park per post; a per-pass breaker holds the act"
status: current
date: 2026-10-29
area: Outside
replaces: []
replaced_by: []
covers: [packages/starling/outbound/src/reach-posts/acts.ts, packages/starling/outbound/src/schema.ts]
verified: 7afacfa8b
sources: [designs/2026-10-29-act-parking.md]
---
## Problem

A failed like or follow left the post unmarked, so each pass retried it: one target got 21 sends.

## Options

- A: fail counts on `reach_posts`, park at 2, plus a breaker (picked).
- B: a shared `act_parks` table for every send path: an abstraction ahead of need.
- C: breaker only, no schema: one bad target still gets a send a day.

## Choice

Ranked: no repeat sends to one person, a broken flow stops the same day, least new surface. Park after `ACT_TRIES` (2) failures. `ACT_BREAK` (3) failures in a row, or a login or block code, open a circuit breaker on `<platform> <act>` until UTC midnight, when the caps reset. A `cap 0` answer holds the same way.

## When to switch

When a second send path needs parking: B.
