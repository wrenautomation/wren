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

Not recorded.

## Choice

Lint (biome, types, guards) and schema with drift hold the deploy. Unit, integration and story tests run in CI and report. Cost: integration rots, as before.

## When to switch

After the redesign: arm the tests again.
