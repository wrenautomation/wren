---
title: "Dead-letter queue: each run out of retries is a row with actions"
status: current
date: 2026-10-11
area: Runtime
replaces: []
replaced_by: []
covers: [packages/core/src/dead-letters.ts, packages/runtime/src/pg/dead.ts]
verified: 7afacfa8b
sources: [designs/2026-10-11-dead-letters.md, designs/2026-11-27-central-queue.md]
---
## Problem

A handler past its retries paused silently; the only sign was an hourly Discord line.

## Options

- A: a table of rows with actions (picked).
- B: Kafka or a broker DLQ: a second log to run, back up and keep in sync.
- C: the Discord line only: gone the next hour, no action from Claude Code.

## Choice

`dead_letters` table: invocation id, target, key, error, sender, paused at, how it ended. `DeadLetterFile` [files new ones](../how-it-works/retries-and-dead-letters.md) (seconds after a `paused` event via NATS, else a 10-min sweep) and tells Discord once. `wren dlq list|show|retry|kill|drop`, JSON for Claude Code.

## When to switch

An outside system must subscribe to our failures in bulk: then a broker.
