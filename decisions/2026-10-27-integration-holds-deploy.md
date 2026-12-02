---
title: "Deploy gate: integration shards must pass before deploy"
status: replaced
date: 2026-10-27
area: Run
replaces: []
replaced_by: [2026-10-27-tests-report-only]
covers: [.github/workflows/ci.yml]
verified: 7afacfa8b
sources: [designs/2026-10-27-test-audit.md]
---
## Problem

Integration passed in 1 of 50 runs on `main`; it held nothing, so breaks went unseen.

## Options

- 1: deploy waits on integration (picked).
- 2: `push.sh` fails loud, the deploy still goes.
- 3: integration of touched packages on the Mac: the slowest loop.

## Choice

The 8 integration shards join `await_gates` beside lint, unit and schema; `--retry=1` covers flakes. An integration test owns its policy and checks wiring, not a default's value.

## When to switch

The redesign: tests must not slow it.
