---
title: "Custom fields: owner-defined fields per record type, plus business facts"
status: current
date: 2026-10-09
area: Data
replaces: []
replaced_by: []
covers: [packages/core/src/custom-schema.ts, packages/core/src/records-serve.ts]
verified: 7afacfa8b
sources: [designs/2026-10-09-custom-fields.md]
---
## Problem

Owners need their own fields on records and their own facts in copy, as GHL offers.

## Options

Not recorded.

## Choice

Field definitions per record type in every database (migration 0216); values join the record's edits (one form, history, undo). Custom values (phone, hours) are key-value facts templates can use.

## When to switch

Not recorded.
