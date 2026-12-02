---
title: "Video render: own React frame runtime, HyperFrames engine for export"
status: current
date: 2026-11-10
area: UI
replaces: []
replaced_by: []
covers: [packages/starling/studio/frames/render.ts, packages/starling/studio/frames/page.tsx]
verified: 7afacfa8b
sources: [designs/2026-11-10-video-editor-pick.md]
---
## Problem

Pick the video base we edit with and sell: free to sell, ours, fast with Vireo.

## Options

- E1: own frame runtime + `@hyperframes/engine` (Apache-2.0) to seek and capture (picked).
- E2: own runtime + own Playwright capture and ffmpeg: rebuilds what E1 gives.
- E3: fork OpenFilm: every row writer moves; young fork.
- E4: Framefields GPU engine: full port, no true preview, GPU host.

## Choice

Ranked: free to sell, our own base, fastest loop with Vireo, least risk. A small React runtime (frame clock, Sequence, Video, Audio) plays the composition in the editor; the engine seeks the same page frame by frame for export.

## When to switch

The engine falls short: E2 behind the same seek protocol.
