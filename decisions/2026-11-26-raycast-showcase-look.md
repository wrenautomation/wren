---
title: "Theme tokens: Raycast light as an opt-in look for Wren's workspace"
status: replaced
date: 2026-11-26
area: UI
replaces: []
replaced_by: [2026-11-28-raycast-light-base]
covers: [packages/ui/src/theme.tsx]
verified: 7afacfa8b
sources: [designs/2026-11-26-raycast-light.md]
---
## Problem

Move Wren's own workspace to the v116 look without touching clients.

## Options

- A: a showcase look picked in Settings (picked).
- B: rewrite the base tokens: every client gets glass at once.
- C: a new kit from the style set's CSS: a second UI system.

## Choice

`raycast` and `raycast-night` in `theme.tsx` `SHOWCASE`; undo is one setting.

## When to switch

William, 11-28: the look is good enough for every workspace.
