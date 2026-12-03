---
title: "Deploy gate: only lint, guards and schema; tests report"
status: replaced
date: 2026-10-27
area: Run
replaces: [2026-10-27-integration-holds-deploy]
replaced_by: [2026-11-16-tests-rearmed]
covers: [.github/workflows/ci.yml]
verified: 7afacfa8b
sources: [designs/2026-10-27-test-audit.md]
---
## Problem

Tests must not slow the redesign.

## Options

- A: only lint, guards and schema hold the deploy; tests report (picked): the redesign ships fast.
- B: all tests hold the deploy: no rot, but every UI change waits on tests the redesign breaks on purpose.
- C: tests hold per package: strict where code is stable, loose under redesign, but a list of which package is which to keep.

Backfilled 12-03 from the card's own constraints; the design docs kept no comparison.

## Choice

Lint (biome, types, guards) and schema with drift hold the deploy. Unit, integration and story tests run in CI and report. Cost: integration rots, as before.

## When to switch

After the redesign: arm the tests again.
