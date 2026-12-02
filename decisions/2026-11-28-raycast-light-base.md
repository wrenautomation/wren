---
title: "Theme tokens: Raycast light is the base; glass is Wren's layer"
status: current
date: 2026-11-28
area: UI
replaces: [2026-11-26-raycast-showcase-look]
replaced_by: []
covers: [packages/ui/src/theme.tsx, packages/ui/src/tailwind.css]
verified: 7afacfa8b
sources: [designs/2026-11-26-raycast-light.md]
---
## Problem

One look for every workspace, two modes, no look zoo.

## Options

Not recorded.

## Choice

`BASE` and `:root` hold Raycast light minus the glass; `PRESETS` holds `wren` and `night`. Nine other looks retired. The wallpaper and glass sidebar are a layer only Wren's workspace adds; clients get none.

## When to switch

Not recorded.
