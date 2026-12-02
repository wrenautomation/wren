---
title: "Planned: inbox table: every push lands as an `inbound_events` row first"
status: current
date: 2026-12-02
area: Outside
replaces: []
replaced_by: []
covers: [packages/starling/inbound/src/restate/social-push.ts]
verified: 7afacfa8b
sources: [designs/2026-10-12-push-everywhere.md]
---
## Problem

The next rebuild of social intake must lose no event and reply fast without burning rate limits.

## Options

- A: webhook first, a reconcile poll as the net (picked).
- B: poll only: slow replies; fast polls burn limits.
- C: a hosted unified social API (Ayrshare, Unipile): money, vendor risk.
- D: tab watchers everywhere: fragile, dead while the Mac sleeps.

## Choice

The door checks the signature, writes the raw body to the `inbound_events` inbox table, keyed by the provider's event id as idempotency key, and acks 2xx; NOTIFY wakes the worker. Replaces the in-memory `SocialPushHold`. One intake table and worker; each platform adds a signature check and an owner map. Each reconcile poll counts what no push announced. Not built.

## When to switch

Not recorded.
