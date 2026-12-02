---
title: "Canon files in S3: reels by record id, others by content hash"
status: current
date: 2026-11-12
area: Data
replaces: []
replaced_by: []
covers: [packages/research/src/canon-console.ts]
verified: 7afacfa8b
sources: [designs/2026-11-12-canon-files.md]
---
## Problem

A Canon source must hold any file (video, screenshot, slides, PDF) that outlives its post.

## Options

- A: content-hash keys for all: 1.17 GB of reels read back from Glacier.
- B: bytes in git or LFS: 1 GB of video in git.
- C: DVC: a Python tool on every write.
- D: key from the record id: one file per record.
- E: D for reels, A for the rest (picked).

## Choice

Ranked: no Glacier read-back, files out of git, no new tool, every file has a key. `Source.files` lists `{key, type, role}`; other files sit under `canon/<sha>`, off the publish prefix.

## When to switch

Not recorded.
