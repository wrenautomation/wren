---
title: "Drift reconcile: the site is the truth; backfill what wren lacks"
status: current
date: 2026-10-22
area: Outside
replaces: []
replaced_by: []
covers: [packages/starling/inbound/src/site-posts.ts, packages/starling/inbound/src/restate/social.ts]
verified: 7afacfa8b
sources: [designs/2026-10-22-drift-reconcile.md]
---
## Problem

Wren recorded only its own acts. Connections, posts and comments made by hand on a site never reached it.

## Options

Not recorded.

## Choice

One reconcile per (platform, account, kind): a lister, a key, a backfill and a drift rule. It runs in the loop that owns the platform, inside its caps. Missing rows are inserted, marked as from the site, with no draft or send. Only a whole list proves absence; a partial list holds only the newest.

## When to switch

Not recorded.
