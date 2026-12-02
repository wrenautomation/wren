---
title: "Audit tagging: agent writes carry chat and turn ids for undo"
status: current
date: 2026-11-11
area: Trust
replaces: []
replaced_by: []
covers: [packages/core/src/agent-changes.ts]
verified: 7afacfa8b
sources: [designs/2026-11-11-agent-panel.md]
---
## Problem

Show what the agent changed in a chat, and undo it, without code per command.

## Options

- A: tag the audit log with chat and turn (picked).
- A0: chat in the actor string: `setAuditActor` overwrites it in 57 places.
- B: a command ledger of inverses: a missing inverse is a silent gap.
- C: record edits only: most agent acts are not record edits.
- D: drafts first: every act becomes a review step.

## Choice

The relay writes `{chat, turn, by}` to a per-child file; the CLI sets `wren.chat` and `wren.turn` as connection parameters, and `audit_row()` stores them. The Changes list filters `audit_changes` by chat. Undo runs per line in one serializable transaction and refuses when the row changed since (optimistic concurrency check). Past seals still verify.

## When to switch

Not recorded.
