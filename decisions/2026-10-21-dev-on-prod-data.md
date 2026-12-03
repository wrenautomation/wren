---
title: "Dev server on prod reads: real Worker in Vite, writes fail closed"
status: current
date: 2026-10-21
area: Run
replaces: []
replaced_by: []
covers: [apps/portal/src/dev.ts]
verified: 7afacfa8b
sources: [designs/2026-10-21-dev-loop.md]
---
## Problem

UI bugs show on messy prod data, not on fixtures.

## Options

- A: the real Worker in Vite against prod reads, writes fail closed (picked): UI bugs show on real, messy data.
- B: fixtures and seeded data: safe, but clean data hides the bugs that real records show.
- C: a nightly anonymized copy of prod: real shapes with no live link, but a pipeline to keep, and it is a day old.

Backfilled 12-03 from the card's own constraints; the design docs kept no comparison.

## Choice

`pnpm dev` runs the portal Worker inside Vite (`@cloudflare/vite-plugin`) against prod reads, with no local database. Only when `WREN_DEV=1` on localhost. A fail-closed guard refuses every write but a short list; `WREN_DEV_WRITES=1` lets writes through. The token comes from SSM into the process env, never a file.

## When to switch

Not recorded.
