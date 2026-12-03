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

- A: client-side encryption, key in the URL `#fragment`, ciphertext in Workers KV, burn after read on POST (picked): zero-knowledge, no server ever holds the key.
- B: a password-manager share (Bitwarden Send, self-hostable as Vaultwarden): the same fragment model, vetted, but a vault account per sender and a second app to run.
- C: an encrypted messenger: nothing to build, but the secret stays in chat history on both ends.

Backfilled 12-03 from the card's own constraints; the design docs kept no comparison.

## Choice

The Mac seals `{label, fields}` with AES-GCM under a fresh key and stores only ciphertext in Workers KV (TTL 10 min default, up to 7 days). The key rides in the `#fragment`, which no server sees. GET shows the page; a POST takes the ciphertext once and deletes it (burn-after-read), so link previews cannot burn it. Operator sign-in needed unless minted `--open`. The mint is HMAC-signed and refused after 5 min. Drops (`/u/`) run the same shape the other way.

## When to switch

Two operators racing one link inside a second could both read it (KV get-then-delete is not atomic): move to a Durable Object.
