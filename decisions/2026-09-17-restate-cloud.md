---
title: "Restate Cloud: durable handlers, journaled steps, Virtual Objects per key"
status: replaced
date: 2026-09-17
area: Runtime
replaces: []
replaced_by: [2026-10-05-restate-self-host]
covers: [apps/worker/src/main.ts]
verified: 7afacfa8b
sources: [designs/2026-09-17-platform-spec.md, designs/2026-10-05-restate-self-host.md]
---
## Problem

Automations need durable steps, retries, timers and one writer per key.

## Options

- A: Restate (picked): one binary or Restate Cloud's free plan; Virtual Objects give one writer per key; it pushes each call to the worker or to Lambda.
- B: Temporal: a server cluster to run (frontend, history, matching, plus a database) or Temporal Cloud, billed per action. Workers are long-lived pollers; Lambda workers came only in a 2026 preview. No keyed single-writer object: a workflow per key plus signals.
- C: a Postgres job queue (pg-boss, Graphile Worker): retries, but no journal replay, so finished steps run again.

Backfilled 12-02 from the spec's constraints (Lambda worker, one writer per key, free tier); the 09-17 notes kept no comparison.

## Choice

Restate on its Cloud free plan drives the Lambda worker. Each `ctx.run` is journaled; Virtual Objects give one writer per key in place of locks.

## When to switch

Replaced 10-05: ~2.9M journal entries a month on a 50k-action free tier.
