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

- A: Postgres rows are live, files only seed defaults (picked): portal and agent edits share one store with versions, audit and optimistic concurrency.
- B: files in git are the truth, an edit is a commit: diffs and review for free, but a portal edit needs a git write path and a deploy to go live.
- C: a headless CMS (Strapi, Payload): an editor built in, but a second store and service, and per-version stats still live in Postgres.

Backfilled 12-03 from the card's own constraints; the design docs kept no comparison.

## Choice

`templates` + `template_versions` in every database, text rows. `packages/templates/defaults` seed new installs. Each edit is a version with author and audit; optimistic concurrency: a stale base conflicts. Stats per version and variant on every channel. Offers stay in code: the lander reads a snapshot.

## When to switch

Not recorded.
