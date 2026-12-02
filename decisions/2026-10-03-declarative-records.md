---
title: "Declarative records: `defineRecord` + one SQL view draws every list"
status: current
date: 2026-10-03
area: UI
replaces: []
replaced_by: []
covers: [packages/core/src/records.ts, packages/core/src/records-serve.ts]
verified: 7afacfa8b
sources: [designs/2026-10-03-console-standard.md]
---
## Problem

Each new page meant new list, filter and detail code per product.

## Options

Not recorded.

## Choice

A product declares its record types (fields, views, actions); `serveRecords(types, db, mask)` mounts `records/list|get|export`. SQL comes only from the declaration: known fields, a fixed operator set, bound values, keyset paging. Five generic page kinds (Overview, List, Record, Queue, Run) draw them. A page that fits none stays a component, with the reason logged.

## When to switch

Not recorded.
