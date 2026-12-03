---
title: "Leases and fencing: SKIP LOCKED claims, 60 s lease, renewal every 20 s, attempt as fence"
covers: [packages/runtime/src/pg/store.ts, packages/runtime/src/pg/schema.ts, packages/runtime/src/pg/executor.ts]
verified: 2500e1e8c
---
## In one line

A worker claims due rows with `FOR UPDATE SKIP LOCKED`, holds each for a 60 s lease, renews it every 20 s, and every write checks the attempt number, so a worker that lost its lease cannot write.

## The pattern

Lease-based work claiming with a fencing token. The lease frees work from a dead worker; the fence (a number that grows per claim) stops a slow, still-alive worker from writing after another took over. Reference: [Kleppmann, fencing tokens](https://martin.kleppmann.com/2016/02/08/how-to-do-distributed-locking.html).

## How it works here

1. **Claim** (`claim()` in `store.ts`). One statement: due rows (`pending`/`suspended` with `run_at` past, or `running` with `lease_until` past), `ORDER BY run_at`, `FOR UPDATE SKIP LOCKED`. It sets `running`, `attempt + 1` and `lease_until = now() + 60 s`.
2. **Per-key order.** An exclusive handler (object kind 1) runs one at a time per (service, key): only the oldest pending row of a key with no holder is claimable (FIFO per key). Shared handlers (kind 2) skip the lock.
3. **Renew.** The executor renews every `leaseMs / 3` = 20 s. A Mac worker renews over the door's `POST /rt/renew`.
4. **Fence.** `rt.fence(id, attempt, leaseMs)` runs in every flush and finish: it extends the lease only if the row is still `running` at this attempt, else raises `RT001`. A fenced worker stops the turn (`fenced`) and writes nothing.
5. **Reclaim.** A row whose lease passed is due again; the next claim bumps the attempt, which fences the old holder.

## Edge cases

- **Slow but alive worker.** Its next renew or flush fails with `RT001`; the new holder's journal wins.
- **Lambda turn.** Lease renewals go through PgBouncer in transaction mode; the box uses a direct connection with prepared statements.
- **Dead worker.** Up to 60 s before another worker reclaims its rows.

## Used by

<!-- used-by: made by record.mjs --write; do not edit -->
- [Own durable runtime: Postgres journal, dispatcher pushes turns to Lambda](../decisions/2026-11-09-own-runtime.md)
- [Queue partition: headed Claude sessions pull runs no host pool claims](../decisions/2026-12-03-headed-partition.md)
- [Admission control: the host agent's semaphores, load checks and pause over a pull queue](admission-control.md) (note)
- [Dispatcher lanes: box, read and Lambda lanes in one worker, Macs pull over the door](dispatcher-lanes.md) (note)
- [Durable turns: journal replay per turn, side effects only inside ctx.run](durable-turns.md) (note)
<!-- /used-by -->
