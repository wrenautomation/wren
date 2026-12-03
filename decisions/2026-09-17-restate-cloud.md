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

- A: Restate (picked): push. The server calls each handler over HTTP or as a Lambda invoke; nothing polls. One `ctx` object carries the journal (`ctx.run`), state per key (`ctx.get`/`set`), durable timers (`ctx.sleep`) and delayed sends. One binary with embedded storage, or Restate Cloud's free plan.
- B: Temporal: poll. Workers long-poll task queues, so a worker process stays up; Lambda workers came only in a 2026 preview. Self-host is a cluster: frontend, history, matching and worker services plus a database. Code splits into deterministic workflows and separate activities; no keyed state object.
- C: a Postgres job queue (pg-boss, Graphile Worker): poll, and no journal replay, so finished steps run again.

Picked for push over poll, the `ctx` object's range and no cluster to run (owner, 12-02). Checked against the 10-20 code: 830 `ctx.run`, 65 `ctx.set`, 4 `ctx.sleep`.

## Choice

Restate on its Cloud free plan drives the Lambda worker. Each `ctx.run` is journaled; Virtual Objects give one writer per key in place of locks.

## When to switch

Replaced 10-05: ~2.9M journal entries a month on a 50k-action free tier.
