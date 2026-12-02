---
title: "Bank-transfer billing: Wise statements polled, matched by invoice reference"
status: current
date: 2026-10-15
area: Outside
replaces: []
replaced_by: []
covers: [packages/delivery/src/billing/wise.ts, packages/delivery/src/billing/match.ts]
verified: 7afacfa8b
sources: [designs/2026-10-15-wise-billing.md]
---
## Problem

Bill Wren's clients by wire into Wise, not Stripe, with no invoice typed by hand.

## Options

- Stripe (was): card checkout; William prefers direct wire transfers through Wise.
- Wise, read-only (picked).

## Choice

Wren makes, numbers (`WREN-n`) and mails the invoice. `BillingWatch` reads each Wise balance statement every 15 min and stores each credit once by Wise's id. Match order: our own moves ignored, then the `WREN-n` reference at the exact amount, then amount plus payer name. Anything else waits for William. Polling, not a webhook: a token that can subscribe can also move money. Stripe stays only for a client's own customers.

## When to switch

Not recorded.
