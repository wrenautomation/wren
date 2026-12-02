---
title: "Deploy gate: trimmed tests rearmed, one layer at a time"
status: current
date: 2026-11-16
area: Run
replaces: [2026-10-27-tests-report-only]
replaced_by: []
covers: [.github/workflows/ci.yml, deploy/scripts/ci-steps.sh]
verified: 7afacfa8b
sources: [designs/2026-11-15-test-trim.md]
---
## Problem

9,293 tests that held nothing; tests had to earn their upkeep before they gate again.

## Options

- 1: cut only red and slow tests: keeps every duplicate.
- 2: a rubric, file by file (picked).
- 3: coverage-guided cuts: covered lines are not checked behaviour.

## Choice

Keep isolation, sends, money, schema, external contracts and incident tests; cut one behaviour asserted at two layers and tests that restate the code. About 390 cut, one real bug found. Then `unit` (all but portal and ui) and integration hold the deploy again, each once green on `main`. `unit-ui` and stories report.

## When to switch

Not recorded.
