---
title: "Turbo remote cache + Postgres template DB: CI reruns only changed work"
status: current
date: 2026-10-17
area: Run
replaces: []
replaced_by: []
covers: [turbo.json, packages/db/src/testing.ts, deploy/turbo-cache/deploy.sh]
verified: 7afacfa8b
sources: [designs/2026-10-17-ui-workbench-and-fast-ci.md]
---
## Problem

Integration took 12–25 min, mostly work it had already done.

## Options

Not recorded.

## Choice

Turbo's self-hosted remote cache is the one skip mechanism; task inputs are narrowed so a docs commit hits. One Postgres per run: `wren_template` is migrated once, and each test file clones it instead of starting a container and migrating.

## When to switch

Not recorded.
