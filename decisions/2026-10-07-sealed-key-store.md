---
title: "Envelope encryption: client secrets sealed in Postgres, only the worker opens"
status: current
date: 2026-10-07
area: Data
replaces: []
replaced_by: []
covers: [packages/core/src/keys.ts, packages/core/src/keys-schema.ts]
verified: 7afacfa8b
sources: [designs/2026-10-07-key-store.md]
---
## Problem

One store for every secret a client owns: vendor keys, mailbox refresh tokens.

## Options

- A: envelope encryption in Postgres, sealed to an X25519 key only the worker holds (picked): the sign-in Lambda seals and can never open; each client's secrets sit in its own database with audit rows.
- B: AWS Secrets Manager or SSM, one entry per secret: managed KMS, but $0.40 a secret a month (Secrets Manager) and an IAM path per client to keep.
- C: HashiCorp Vault (transit or KV): the standard self-hosted vault, but a server to run, unseal and back up.

Backfilled 12-03 from the card's own constraints; the design docs kept no comparison.

## Choice

Rows in main's `client_secrets`. Envelope encryption: a fresh AES-256-GCM data key per value, sealed for the store's X25519 public key. The sign-in Lambda holds the public key and can only seal; the worker holds the private key (SSM `/wren/prod/keystore`). The browser posts a key to the Worker, never to the runtime; the handler gets a `ks_…` ref. Every read and write adds a `client_secret_events` row, never the value.

## When to switch

Not recorded.
