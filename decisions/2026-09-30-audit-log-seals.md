---
title: "Audit log: row triggers write `audit_events`, chained into hash seals"
status: current
date: 2026-09-30
area: Data
replaces: []
replaced_by: []
covers: [packages/db/src/audit/install.ts, packages/db/src/audit/schema.ts]
verified: 7afacfa8b
sources: [designs/2026-09-30-client-isolation-and-audit.md, designs/2026-10-06-db-design.md]
---
## Problem

Know who changed which row, when and from where, and see a later edit of the log.

## Options

- A: Postgres row triggers into `audit_events`, hash-chained (picked): every write path is caught, raw SQL too; an edit of the log breaks the chain.
- B: audit calls in app code: more context per event, but a missed call or a raw SQL write leaves no trace.
- C: CDC from the WAL (Debezium) or pgaudit into a separate log: no trigger cost on writes, but a second system to run, and no actor unless the app sets one.

Backfilled 12-03 from the card's own constraints; the design docs kept no comparison.

## Choice

Every database. Insert logs the key; update the changed columns, old and new; delete the whole old row. Actor from the session (`acting.ts`). Rows form a hash chain (tamper-evident log), so an edit shows. Machine-written tables are left out (10-06).

## When to switch

`audit_events` passes ~10M rows: partition it by month.
