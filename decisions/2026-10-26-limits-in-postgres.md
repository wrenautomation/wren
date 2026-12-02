---
title: "Caps in Postgres: code defaults, `limits` rows override, audited"
status: current
date: 2026-10-26
area: Outside
replaces: []
replaced_by: []
covers: [packages/core/src/limits-schema.ts, packages/core/src/restate/limits.ts]
verified: 7afacfa8b
sources: [designs/2026-10-26-limits.md]
---
## Problem

Daily limits lived in env: a deploy per change, no audit, no per-client value.

## Options

- Env: a deploy per change, no audit.
- `wren_settings` JSON: no per-client row, no per-limit default.
- A global multiplier: no single limit to change.
- `limits` table (picked).

## Choice

Code holds the default (`LimitDef`); a row overrides it Wren-wide or per client where the spend is the client's. A run reads limits at start, inside `ctx.run`. Writes from the portal (money permission) or `wren limits set`; the audit trigger records who. autobrowse keeps its own caps in a JSON file.

## When to switch

Not recorded.
