---
title: "Pipeline schema: append-only offer, funnel and journey versions per workspace"
status: current
date: 2026-10-18
area: Data
replaces: []
replaced_by: []
covers: [packages/pipeline/src/schema.ts, packages/pipeline/src/journeys.ts]
verified: 7afacfa8b
sources: [designs/2026-10-18-journeys.md]
---
## Problem

Offers, terms, funnels and deals need versions and per-person journeys in the same transaction as their events.

## Options

- XState: rejected in the framework vet.
- `@wren/pipeline` on drizzle rows + executor workflows (picked).

## Choice

Schema `pipeline` in every workspace database. Version tables are append only (`never_edited` trigger). A funnel version is a generated executor workflow; a stage arrival is an event with subject `journey:<uuid>`, once per stage by a unique index. `@wren/deals` folded in.

## When to switch

Not recorded.
