---
title: "Dispatcher lanes: box, read and Lambda lanes in one worker, Macs pull over the door"
covers: [apps/worker/src/rt.ts, packages/runtime/src/pg/dispatcher.ts, packages/runtime/src/pg/registry.ts]
verified: 2500e1e8c
---
## In one line

One box worker runs three claim loops (box lane 6, read lane 8, Lambda lane 5); Macs claim their services over the door. The Lambda lane keeps 2 of its 5 slots for rows a caller waits on.

## The pattern

Competing consumers on one Postgres queue, split into lanes (bulkheads) by where a turn runs and who waits on it. Push wake by `LISTEN/NOTIFY`, poll as the fallback. Reference: [Microsoft, bulkhead pattern](https://learn.microsoft.com/en-us/azure/architecture/patterns/bulkhead).

## How it works here

1. **Handler kinds** (`registry.ts`). 0 service (no key, parallel), 1 exclusive object (one run per key, FIFO), 2 shared object (reads, no lock), 3 workflow. The kind decides the key lock at claim ([leases](leases-and-fencing.md)).
2. **Box lane.** `BOX_SERVICES`, concurrency 6, in-process, pinned to this build (`strict`).
3. **Read lane.** The portal's reads (`PORTAL_READS`), 8 slots in-process: no Lambda cold start on a page (median read 12 ms).
4. **Lambda lane.** Everything else, one Lambda invoke per turn, pinned to a version ARN. Width `WREN_RT_LAMBDA_CONCURRENCY` (5) under the function's reserved 6. Rows with `caller_waits` (portal, webhooks) claim first; background rows take at most width − 2.
5. **Door.** Macs (autobrowse's desk, the host agent) long-poll `/rt/claim`, then `/rt/renew` and `/rt/finish`. Each token's grant names the services it may pull.
6. **Wake.** Each loop listens on `rt_wake`; else it sleeps until the next `run_at` or lease end, capped at `pollMs`.
7. **Slots.** On deploy the newest build takes new rows; an older slot finishes its own and checks every 10 s whether it is superseded.
8. **Schedules.** One pass every 30 s, under `pg_try_advisory_xact_lock` so only one box submits each tick.

## Edge cases

- **Burst of background work.** It fills at most 3 Lambda slots; a portal click still gets one.
- **Handler not in this build.** The row is unpinned for another build (`unpin`), else fails.
- **Priority.** `claim` takes due rows by `priority DESC, run_at` (door `?priority=-10..10`, default 0; a retry or release keeps it). A not-yet-due high row blocks nothing. On one key the head is `priority DESC, created_at` (still one holder per key).
- **Connections.** The box connects direct (prepared statements); Lambda through PgBouncer in transaction mode.

## Used by

<!-- used-by: made by record.mjs --write; do not edit -->
- [Lambda lane priority: rows a caller waits on take all slots](../decisions/2026-11-09-caller-waits-first.md)
- [Pull workers: the desk long-polls the door to claim calls](../decisions/2026-11-09-desk-pulls-from-door.md)
- [Own durable runtime: Postgres journal, dispatcher pushes turns to Lambda](../decisions/2026-11-09-own-runtime.md)
- [Admission control: the host agent's semaphores, load checks and pause over a pull queue](admission-control.md) (note)
- [Durable turns: journal replay per turn, side effects only inside ctx.run](durable-turns.md) (note)
<!-- /used-by -->
