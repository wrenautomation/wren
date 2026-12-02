---
title: "Design artifacts load the app's renderer as one built bundle"
status: current
date: 2026-10-23
area: UI
replaces: []
replaced_by: []
covers: [packages/ui/.engine/entry.ts, packages/ui/.engine/vite.config.ts]
verified: 7afacfa8b
sources: [designs/2026-10-23-artifact-engine.md]
---
## Problem

Each design artifact carried a hand-ported copy of the metro renderer, and the copies drifted.

## Options

Not recorded.

## Choice

`pnpm --filter @wren/ui engine` builds an IIFE (`window.Wren`) of the metro engine, theme and a pick of the kit. An artifact sends data and mounts parts; it holds no drawing code. Cost: 0.9 MB per artifact against 15 KB. A mark the engine lacks is a wren change first.

## When to switch

Not recorded.
