---
title: "Key resolver: each vendor call runs on the client's key or Wren's"
status: current
date: 2026-10-07
area: Trust
replaces: []
replaced_by: []
covers: [packages/core/src/vendor-keys.ts, packages/core/src/vendor-direct.ts]
verified: 7afacfa8b
sources: [designs/2026-10-07-vendor-keys.md]
---
## Problem

Clients saved their own Exa, YouTube, X, model and Telnyx keys, but every call still ran on Wren's.

## Options

- A: resolve per call: the client's own key (BYOK) or Wren's managed one; own with no key refuses, never falls back (picked).
- B: one Wren key per vendor, billed back by usage: simpler, but every client's quota, data terms and cost sit on Wren's account.
- C: an API gateway holding per-client keys (LiteLLM, Portkey): routing and spend logs built in, but a proxy in every call, and most of these vendors are not LLMs.

Backfilled 12-03 from the card's own constraints; the design docs kept no comparison.

## Choice

`vendorKey(db, client, vendor)` answers own (BYOK) or managed. Own with no key is refused; it never falls back to Wren's key. A key is read inside the step that spends it and never returned from it, so the journal never holds it. Own-key calls go straight to the vendor from the worker, in autobrowse's response shape, because a call into autobrowse journals its input. Every call writes a `vendor_usage` row.

## When to switch

Not recorded.
