---
title: "Serialized push: `push.sh` merges, pushes, then waits on CI and deploy"
status: current
date: 2026-10-17
area: Run
replaces: []
replaced_by: []
covers: [scripts/push.sh]
verified: 7afacfa8b
sources: [scripts/push.sh]
---
## Problem

Several sessions share one checkout and all push to `main`.

## Options

Not recorded.

## Choice

One way to push: `scripts/push.sh <sha>` from its own worktree, under a lock. If `main` moved, it merges (never rebases, so shas hold) and pushes, then waits for CI and the deploy and prints one `RESULT` line. CI is the judge; no local copy of its checks.

## When to switch

Not recorded.
