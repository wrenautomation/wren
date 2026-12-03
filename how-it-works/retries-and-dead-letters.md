---
title: "Retries and dead letters: exponential backoff, 70 tries, then a paused row and a DLQ entry"
covers: [packages/runtime/src/pg/store.ts, packages/runtime/src/pg/dead.ts, packages/core/src/dead-letters.ts]
verified: 2500e1e8c
---
## In one line

A failed turn retries at 500 ms × 2 up to 60 s, 70 tries, then pauses; `DeadLetterFile` files each paused run as a DLQ row. Opt-in strikes park a subject that fails the same way N runs in a row.

## The pattern

Retry with capped exponential backoff, then a dead-letter queue: failed work is kept, listed and replayable by command, never dropped. Strikes group failures by a normalized error fingerprint. References: [AWS, backoff](https://aws.amazon.com/builders-library/timeouts-retries-and-backoff-with-jitter/), [Sidekiq dead set](https://github.com/sidekiq/sidekiq/wiki/Error-Handling).

## How it works here

1. **Backoff** (`retryDelay()`). `min(500 ms × 2^(n-1), 60 s)`. Defaults are Restate's server values, kept; a handler's `retry` policy overrides any of them.
2. **Cap.** After `maxAttempts` (70): `onMaxAttempts: "pause"` (default) sets `paused` and holds the object's key; `"kill"` ends the run and its caller sees the error.
3. **No retry.** A `TerminalError` (or exit 65 from a host job) ends the run at once.
4. **File.** `DeadLetterFile` turns each paused run into a `dead_letters` row (id, target, key, error, sender, paused at), seconds after the pause event, else on a 10 min sweep. Discord is told once.
5. **Act.** `wren dlq list|show|retry|kill|drop` (`--json`). `retry` resumes where it stopped; `kill` ends it, the caller told; `drop` closes the row.
6. **Strikes** (`dead.ts`, opt-in by `retry.deadAfter`). A run with a `wren-subject` counts per (service, subject) in `rt.strikes`. ok resets; known (65, terminal) and glitch (75) never count; unknown counts. `deadAfter` unknown failures in a row with one fingerprint park the subject in `rt.dead_subjects`; a later run of that subject ends at claim.

## Edge cases

- **New fingerprint.** Restarts the streak: two different faults never add up.
- **Fingerprint.** URLs, UUIDs, hex runs of 8+ and numbers are masked, lowercased, first 200 chars.
- **Paused run.** Holds its object's key: later runs on that key wait until a person acts.

## Used by

<!-- used-by: made by record.mjs --write; do not edit -->
- [Dead-letter queue: each run out of retries is a row with actions](../decisions/2026-10-11-dead-letter-rows.md)
- [Own durable runtime: Postgres journal, dispatcher pushes turns to Lambda](../decisions/2026-11-09-own-runtime.md)
- [Subject dead letters: same unknown failure N times on one thing](../decisions/2026-12-01-subject-dead-letters.md)
- [Durable turns: journal replay per turn, side effects only inside ctx.run](durable-turns.md) (note)
<!-- /used-by -->
