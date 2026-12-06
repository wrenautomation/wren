---
title: Turn peeks visual pass — one chip look, dock joined to the composer, calls as rows, clean motion (WA-1591)
covers:
  - packages/ui/src/agent-peeks.tsx f84e8f268b5a34850ea6e75ac7c22c75b0d258df
  - packages/ui/src/agent-peeks.stories.tsx 690f0aaef43066485b01cee20f24b4270e5a739d
  - packages/ui/src/agent-thread.tsx aae849eefc9c56debe7e55ab7c4a3d64ff1c5625
  - packages/ui/src/tailwind.css a64708722754dbf06fed7e9c243be73120092aa7
---

## Precedent

Cursor's composer: the pending row sits on the composer as one card, top corners squared (AG-10). Claude's intra-turn steps: each call is a row on the thread, no card (ST-6). Linear's property rows: the value and who set it on one line, state word at the end.

## States

| State | Shot |
|---|---|
| Dock: a wait and a blank open, calls landing and applied above | ~/Pictures/ui-proof/wren/peeks-visual-pass/iframe-html-id-agent-peeks--dock-viewMode-story-{light,dark}-{390,1280}.png |
| Before send: how the agent reads the words, a name the code lacks | ~/Pictures/ui-proof/wren/peeks-visual-pass/iframe-html-id-agent-peeks--dock-before-send-viewMode-story-{light,dark}-{390,1280}.png |
| Plan in the log: goal, picked call, filled blank | ~/Pictures/ui-proof/wren/peeks-visual-pass/iframe-html-id-agent-peeks--plan-viewMode-story-{light,dark}-{390,1280}.png |
| Log copies: picked, set, pending, applied, too late, never landed | ~/Pictures/ui-proof/wren/peeks-visual-pass/iframe-html-id-agent-peeks--log-copies-viewMode-story-{light,dark}-{390,1280}.png |
| Live flow, mid-turn (blank open in the dock) and after the fill | ~/Pictures/ui-proof/wren/peeks-visual-pass/v3exp{,390}-{light,dark}-{10,16}s.png |

## Transitions

Filmed (Playwright recordVideo, FlowExport story) and read frame by frame:
- Switch: the pick fill slides chip to chip (`layoutId`), the row flashes `ui-changed` once, the reason line shuts and the redo line opens blurred, text only after its room opens. ~/Pictures/ui-proof/wren/peeks-visual-pass/beat-switch2.png
- Fly: a filled blank leaves the dock and lands in the log; opaque and over every row it passes (`data-landing` lifts its context), its room open before it arrives. ~/Pictures/ui-proof/wren/peeks-visual-pass/beat-fly.png

## Checks

box-fit: 0 findings over 16 shots. tells: 0 FAIL on agent-peeks.tsx and agent-thread.tsx; 1 FAIL at agent-peeks.stories.tsx:88 (the fake cursor's drop-shadow literal, old code, not in this diff).

## Review

Fresh-eye reviewer (Sonnet): ~/Pictures/ui-proof/wren/peeks-visual-pass/review-transcript.jsonl. Fixed:
1. Lines cut mid-height while they grow (MO-29): Grow fades and unblurs the text after its room opens, and fades it before the room shuts. The fly was cut by later rows' opaque ground: the landing slot sets `data-landing`, and every live context lifts to z-30 with `has-[[data-landing]]`. The room opens in 0.24 s, before the 0.32 s fly lands.
2. Wash bled past the column: it now reuses the shared `ui-changed` flash (`--ui-live`), flush with the content (`inset-0`). The duplicate `ui-wash` keyframes are gone.
3. Chips 28 px on touch: `pointer-coarse:min-h-11`; blank input `pointer-coarse:h-11 text-base` (DESIGN.md Thumb Rule).
4. "Waits on you" had a spinner and blue text: it is now "Open", an ink-3 word with a plain circle (DESIGN.md:429). The pending word is ink-3; its busy ring stays `--ui-live` (DESIGN.md busy ring: a chip at work).
5. The "Picked for you" icon was the Anton mark, a blob at 12 px: it is now the plain `bot` icon, the same set as `user`.
6. The blank said "Blank, the agent goes on" and then its note again: the end slot now says "Open", and the note says the rest.
8. White square bars in the dock story: the opaque flight ground showed on Storybook's gradient. MiniTurn now sits on a thread's paper, as in the app.

Push-backs:
- 7 (ring too dark, dock fill matches composer): the ring is the composer's own ink-3 focus ring, moved to the stack. One fill is the point of the joined card (AG-10).
- 9 (state word far from its chips at 1280): the story is already 560 px; one end edge for every state word is ST-11's single edge.
- 10 (repeated question, two near labels): the LogCopies story shows every state on purpose. "Too late" (the work already went out) and "Never landed" (the turn ended first) are two different outcomes.
- "Working" line clipped in beat-switch2: that is the cell crop of the contact sheet, not the UI.

## Not checked

Coarse pointer in a real touch browser (the class is standard Tailwind; headless shots are fine-pointer). Reduced motion filmed (the code sets duration 0). The dock closing on the last answer.
