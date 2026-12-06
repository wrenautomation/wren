---
title: Agent chat tune: typed parts per call, colour roles, D3 box for the call that waits (WA-1600)
covers:
  - packages/ui/src/agent-peeks.tsx e0a9187d892607d99f4e7bfdf7979e9d7d0f4afd
  - packages/ui/src/agent-parts.tsx 007bc82f42d0da67905f51875194e20a5fc284f4
  - packages/ui/src/agent-peeks.stories.tsx 8076488e22205030da033ed9e05275ad04a0714c
  - packages/ui/src/agent-peeks.test.ts 0f2bffa629b4815eda8c255308f58d216e8601e2
  - packages/ui/src/controls.tsx 248d739d1098f57e9e3bcb5f8af962d992b4ea5f
  - packages/ui/src/tailwind.css 242c53c3095b9a41f651b1c1fa038a1aecc755bf
  - packages/ui/src/fixtures/peeks.ts 801e810f4defa98dce01dcb186aae8c98e6a88bb
  - packages/ui/src/fixtures/index.ts 8f0662c12ced516e9608d7058387c8a1baad10b7
  - packages/ui/src/motion.tsx 47e195fdc6688028554e79c1a78e2a42ebb43b0c
---

## Precedent

Bruce Liu's intra-turn demo (marks in the sentence, the popover under the word) and the X post's turn (a large value over its control, one ask where you type). Shots: ~/Pictures/ui-proof/wren/agent-chat-tune/ref-bl-sheet.png, ref-pb-sheet.png (the blank popover), ref-x-sheet.png, ref-x-all.png. Placement per William's D3 pick: the call that waits sits in the box; `card: true` makes a card (D2); the rest stay words (D1). The pick sheet he chose from: pick-sheet.png.

## States

All in ~/Pictures/ui-proof/wren/agent-chat-tune/, each at 390 and 1280, light and dark (`<story>[-<popover>]-<width>-<look>.png`).

| State | Shot |
|---|---|
| Live turn: guess dotted, yours solid blue on its tint, open dashed; the call that waits in the box with "Use this", the pointer to the blank | turn-{390,1280}-* |
| A count popover (stepper, large value head) | turn-popcount-* |
| Pick-any popover (sheet at 390) | turn-popfields-* |
| Range popover | turn-popsince-* |
| Day chips popover | turn-popday-* |
| Answered from the box: the row leaves, the word lands in the log | turn-answered-* |
| Layouts (Decision 4): the agent's pick in an ink-2 ring, yours in the live ring, pending, applied, and open with a dashed ring on the suggestion. Tiles 3:2 | layouts/layout-states-top-*, layouts/iframe-html-id-agent-peeks--layout-states-* (story `agent-peeks--layout-states`, fixture TURN_LAYOUTS) |

## Worst case

TurnWorst story (`agent-peeks--turn-worst`, fixture TURN_WORST): a 40-char option, 12 options, the top of a range, all 7 picked as a card (D2), a pending and a missed switch, a long wait question with 11 options and a long mailbox name. Shots: turn-worst-*, turn-worst-popsort-* (12 options, a 2-line option). Its layouts card has 4 options, a 40-char label and a unicode label with no spaces: layouts/turn-worst-layouts-*, layouts/iframe-html-id-agent-peeks--turn-worst-*. Breaks found and fixed: at 390 the stretched row set the tile width through aspect-ratio and overflowed (now `w-full`); the label was truncated (now wraps; a subgrid keeps the tiles in line); four tiles left one alone on row 2 (now 2 x 2 below 448 px, 4 across above). Earlier breaks: the 2-line option row sat tight (now padded 6 px); option text sat 8 px in from the question (now one edge).

## Transitions

Filmed at 30 fps (Playwright recordVideo, Turn story, a pick in the box) and read frame by frame: the check moves, the log word swaps to solid blue, then the box row fades and blurs out as the box shrinks over about 170 ms. No jump. answer-leave-30fps.png, answer-flow-8fps.png. The popover open (180 ms) and the value swap are the motion of WA-1595, unchanged here.

