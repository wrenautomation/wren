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

- A: one serialized push script: a lock, merge (never rebase) if `main` moved, push, wait on CI and the deploy (picked): shas hold, and one RESULT line says if it shipped.
- B: a merge queue (GitHub merge queue, Mergify) on pull requests: the standard, but a PR per change from one shared checkout, and only on org-owned repos.
- C: each session pushes with plain `git push`: no tooling, but races, rejected pushes and nobody waiting on the deploy.

Backfilled 12-03 from the card's own constraints; the design docs kept no comparison.

## Choice

One way to push: `scripts/push.sh <sha>` from its own worktree, under a lock. If `main` moved, it merges (never rebases, so shas hold) and pushes, then waits for CI and the deploy and prints one `RESULT` line. CI is the judge; no local copy of its checks.

## When to switch

Not recorded.
