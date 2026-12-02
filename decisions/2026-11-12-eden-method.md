---
title: "Creator index: tracked creators and daily counts in wren Postgres"
status: current
date: 2026-11-12
area: Data
replaces: []
replaced_by: []
covers: [packages/research/src/creators.ts, apps/cli/src/creator.ts]
verified: 7afacfa8b
sources: [designs/2026-11-12-eden-method.md]
---
## Problem

Find posts that beat their creator's usual draw; the feed and score stand on where creators live.

## Options

- A: all in wren Postgres (picked).
- B: a Weaver files ledger, one standing run per niche: JSONL on the Mac, so the portal cannot read it; no IG, X or Threads source.
- D: the list in Canon, posts in Postgres: two stores for one fact.

## Choice

Ranked: one place per fact, portal and agents read the same rows, counts over time, his reasons kept, reads under site caps. `tracked_creators` on `social_handles`; posts as `platform_objects` roles; counts and followers per day. One `scoreOf` gives the multiple over a creator's usual draw. A useful creator is promoted into Canon.

## When to switch

Not recorded.
