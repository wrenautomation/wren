---
title: "Scoped grants: roles are grant bundles over client, app, channel, record"
status: current
date: 2026-10-06
area: Trust
replaces: [2026-10-05-fixed-roles]
replaced_by: []
covers: [packages/core/src/access.ts, packages/core/src/access-records.ts, packages/core/src/access-asks.ts]
verified: 7afacfa8b
sources: [designs/2026-10-06-scoped-access.md]
---
## Problem

An agency needs "a YouTube editor who reads every channel" and "LinkedIn until Friday": scopes and times, not new roles.

## Options

- More fixed roles: one role per combination.
- Grants with scopes, time and use limits; additive only (picked).

## Choice

A grant: verbs, scope `{client, apps, channels, record}`, `until`, `uses_left`. Built-in roles are seeded `roles` rows; `grants` holds extras. No deny rules, so an answer is the list of grants that match. A counted grant is spent in the same transaction as the write. Each record type declares its app and channel, and a channel-limited list filters in SQL. `effect` and `money` on Wren's apps stay with admins. New verb `comment`; anyone can ask for access.

## When to switch

Not recorded.
