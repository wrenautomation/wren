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

- A: lint-enforced boundaries: a guard script for package layers (imports point down, no cycles), `noRestrictedImports` for wrappers, a file-size cap (picked).
- B: dependency-cruiser or Nx module-boundary rules: the vetted tools for this, but a second config beside biome for rules one short script states.
- C: review by eye: no tooling, and the drift that started this.

Backfilled 12-03 from the card's own constraints; the design docs kept no comparison.

## Choice

One owner per concern, each kept by a rule: `layers-guard.mjs` (a package imports its own layer or lower, no cycles), `noRestrictedImports` for vendor wrappers (icons, toast), warnings fail lint, no source file over 1,200 lines. All in the lint gate.

## When to switch

Not recorded.
