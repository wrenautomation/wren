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

Not recorded.

## Choice

`platform_objects` (platform, canonical ref) and `platform_object_refs` (every other spelling). Role tables point at it by a composite FK, `ON UPDATE CASCADE`; a non-canonical spelling fails at insert. One write path, `resolveObject`.

## When to switch

Not recorded.
