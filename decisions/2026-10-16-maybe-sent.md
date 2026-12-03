---
title: "Send ledger: an unsure send is parked, never sent twice"
status: replaced
date: 2026-10-16
area: Runtime
replaces: []
replaced_by: [2026-11-04-at-least-once]
covers: [packages/starling/acts/src/restate/maybe-sent.ts]
verified: 7afacfa8b
sources: [designs/2026-10-16-maybe-sent.md]
---
## Problem

A send whose outcome is unknown must not pause the runtime or reach a person twice.

## Options

- A: a `send_attempts` ledger; an unsure send parks for a person (picked): never twice.
- B: resend once, with receiver keys where offered: no person, a rare duplicate (it replaced this on 11-04).
- C: ask the vendor for the outcome before a resend: exact where a lookup exists (an email Message-ID), absent for most DMs and posts.

Backfilled 12-03 from the card's own constraints; the design docs kept no comparison.

## Choice

`send_attempts` ledger row per attempt with a send key; autobrowse returns a verdict; an unsure send goes to a person.

## When to switch

Replaced 11-04: unsure sends were ~1 in 70 for DMs and posts; a person had to clear each.
