---
title: "Folder tree in wren Postgres; items linked by (kind, ref)"
status: current
date: 2026-11-08
area: Data
replaces: []
replaced_by: []
covers: [packages/folders/src/schema.ts, packages/folders/src/console.ts]
verified: 7afacfa8b
sources: [designs/2026-11-08-folders.md]
---
## Problem

One folder tree across Weaver chats and runs and Vireo subjects.

## Options

- A: one tree in wren Postgres, links by polymorphic association `(kind, ref)` (picked).
- B: a `folder` field in each product: 3 trees drift.
- C: a file beside the relay's index: not atomic, not backed up.
- D: A plus the chat and run indexes in Postgres: copies of each index.

## Choice

Schema `folders`: `folders` (tree, depth ≤ 3) and `filed`. Each write is one transaction under one advisory lock; a drop moves items to the parent. Products know nothing of folders; the portal joins in the browser.

## When to switch

Not recorded.
