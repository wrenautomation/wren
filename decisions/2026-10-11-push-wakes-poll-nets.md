---
title: "Push plus poll net: events wake loops; slow polls catch misses"
status: current
date: 2026-10-11
area: Outside
replaces: []
replaced_by: []
covers: [packages/starling/outbound/src/email/restate/inbox-scheduler.ts, apps/phone/src/worker.ts]
verified: 7afacfa8b
sources: [designs/2026-10-11-push-not-poll.md, designs/2026-10-06-mail-push.md, designs/2026-10-04-webhooks-serverless-round-2.md]
---
## Problem

Loops polled every 2–5 min; most passes found nothing (5,263 empty inbox passes a day).

## Options

- Poll only (round 1 for Gmail): empty passes, slow replies.
- Push only: a lost event is a lost reply.
- Push wakes, a slow poll stays as the net (picked).

## Choice

Gmail: `users.watch` → Pub/Sub → phone Worker `/webhooks/gmail` → `InboxPush` runs a pass now; the poll drops to a 30-min reconciliation poll. Text and reach senders wake on a queued row and sleep to the next due. The event is never trusted to arrive.

## When to switch

Not recorded.
