---
title: "Turbo remote cache + Postgres template DB: CI reruns only changed work"
status: current
date: 2026-10-17
area: Run
replaces: []
replaced_by: []
covers: [turbo.json, packages/db/src/testing.ts, deploy/turbo-cache/deploy.sh]
verified: 7afacfa8b
sources: [designs/2026-10-17-ui-workbench-and-fast-ci.md]
---
## Problem

Integration took 12–25 min, mostly work it had already done.

## Options

- A: Turbo's self-hosted remote cache plus a migrated Postgres template that each test file clones (picked): reruns skip done work; a clone takes milliseconds.
- B: a hosted cache (Vercel Remote Cache, Nx Cloud): the same skip, but build outputs sit with a vendor.
- C: a Testcontainers database per file: full isolation, but a container start and a migration per file, which was the 12–25 min.

Backfilled 12-03 from the card's own constraints; the design docs kept no comparison.

## Choice

Turbo's self-hosted remote cache is the one skip mechanism; task inputs are narrowed so a docs commit hits. One Postgres per run: `wren_template` is migrated once, and each test file clones it instead of starting a container and migrating.

## When to switch

Not recorded.
