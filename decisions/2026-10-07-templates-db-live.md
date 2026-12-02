---
title: "Templates: Postgres rows are the live copy, files are defaults"
status: current
date: 2026-10-07
area: Data
replaces: []
replaced_by: []
covers: [packages/core/src/template-edits.ts, packages/core/src/template-records.ts]
verified: 7afacfa8b
sources: [designs/2026-10-06-edits-claude-templates.md, designs/2026-10-07-templates-live-copy.md]
---
## Problem

Three template systems; edits from the portal and from Claude had no one store.

## Options

Not recorded.

## Choice

`templates` + `template_versions` in every database, text rows. `packages/templates/defaults` seed new installs. Each edit is a version with author and audit; optimistic concurrency: a stale base conflicts. Stats per version and variant on every channel. Offers stay in code: the lander reads a snapshot.

## When to switch

Not recorded.
