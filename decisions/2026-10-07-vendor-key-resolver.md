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

Not recorded.

## Choice

`vendorKey(db, client, vendor)` answers own (BYOK) or managed. Own with no key is refused; it never falls back to Wren's key. A key is read inside the step that spends it and never returned from it, so the journal never holds it. Own-key calls go straight to the vendor from the worker, in autobrowse's response shape, because a call into autobrowse journals its input. Every call writes a `vendor_usage` row.

## When to switch

Not recorded.
