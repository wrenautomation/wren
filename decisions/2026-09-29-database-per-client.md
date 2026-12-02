---
title: "Tenancy: one Postgres database and one login per client"
status: current
date: 2026-09-29
area: Data
replaces: []
replaced_by: []
covers: [packages/db/src/clients.ts]
verified: 7afacfa8b
sources: [designs/2026-09-29-client-reactivation.md, designs/2026-09-30-client-isolation-and-audit.md]
---
## Problem

Hold many businesses' data with no chance one client's query reads another's.

## Options

- A branch per client: every fix merged N times.
- A `client_id` column: touches every table and query; one missed filter leaks.
- A schema per client: migrations name `public` outright.
- A database per client (picked).

## Choice

`wren_client_<id>`, the same migrations as main. The registry is main's `clients` table (names never in git). The login's password is an HMAC of main's, so no new secret; it may open only its own database. Pools `max: 2`, cached per process. Loop keys `<client>/<unit>`. Offboarding is `DROP DATABASE`. The worker still holds main's URL: this guards against bugs, not a stolen worker.

## When to switch

Hundreds of clients exhaust connections: pool through PgBouncer per database, or move to a column with row security.
