---
title: "Standard Webhooks: signed client deliveries, durable retries over 21 hours"
status: current
date: 2026-10-07
area: Outside
replaces: []
replaced_by: []
covers: [packages/core/src/webhooks.ts, packages/core/src/webhook-events.ts]
verified: 7afacfa8b
sources: [designs/2026-10-07-webhooks-out.md]
---
## Problem

A client's tools must hear Wren's events, and workflows must call any API mid-run.

## Options

- An embedded builder or a Zapier app: waits.
- Signed HTTPS subscriptions plus a Send webhook node (picked).

## Choice

Signing per standardwebhooks.com (`webhook-id`, `webhook-timestamp`, `webhook-signature`); secret sealed, old secret valid 24 h after a rotate. 7 tries over ~21 h; only network, 408, 425, 429 and 5xx retry. Off after 5 days of failures. Event id = call + event + subject, an idempotency key, so a retry delivers once. SSRF guard runs in the socket's own DNS lookup.

## When to switch

Not recorded.
