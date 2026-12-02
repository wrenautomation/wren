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

Not recorded.

## Choice

`VaultKeyMirror/box` syncs autobrowse `sites/keys` into `vault_keys` hourly and after each action. Rows hold no secret; a row that carries one is dropped and logged. Rotate goes to the desk (it needs a browser); revoke and mark spent go to `sites`. Shapes are copied by hand: wren imports nothing from autobrowse for this.

## When to switch

Not recorded.
