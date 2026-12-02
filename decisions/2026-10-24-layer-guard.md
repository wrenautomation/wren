---
title: "Lint-enforced boundaries: four package layers, imports point down only"
status: current
date: 2026-10-24
area: Run
replaces: []
replaced_by: []
covers: [scripts/layers-guard.mjs, biome.json]
verified: 7afacfa8b
sources: [designs/2026-10-24-code-quality-handoff.md]
---
## Problem

Duplication and drift: one change needed many edits, and layers were checked by eye.

## Options

Not recorded.

## Choice

One owner per concern, each kept by a rule: `layers-guard.mjs` (a package imports its own layer or lower, no cycles), `noRestrictedImports` for vendor wrappers (icons, toast), warnings fail lint, no source file over 1,200 lines. All in the lint gate.

## When to switch

Not recorded.
