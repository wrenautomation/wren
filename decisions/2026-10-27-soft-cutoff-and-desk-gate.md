---
title: "Post age: per-platform half-life with momentum, not a fixed window"
status: current
date: 2026-10-27
area: Outside
replaces: []
replaced_by: []
covers: [packages/starling/outbound/src/reach-posts/draft.ts, packages/starling/outbound/src/components.ts]
verified: 7afacfa8b
sources: [designs/2026-10-27-soft-cutoff-and-desk-gate.md]
---
## Problem

A fixed 72-hour cutoff dropped a viral post the day it still paid; an offline Mac cost ten-minute waits.

## Options

- 1: fixed window: drops late viral posts.
- 2: half-life with momentum (picked).
- 3: a learned yield-by-age model: no data yet.

## Choice

Timing points fade on a per-platform half-life (X 8 h to YouTube 720 h); pace adds 0 to 14 points, so `minFit` 70 keeps its meaning. A guard of 4 half-lives drops dead posts. Desk off: one status ask before the pass (1-minute limit); no answer means no reads and nothing marked read, drafts still run.

## When to switch

Enough comment data to fit a model: option 3.
