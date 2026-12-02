---
title: "Escalation ladder: blocked sites retry plain\u2192impersonate\u2192render in a batch pass"
status: current
date: 2026-10-18
area: Outside
replaces: []
replaced_by: []
covers: [packages/research/src/restate/enrichment-crawl.ts, packages/research/src/schema.ts]
verified: 7afacfa8b
sources: [designs/2026-10-18-fetch-ladder.md]
---
## Problem

Bot walls (Cloudflare, Akamai, DataDome) block company pages in the crawl.

## Options

- Climb inline inside each crawl fetch (first cut): retry storms, slower runs.
- Climb in the batch render pass only (picked).
- A hosted scraper (Firecrawl, Apify): breaks the free, self-hosted rule.

## Choice

The crawl fails a block once and records `block_reason`. The render pass sends each blocked domain to autobrowse `web GET /fetch` once: `impit` (Chrome TLS fingerprint), then a stealth browser on the desk. `fetch_tiers` remembers each domain's tier; a domain that fails render is `dead` for 30 days (negative caching). Capped at 40 ladder calls a run. wren keeps policy and record; autobrowse keeps the ladder.

## When to switch

Not recorded.
