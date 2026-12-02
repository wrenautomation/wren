---
title: "Tree plus typed edges: one home path per item, links as relations"
status: current
date: 2026-11-12
area: UI
replaces: []
replaced_by: []
covers: [packages/core/src/paths.ts, packages/ui/src/explorer.tsx]
verified: 7afacfa8b
sources: [designs/2026-11-12-explorer.md]
---
## Problem

Browse Canon, Weaver, Vireo and the map as one tree while items have many parents.

## Options

- A: one home per item plus typed edges (picked).
- B: aliases only: Map cannot draw or count links.
- C: a DAG drawn under each parent: many paths, so URL, CLI and export disagree.
- D: a graph, the tree as a query: loses the Finder shape.

## Choice

The home is the product's own single parent; one path grammar per root (`canon/…`, `weaver/…`, `vireo/…`, `folders/…`, `metro/…`). Edges: `member` (shows as an alias) and relations (`backs`, `cites`, `grew-from`), each with a label per direction. URLs, the CLI and exports use only home paths. Client overlays sit in `canon/clients/<id>/`, a copy of the base layout.

## When to switch

Not recorded.
