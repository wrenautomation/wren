---
title: "Request budget: static assets bypass the Worker; one visible-tab pulse"
status: current
date: 2026-10-14
area: UI
replaces: []
replaced_by: []
covers: [apps/portal/wrangler.toml]
verified: 7afacfa8b
sources: [designs/2026-10-14-portal-requests.md]
---
## Problem

The portal Worker hit 97% of Cloudflare's free 100k requests a day; past the cap, clients get errors.

## Options

Not recorded.

## Choice

`run_worker_first = ["/*", "!/assets/*"]`: fingerprinted assets serve from the edge, `Cache-Control: immutable` for a year. Prefs, `me`, record types and saved views read once per load from a shared copy. One pulse a minute replaces the per-page timers, sent only while the tab is visible and focused. Scan and shot scripts refuse a prod host. Worker logs at 10% sampling.

## When to switch

Not recorded.
