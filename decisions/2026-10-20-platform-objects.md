---
title: "Canonical platform objects: one row per post, every spelling an alias"
status: current
date: 2026-10-20
area: Data
replaces: []
replaced_by: []
covers: [packages/core/src/objects-schema.ts]
verified: 7afacfa8b
sources: [designs/2026-10-20-platform-objects.md]
---
## Problem

The same Reddit reply was stored twice under two spellings of its id.

## Options

- A: one canonical row plus an alias table; role tables use a composite FK with `ON UPDATE CASCADE` (picked): a non-canonical id fails at insert, so a duplicate cannot be stored.
- B: normalize ids in app code before each write: no schema change, but every new write path must remember, and the duplicate came from one that did not.
- C: a unique index on a normalized expression: catches case and whitespace, not distinct spellings (`t3_` prefix vs bare id, URL vs id).

Backfilled 12-03 from the card's own constraints; the design docs kept no comparison.

## Choice

`platform_objects` (platform, canonical ref) and `platform_object_refs` (every other spelling). Role tables point at it by a composite FK, `ON UPDATE CASCADE`; a non-canonical spelling fails at insert. One write path, `resolveObject`.

## When to switch

Not recorded.
