---
title: "Webhook door: one per vendor; idle-tab watchers fake the rest"
status: current
date: 2026-10-12
area: Outside
replaces: []
replaced_by: []
covers: [packages/starling/inbound/src/restate/social-push.ts, apps/phone/src/worker.ts]
verified: 7afacfa8b
sources: [designs/2026-10-12-push-everywhere.md]
---
## Problem

Comments and DMs on social platforms should reach the inbox in seconds, but fewer than half the platforms push.

## Options

Not recorded.

## Choice

Meta and Google Business Profile post to the phone Worker; it checks the signature and sends to `SocialPush`, with the body hash as idempotency key. `SocialPushed/<owner>` keeps a pending set and wakes that owner's `SocialWatch`: request coalescing, one pass per burst. The pass reads the comment itself; the webhook is a hint. For X, LinkedIn and Reddit, autobrowse keeps one tab open and reads the unread count in its title. A reply waiting for a yes is armed in the browser up to the last click.

## When to switch

Not recorded.
