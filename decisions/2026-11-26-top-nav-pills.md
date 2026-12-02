---
title: "Shell nav: top-bar pills for fixed places, the rest under More"
status: current
date: 2026-11-26
area: UI
replaces: []
replaced_by: []
covers: [packages/ui/src/shell.tsx, apps/portal/web/src/areas.ts]
verified: 7afacfa8b
sources: [designs/2026-11-26-redesign.md]
---
## Problem

Fit up to 11 places in v116's top bar with no side nav.

## Options

- A: fixed pills plus More (picked).
- B: all 11 pills: the bar scrolls on a laptop.
- C: pills plus a folding rail: two navs.

## Choice

`AppShell` draws `pills` (`pillsOf`) in Wren's own workspace only; More is `AppsMenu`; ⌘K reaches all. A page that lays out its own cards sets `wallpaper`. Phone keeps the dock.

## When to switch

Not recorded.
