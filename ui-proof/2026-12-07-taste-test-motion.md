---
title: Motion pass from the taste-test reel: no inner motion in a moving popup, 2% hover zoom
covers:
  - packages/ui/src/agent-peeks.tsx 3c70fd8c78fbd163d47ba81f5a4f4dd6f7d32191
  - packages/ui/src/agent-parts.tsx 38069df08b1adf0dcbada6de3b210395342debba
  - packages/ui/src/video.tsx a4c57ea54f1318d7498eaaf064559793030a28a6
  - packages/ui/src/research/run/run.css a4cb8826db38945adf81f6d558d3965ea374cbf0
---

## Precedent

Source instagram-DgagkyvxnlO (Emil Kowalski's taste test, William 12-07). Ease-out on enter and exit: already held (MV-4, MV-5); no ease-in found in packages/ui or the portal. No layout change.

## States

| State | Shot |
|---|---|
| Choice popover open (1280, light) | ~/Pictures/ui-proof/wren/taste-test-pass/popover-open-1280.png |

## Worst case

None: no data or layout change; agent-peeks stories (turn-worst among them) pass 18/18.

## Transitions

- Peek popover open: the popup's `.ui-pop` only; the inner `ui-enter` is gone. Frames: taste-test-pass/open-beats.png (one piece, sharp by ~160 ms). Film: taste-test-pass/popover-open.webm.
- Layout tile wire rows: no 70 ms stagger; the tile rides its popup or draft row.
- Play mark hover: scale 1.05 → 1.02 at 150 ms. Research tile picture hover: 1.04 at 300 ms → 1.02 at 150 ms.

## Checks

box-fit: not run (no layout change). tells: 18 FAIL, all on old lines of run.css and the agent files; none on changed lines.

## Review

No fresh-eye review: 8 changed lines of timing and classes, no layout.

## Not checked

The two hover zooms by film; reduced motion; the phone sheet open.
