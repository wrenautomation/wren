---
title: "Durable turns: journal replay per turn, side effects only inside ctx.run"
covers: [packages/runtime/src/pg/executor.ts, packages/runtime/src/pg/store.ts]
verified: 2500e1e8c
---
## In one line

A handler runs in turns. Each turn replays the stored journal through the handler, runs only the new steps, and ends with one outcome: done, failed, suspended or paused.

## The pattern

Durable execution by journal replay (event sourcing of one function's steps), as in Restate and Temporal. Determinism is required: replay must ask for the same steps in the same order. Reference: [Temporal, deterministic constraints](https://docs.temporal.io/workflows#deterministic-constraints).

## How it works here

1. **Claim.** A [lease](leases-and-fencing.md) gives one worker the invocation and its attempt number.
2. **Load.** `load()` reads the row and its journal (`rt.journal`). A dead subject ends at once, unrun ([dead letters](retries-and-dead-letters.md)).
3. **Replay.** `Turn.execute()` (from the package `@william_jin/durable`, WA-1648) calls the handler. Each op takes the next seq. A journaled seq returns its stored result with no side effect. An entry of another kind or name is non-determinism: the run pauses (`non-deterministic replay at seq N`).
4. **New steps.** Side effects run only in `ctx.run`: at least once, never lost. Its result flushes to the journal before the handler sees it. Other entries (get, set, sleep, call, send, awakeable) buffer and flush in order with the next run result or the outcome.
5. **Waits.** A short sleep stays inside the turn (`localWaitMs`). A longer one ends the turn `suspended` with `wakeAt`; the row sleeps until then or until `NOTIFY rt_wake`.
6. **Outcome.** `finish()` writes the outcome, the leftover writes and the retry decision in one transaction, fenced by the attempt.
7. **Where.** Box-lane and read-lane turns run in the worker process; the rest run one Lambda invoke per turn (`remoteTurn`), see [lanes](dispatcher-lanes.md).

## Edge cases

- **Crash mid-turn.** No outcome is written; the lease runs out and the next turn replays from the journal.
- **Code changed under a run.** A changed step order pauses the run, never runs a wrong step. Rows pin to the build that started them.
- **Cancel before any step.** Ends `done` with `CancelledError`, no handler call.

## Used by

<!-- used-by: made by record.mjs --write; do not edit -->
- [Remote turn: the box loads and finishes, Lambda runs only code](../decisions/2026-11-09-box-loads-turn.md)
- [Own durable runtime: Postgres journal, dispatcher pushes turns to Lambda](../decisions/2026-11-09-own-runtime.md)
<!-- /used-by -->
