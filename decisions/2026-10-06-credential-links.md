---
title: "Zero-knowledge share: one-time credential links, key in the URL fragment"
status: current
date: 2026-10-06
area: Trust
replaces: []
replaced_by: []
covers: [apps/phone/src/worker.ts]
verified: 7afacfa8b
sources: [designs/2026-10-06-credential-links.md]
---
## Problem

Get a stored login onto the phone (or to an outsider) with no server able to read it.

## Options

Not recorded.

## Choice

The Mac seals `{label, fields}` with AES-GCM under a fresh key and stores only ciphertext in Workers KV (TTL 10 min default, up to 7 days). The key rides in the `#fragment`, which no server sees. GET shows the page; a POST takes the ciphertext once and deletes it (burn-after-read), so link previews cannot burn it. Operator sign-in needed unless minted `--open`. The mint is HMAC-signed and refused after 5 min. Drops (`/u/`) run the same shape the other way.

## When to switch

Two operators racing one link inside a second could both read it (KV get-then-delete is not atomic): move to a Durable Object.
