---
title: "Batched social reads: one listing per pass, not per-post reads"
status: current
date: 2026-10-15
area: Outside
replaces: []
replaced_by: []
covers: [packages/starling/inbound/src/restate/social.ts]
verified: 7afacfa8b
sources: [designs/2026-10-15-fetch-budget.md]
---
## Problem

Two timer loops read our own posts one at a time: X hit its cap, LinkedIn returned 429s.

## Options

Not recorded.

## Choice

Each pass reads one listing per platform (X timeline, YouTube `videos.list` with 50 ids, Instagram media with 100 posts), then reads comments only for posts whose count moved. Reddit's multi-sub, paged-to-cursor read is the model. Same freshness, a fraction of the calls.

## When to switch

Not recorded.
