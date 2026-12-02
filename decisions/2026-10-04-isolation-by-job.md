---
title: "Transaction isolation by job: Serializable decides, Read Committed claims"
status: current
date: 2026-10-04
area: Data
replaces: []
replaced_by: []
covers: [packages/db/src/isolation.ts]
verified: 7afacfa8b
sources: [designs/2026-10-04-postgres-isolation.md]
---
## Problem

Read-decide-write transactions double-posted; one level everywhere breaks queue claims.

## Options

- Serializable everywhere: ~1,000 autocommit sites can abort; `SKIP LOCKED` claims throw.
- Repeatable Read everywhere: same retries, still write skew.
- A level per transaction by its job (picked).

## Choice

Level 4 (Serializable) for read-decide-write (money, experiments, bookings, settings), with one retry helper. Level 3 (Repeatable Read) read-only for reads whose numbers must agree. Level 2 (Read Committed) for `SKIP LOCKED` claims, compare-and-swap updates, appends. Every transaction names its level through a helper; a test fails on a bare `.transaction(`. `idle_in_transaction_session_timeout` 2 min.

## When to switch

Not recorded.
