---
title: "Admission control: the host agent's semaphores, load checks and pause over a pull queue"
covers: [packages/runtime/src/host/admission.ts, packages/runtime/src/host/agent.ts, packages/runtime/src/host/controls.ts]
verified: 8bb4b4ad5
---
## In one line

The Mac's host agent claims a run only when it fits counting semaphores (Chromes, `claude` runs, queue MB) and passes three checks in order: William's pause, CPU load, the memory floor. Pull is the backpressure: no room, no claim.

## The pattern

Admission control on a pull worker: a consumer takes only the work it has capacity for, so a slow machine slows intake rather than piling up work. Capacity is a set of counting semaphores; checks with hysteresis stop intake under load. Reference: [Google SRE book, handling overload](https://sre.google/sre-book/handling-overload/).

## How it works here

1. **William's pause, checked first** (`readControls`, controls.ts). `~/.local/state/host-agent/controls.json`, written by the hub's sidebar menu, read each turn and watched every 2 s. A change aborts the claim long-poll; the door releases rows of a caller that left. Soft: every pool capped to 0. Hard: also stops each run and sends `/rt/release` (pending now, no failure counted).
2. **CPU load** (`cpuPaused`, admission.ts). Pause at 1-minute load > the limit, resume < the limit × `resumePerCore`/`loadPerCore`, keep the last state between: hysteresis, so it does not flap. Paused: Chrome and `claude` pools get 0, `uses: {}` pools still claim, no probe. The limit (`loadLimit`): William's fixed `load` from the controls, else auto (`autoStep`): `loadPerCore` × cores, dropped to `lowPerCore` × cores after 2 crossings in 15 min, back after 30 min under the high line ([auto load](../decisions/2026-12-04-auto-load.md)).
3. **Probe** (`d.load`, bin.ts). `autobrowse load --json` through its fast path (src/browser/load.ts, about 0.1 s): Chromes on any profile with their job tag, memory pressure, free %. 20 s timeout. A failed probe acts as a CPU pause: light pools only.
4. **Memory floor** (`admit`). Memory `critical` or free < `budget.freePct` 25%: no claims.
5. **Semaphores** (`admit`). Per pool, the claim cap is the least of: free slots (`size` minus its runs), free Chromes (`budget.chrome` 5 minus live minus declared-not-yet-open), free `claude` (`budget.claude` 2), free queue MB (`memMb` minus `queueMb`). Each run charges `max(measured, estMb)`, with `estMb` = 150 + 700 per Chrome + 500 per `claude` MB, so a burst from 0 MB cannot overshoot before its Chromes open. Measured = RSS of the run's process tree plus Chromes tagged with its run (`treeMb`). Pools take turns going first (`turn`).
6. **Claim** (agent.ts main loop). One `/rt/claim` for all pools with room, long-poll 25 s: a blocking `take()` over HTTP. The door claims rows with `FOR UPDATE SKIP LOCKED` ([leases](leases-and-fencing.md)); exclusive handlers hold one run per key, a mutex per object key ([lanes](dispatcher-lanes.md)).
7. **Run** (`exec`). Each run is its own process group (`detached`), so a stop reaches its Chromes. One agent process, one thread: it only schedules; the work runs in child processes on all cores.
8. **Feed** (`hostFeed`, feed.ts). `host.json` each turn: running or paused and why, runs per pool, `pause`, `memMb`, `usedMb`, `load`, `loadLimit`, `loadAuto` and `loadWhy`. The hub draws its status line, menu and meters from it alone.

Textbook terms, as named here: semaphore = the budgets in step 5; mutex = `SKIP LOCKED` row locks and the per-key exclusive lock; blocking queue = the long-poll claim; consumer group = a pool per service on the shared queue, with a lease and ack per row, not offsets ([no broker](../decisions/2026-11-28-cdc-outbox-fanout.md)); connection pool = PgBouncer on the box, never warm Chromes (cookies and form state would leak between runs).

## Edge cases

- **Pause mid-poll.** The watch aborts the poll; rows the door already took go back unrun.
- **Hard pause.** A killed run is released, so its retry count does not grow; the claim's `attempt` still counts up.
- **Run memory under the estimate.** The estimate counts; the cap reads high (RSS counts Chrome's shared pages per process).
- **Load from other apps.** The CPU gate counts the whole Mac, so other Claude sessions or a render can pause Chrome pools with 0 queue runs.
- **Slow probe.** Loading the full CLI under the daemon's I/O throttle took 33 s and stopped every claim; fixed by the fast path (autobrowse 9d156ed) and light pools on failure (6418e592f).

## Used by

<!-- used-by: made by record.mjs --write; do not edit -->
- [Host agent: claims runs only under the Mac's Chrome, claude, memory caps](../decisions/2026-11-30-host-agent.md)
- [Host admission: CPU load gate with hysteresis before the probe](../decisions/2026-12-02-queue-feed.md)
- [Control file: the hub sets the host's pause and memory cap](../decisions/2026-12-03-host-controls.md)
<!-- /used-by -->
