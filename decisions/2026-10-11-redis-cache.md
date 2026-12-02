---
title: "Redis read-through cache on the box; Postgres stays the truth"
status: dropped
date: 2026-10-11
area: Runtime
replaces: []
replaced_by: []
covers: [packages/runtime/src/pg/schema.ts]
verified: 7afacfa8b
sources: [designs/2026-10-11-cache.md, designs/2026-11-09-own-runtime.md]
---
## Problem

Save repeat reads without a value that lives only in a cache.

## Options

- ElastiCache: costs money.
- Valkey: ran 10-11 to 10-30.
- Redis 8 self-hosted (picked).

## Choice

Read-through with TTL, invalidate on write, never write-back, never a secret, no disk; a down cache is a miss.

## When to switch

Dropped 11-09 with the runtime move: Restate's admin cache was its only steady user. `rt.cache` (UNLOGGED) exists; nothing reads it.
