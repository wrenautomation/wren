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

Not recorded.

## Choice

Restate on its Cloud free plan drives the Lambda worker. Each `ctx.run` is journaled; Virtual Objects give one writer per key in place of locks.

## When to switch

Replaced 10-05: ~2.9M journal entries a month on a 50k-action free tier.
