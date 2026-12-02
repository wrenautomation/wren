---
title: "At-least-once delivery: an unsure send retries once, receiver keys dedupe"
status: current
date: 2026-11-04
area: Runtime
replaces: [2026-10-16-maybe-sent]
replaced_by: []
covers: [packages/starling/acts/src/restate/maybe-sent.ts, apps/phone/src/worker.ts]
verified: 7afacfa8b
sources: [designs/2026-11-04-at-least-once.md]
---
## Problem

Every send and every inbound event must arrive; a parked unsure send needed a person.

## Options

Not recorded.

## Choice

An unknown outcome resends once (cap 2 tries) through the normal path, so caps count it; a refused send stays refused. Idempotency keys where the receiver takes one (Telnyx `Idempotency-Key`, email Message-ID): exactly once there. Idempotent receiver: webhook dedup window 7 days. Webhooks that fail to forward wait in a Cloudflare KV retry queue (store-and-forward) and replay every 2 min under the same key. Accepted cost: one duplicate text, email, DM or post.

## When to switch

Duplicates hurt more than misses on a channel: give it a receiver key or park unsure sends again.
