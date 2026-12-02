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

Not recorded.

## Choice

`send_attempts` ledger row per attempt with a send key; autobrowse returns a verdict; an unsure send goes to a person.

## When to switch

Replaced 11-04: unsure sends were ~1 in 70 for DMs and posts; a person had to clear each.
