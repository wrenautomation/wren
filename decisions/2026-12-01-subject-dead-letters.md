---
title: "Subject dead letters: same unknown failure N times on one thing"
status: current
date: 2026-12-01
area: Runtime
replaces: []
extends: [2026-10-11-dead-letter-rows]
replaced_by: []
covers: [packages/runtime/src/pg/dead.ts, packages/runtime/src/pg/schema.ts]
verified: 7afacfa8b
sources: [designs/2026-12-01-subject-dead-letters.md]
---
## Problem

Each run counted alone, so a posting that failed on every new run never reached the DLQ.

## Options

- 1: strikes per (service, subject) in the runtime (picked).
- 2: per-app columns: every app copies it.
- 3: pg-boss or Graphile Worker: counts tries, not same failures.
- 4: raise `maxAttempts`: does not survive a new run.

## Choice

A sender sets `wren-subject`. Classes: ok resets; known (exit 65, `TerminalError`) and glitch (exit 75) never count; unknown counts. A normalized [fingerprint streak](../how-it-works/retries-and-dead-letters.md) (Sentry-style) to `retry.deadAfter` parks the subject in `rt.dead_subjects`; a new fingerprint restarts the count. Opt-in per job. Hand park: `POST /rt/dead`.

## When to switch

Not recorded.
