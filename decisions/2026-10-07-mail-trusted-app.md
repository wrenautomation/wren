---
title: "OAuth per mailbox: admin-trusted app, not domain-wide delegation"
status: current
date: 2026-10-07
area: Trust
replaces: []
replaced_by: []
covers: [packages/starling/channels/email/src/access/access.ts]
verified: 7afacfa8b
sources: [designs/2026-10-07-mail-access.md]
---
## Problem

Read and send a client's mail without a yearly CASA review and without a key that opens every mailbox.

## Options

- Domain-wide delegation: one leaked key reads every mailbox in the company.
- Restricted scopes with a CASA review: from $675 a year, about 6 weeks.
- Admin trusts Wren's app; each person signs in as their own mailbox (picked).

## Choice

Workspace admin marks the app Trusted (or a Microsoft admin consents once); each person signs in. Without trust, a mailbox only sends (`gmail.send` needs no review). Reads poll every 15 min per client: $0, no Pub/Sub or Graph subscription. Refresh tokens are sealed in the key store, never printed or journaled.

## When to switch

Not recorded.
