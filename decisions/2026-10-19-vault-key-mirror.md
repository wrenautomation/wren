---
title: "Read-model mirror: autobrowse's vault keys copied hourly into `vault_keys`"
status: current
date: 2026-10-19
area: Trust
replaces: []
replaced_by: []
covers: [packages/core/src/vault-keys.ts]
verified: 7afacfa8b
sources: [designs/briefs/2026-10-19-api-keys-w2-accounts-rows.md]
---
## Problem

The Accounts page must list Wren's API keys (kept in autobrowse) beside each client's, with no autobrowse call on page load.

## Options

- A: an hourly read-model mirror into `vault_keys`, no secrets in it (picked): the page reads Postgres only.
- B: call autobrowse on page load: always fresh, but the page waits on a Mac that may sleep.
- C: move the keys into wren: one store, but autobrowse signs in to vendors with them, and they would leave the Mac's vault.

Backfilled 12-03 from the card's own constraints; the design docs kept no comparison.

## Choice

`VaultKeyMirror/box` syncs autobrowse `sites/keys` into `vault_keys` hourly and after each action. Rows hold no secret; a row that carries one is dropped and logged. Rotate goes to the desk (it needs a browser); revoke and mark spent go to `sites`. Shapes are copied by hand: wren imports nothing from autobrowse for this.

## When to switch

Not recorded.
