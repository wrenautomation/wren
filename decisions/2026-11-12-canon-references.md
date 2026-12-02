---
title: "Canon index on prod: GitHub push webhook drives a diff sync"
status: current
date: 2026-11-12
area: Data
replaces: []
replaced_by: []
covers: [packages/research/src/canon-index.ts, apps/phone/src/worker.ts]
verified: 7afacfa8b
sources: [designs/2026-11-12-canon-references.md]
---
## Problem

The portal must list and walk Canon's 10.6k files; git stays the one truth.

## Options

- A: a post-commit hook on the Mac: stops when it sleeps.
- B: Postgres as truth: loses git history and the engine.
- C: push, GitHub webhook, box bare clone, diff sync (picked).
- D: CI writes a JSON snapshot to S3: no SQL, a second read path.

## Choice

The Postgres index holds no fact git lacks and rebuilds from git. The phone Worker checks the signature and queues `CanonIndexSync/<repo>` keyed by delivery id. The box fetches a bare clone and syncs files changed since the last head; an hourly reconciliation poll heals misses.

## When to switch

Not recorded.
