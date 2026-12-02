---
title: "Metro map: one ELK layered placer and one fold tree"
status: current
date: 2026-10-23
area: UI
replaces: []
replaced_by: []
covers: [packages/ui/src/metro/place.ts, packages/ui/src/metro/fold.ts]
verified: 7afacfa8b
sources: [designs/2026-10-23-metro-fold-tree.md]
---
## Problem

Fixed Parts, Groups and Stations levels were an arbitrary limit, and two placers drifted.

## Options

Not recorded.

## Choice

`placeMetro` is the only placer: ELK layered with Brandes-Köpf, columns as partitions. One fold tree of any depth (line column, nested groups, twins, exits); nothing is guessed. Depth is a cut plus hand overrides. One ELK call per open set with `INCLUDE_CHILDREN`.

## When to switch

Not recorded.
