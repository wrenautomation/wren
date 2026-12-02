---
title: "Training record: `draft_events` keeps every draft and decision whole"
status: current
date: 2026-10-07
area: Data
replaces: []
replaced_by: []
covers: [packages/core/src/draft-record.ts]
verified: 7afacfa8b
sources: [designs/2026-10-07-training-record.md]
---
## Problem

Every draft, edit, approve or reject, with its reason, must be kept for review and export as training pairs.

## Options

- `changes` table: no draft text or prompt.
- Template versions: only templates, not one-off drafts.
- One `draft_events` table (picked).

## Choice

One row per event: prompt, draft text, decision with reason and who, sent text. Export `wren.pair/1` JSON (chosen vs rejected, with the why).

## When to switch

Not recorded.
