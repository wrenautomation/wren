---
title: "Feature flags in Postgres: ordered rules, kill switch, lander edge copy"
status: current
date: 2026-10-06
area: Run
replaces: []
replaced_by: []
covers: [packages/core/src/flags.ts]
verified: 7afacfa8b
sources: [designs/2026-10-06-flags-experiments-surveys-heatmaps.md]
---
## Problem

Flags, experiments and surveys, at $0 on the stack we have.

## Options

- A: own `flags` table in Postgres: ordered rules, hashed percent, kill switch, edge copy for the lander (picked): $0, one store, History and Undo from the CLI.
- B: a self-hosted flag server (Unleash, Flagsmith, GrowthBook): SDKs and an admin UI built, but another service and database to run beside Postgres.
- C: a hosted service (LaunchDarkly, PostHog flags): no ops, but a monthly bill and flags off our stack.

Backfilled 12-03 from the card's own constraints; the design docs kept no comparison.

## Choice

One `flags` table: variants, ordered rules (roles, clients, people, a hashed percent; first match wins), a default and `killed`. The portal gets flags in the session; wren pushes site flags to the lander's edge config. The CLI is the only writer, with History and Undo.

## When to switch

Not recorded.