Demo films (WA-1590), read beat by beat at 20 fps: films/{site,winback,export,name}.mp4. Faults found and fixed: the why line jumped (now `Grow` in one cell with the part); the card word swapped in one frame (now `ui-mark-swap`); the plan sentence rewrapped and the content below jumped (now `FitHeight`, ResizeObserver, `SETTLE` ease); the dock rows and section closed their height before their words faded (now words fade first, then the height closes on `SETTLE`). After the ring change the site film was shot again: films/site-pick-new.png shows the ink ring fade as the live ring grows on Split over about 100 ms, then the why line fades before its room closes. No jump.

## Checks

Layouts pass: box-fit 0 findings (16 shots). tells: 1 FAIL, a false alarm: the story cursor's `drop-shadow` at agent-peeks.stories.tsx:104 is from 12-03, not this change. Story tests: agent-peeks 18/18 (axe found duplicate landmarks with four plans in a turn; the plan and the card are now named groups, not regions). Unit: agent-peeks.test.ts and motion.test.ts 6/6. `peers check ui`: pass. CI's file-size guard failed agent-peeks.tsx at 1394 lines: the value parts moved to agent-parts.tsx (987 and 431 lines); tests and shots rerun after the split.

First pass: box-fit: 0 findings. tells: 1 FAIL on changed lines, a false alarm: `--ui-knob` at tailwind.css:184 is in the `:root` token block; the check flags every token there (`--ui-raise`, `--ui-link`). The thumb's colour literal moved into it from controls.tsx. Story tests: agent-peeks 13/13. Unit: agent-peeks.test.ts 3/3. `peers check ui`: pass.

## Review

~/Pictures/ui-proof/wren/agent-chat-tune/review-transcript.jsonl (Sonnet, blind). Fixed:
- 4: the box question leads in ink, 14 px medium.
- 6: the pale column was the footer fade on the story's gradient ground; the story now sits on paper, as the side chat does.
- 8: option rows pad 6 px, the picked row gets a 4% ink tint.
- 13: options share the question's left edge.
- Tells: the slider thumb shadow is the `--ui-knob` token.

Push-backs:
- 1: the sheet scrim is the shared `--ui-scrim` from the artifact; the mauve came from the story's gradient, gone on paper.
- 2: the popover opens under its word as in Bruce's reference; the word it changes stays in view above it.
- 3: the Stop disc and the checkboxes in ink follow DESIGN.md's primary (Raycast light).
- 5: the box bands are the AG-10 stack (dock rows on the composer), decided in WA-1591.
- 7: the D2 card is William's per-call pick; the count head is the X reference's large value.
- 9: the selected day chip is the one chip look of DESIGN.md:429; the head shows the value large.
- 10: the grey fill on an open word is the reference's blank slot (65% / 30%).
- 11: marks already set `box-decoration-break: clone`.
- 12: the missed line sits 8 px under the card and 12 px over the next sentence.
- 13 (arrow, icon): ↵ is the Enter key hint, not an icon; "Picked for you" carries its label.

Layouts review: layouts/review-transcript.jsonl (Sonnet, blind). Fixed:
- 1: the open suggestion wore the same ring as a pick. The ring now says who set the value, as the word's line does (AG-26, Decision 2): the agent's in ink-2, yours in `--ui-live`, open dashed with a regular label.
- 2: four options left one tile alone; now 2 x 2 or 4 across.
- 3: the worst-case card is now shot in full (turn-worst-layouts-*).
- 4: tiles were 4:3 with the bottom 40% empty; now 3:2.

Push-backs:
- 3: hover and focus are the shared hairline-to-edge step and the composer's focus ring; a log copy is the `disabled` fieldset, the same as every other part.
- 5: pending and applied carry their state by icon and word under the tiles (AG-5); a second code on the ring would mean two signals for one state.
- 6: the block fills (9/13/20% ink) were tuned with William on 12-06; he approved that pass.
- 7: "You set. Applied" stays, as kept in the first pass; the icon is the product's one `agent` mark.
- 8: the subgrid keeps the tiles in line; only the labels hang, as asked.
- The "picked:" lines are the story's labels, not product copy.

## Not checked

Touch drag on the range at 390 on a real phone. Screen reader pass. The portal page (stories only).
